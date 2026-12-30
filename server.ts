import crypto from 'crypto';
import fs from 'fs';
import express from 'express';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const UPSTREAM_BASE = (
  process.env.UPSTREAM_API_BASE || 'https://gbstudyscienceandfun.pages.dev'
).replace(/\/+$/, '');
const PORT = Number(process.env.PORT) || 3000;

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry<unknown>>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCached<T>(key: string, data: T, ttlMs: number): void {
  if (cache.size > 1200) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

// Server-side opaque token vault so upstream URLs, paths, and keys never reach the client
interface VaultEntry {
  kind: 'stream' | 'pdf' | 'image';
  url: string;
  key?: string;
  fallbackUrl?: string;
  expiresAt: number;
}

const TOKEN_TTL_MS = 6 * 60 * 60 * 1000;
const tokenVault = new Map<string, VaultEntry>();
const reverseVault = new Map<string, string>();

function storeToken(entry: Omit<VaultEntry, 'expiresAt'>): string {
  const signature = `${entry.kind}|${entry.url}|${entry.key || ''}|${entry.fallbackUrl || ''}`;
  const existing = reverseVault.get(signature);
  if (existing) {
    const item = tokenVault.get(existing);
    if (item && Date.now() < item.expiresAt) {
      return existing;
    }
    reverseVault.delete(signature);
    tokenVault.delete(existing);
  }

  if (tokenVault.size > 20000) {
    const now = Date.now();
    for (const [k, v] of tokenVault) {
      if (now > v.expiresAt || tokenVault.size > 15000) {
        const sig = `${v.kind}|${v.url}|${v.key || ''}|${v.fallbackUrl || ''}`;
        reverseVault.delete(sig);
        tokenVault.delete(k);
      }
      if (tokenVault.size <= 14000) break;
    }
  }

  const token = crypto.randomBytes(14).toString('base64url');
  tokenVault.set(token, { ...entry, expiresAt: Date.now() + TOKEN_TTL_MS });
  reverseVault.set(signature, token);
  return token;
}

function readToken(token: string, expectedKind: 'stream' | 'pdf' | 'image'): VaultEntry | null {
  if (!/^[A-Za-z0-9_-]{12,64}$/.test(token)) return null;
  const entry = tokenVault.get(token);
  if (!entry || entry.kind !== expectedKind) return null;
  if (Date.now() > entry.expiresAt) {
    const sig = `${entry.kind}|${entry.url}|${entry.key || ''}|${entry.fallbackUrl || ''}`;
    reverseVault.delete(sig);
    tokenVault.delete(token);
    return null;
  }
  return entry;
}

const ALLOWED_HOST_SUFFIXES = [
  '.classx.co.in',
  '.appx.co.in',
  '.akamai.net.in',
  '.akamaized.net',
  '.cloudfront.net',
  '.bunnycdn.com',
  '.b-cdn.net',
  '.pages.dev',
];

const ALLOWED_EXACT_HOSTS = new Set([
  'gbstudyscienceandfun.pages.dev',
  'transcoded-videos.classx.co.in',
  'appx-content-v2.classx.co.in',
  'static-db-v2.appx.co.in',
]);

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h === '[::1]' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [, a, b] = ipv4Match.map(Number);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

function isAllowedUpstreamMediaUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (isPrivateOrLoopbackHost(host)) return null;
    if (ALLOWED_EXACT_HOSTS.has(host)) return parsed;
    if (ALLOWED_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function isValidNumericId(val: unknown, allowNegative = false): val is string {
  if (typeof val !== 'string') return false;
  return allowNegative ? /^-?\d{1,16}$/.test(val) : /^\d{1,16}$/.test(val);
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9 _.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 96);
  const base = cleaned || 'study-note';
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

function stripHtmlToText(html: string): string {
  if (!html) return '';
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function classifyBatch(title: string): string {
  const t = title.toLowerCase();
  if (t.includes('ca foundation') || t.includes('buniyaad')) return 'CA Foundation';
  if (t.includes('recorded')) return 'Recorded';
  if (t.includes('crash')) return 'Crash Course';
  if (
    t.includes('class 9') ||
    t.includes('class 10') ||
    t.includes('9th') ||
    t.includes('10th') ||
    t.includes('newton') ||
    t.includes('foundation')
  ) {
    return 'Class 9–10';
  }
  if (
    t.includes('class 11') ||
    t.includes('class 12') ||
    t.includes('11th') ||
    t.includes('12th') ||
    t.includes('ranker') ||
    t.includes('topper')
  ) {
    return 'Class 11–12';
  }
  return 'Special Batches';
}

function cleanImageUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const trimmed = raw.trim();
  const parsed = isAllowedUpstreamMediaUrl(trimmed);
  if (!parsed) return '';
  const token = storeToken({ kind: 'image', url: parsed.toString() });
  return `/api/media/i/${token}`;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 10000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'StudyAstra/1.0',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

interface RawBatch {
  id: number | string;
  title?: string;
  thumbnail?: string;
}

interface NormalizedBatch {
  id: string;
  title: string;
  thumbnail: string;
  category: string;
  playable?: boolean;
}

const availabilityMap = new Map<string, boolean>();
let availabilityScanInFlight = false;
let lastAvailabilityScan = 0;

async function checkBatchPlayability(batchId: string): Promise<boolean> {
  try {
    const root = await fetchJsonWithTimeout<{ data?: Record<string, unknown>[] }>(
      `${UPSTREAM_BASE}/api/scienceandfun/course?action=folder&course_id=${encodeURIComponent(
        batchId
      )}&parent_id=-1&start=0`,
      5000
    );
    const homeId = root.data?.[0]?.id ? String(root.data[0].id) : '';
    if (!homeId) return false;

    const home = await fetchJsonWithTimeout<{ data?: Record<string, unknown>[] }>(
      `${UPSTREAM_BASE}/api/scienceandfun/course?action=folder&course_id=${encodeURIComponent(
        batchId
      )}&parent_id=${encodeURIComponent(homeId)}&start=0`,
      5000
    );
    let vid = home.data?.find((x) => String(x.material_type).toUpperCase() === 'VIDEO');
    if (!vid) {
      const subFolder = home.data?.find(
        (x) => String(x.material_type).toUpperCase() === 'FOLDER' && Number(x.videos_count) > 0
      );
      if (subFolder?.id) {
        const sub = await fetchJsonWithTimeout<{ data?: Record<string, unknown>[] }>(
          `${UPSTREAM_BASE}/api/scienceandfun/course?action=folder&course_id=${encodeURIComponent(
            batchId
          )}&parent_id=${encodeURIComponent(String(subFolder.id))}&start=0`,
          5000
        );
        vid = sub.data?.find((x) => String(x.material_type).toUpperCase() === 'VIDEO');
        if (!vid) {
          const sub2f = sub.data?.find(
            (x) => String(x.material_type).toUpperCase() === 'FOLDER' && Number(x.videos_count) > 0
          );
          if (sub2f?.id) {
            const sub2 = await fetchJsonWithTimeout<{ data?: Record<string, unknown>[] }>(
              `${UPSTREAM_BASE}/api/scienceandfun/course?action=folder&course_id=${encodeURIComponent(
                batchId
              )}&parent_id=${encodeURIComponent(String(sub2f.id))}&start=0`,
              5000
            );
            vid = sub2.data?.find((x) => String(x.material_type).toUpperCase() === 'VIDEO');
          }
        }
      }
    }
    if (!vid?.id) return false;

    const vr = await fetchJsonWithTimeout<{ status?: number; data?: { qualities?: unknown[] } }>(
      `${UPSTREAM_BASE}/api/scienceandfun/course?action=video&course_id=${encodeURIComponent(
        batchId
      )}&video_id=${encodeURIComponent(String(vid.id))}`,
      5000
    );
    return vr.status === 200 && Array.isArray(vr.data?.qualities) && vr.data.qualities.length > 0;
  } catch {
    return false;
  }
}

function triggerAvailabilityScan(batches: NormalizedBatch[]): void {
  const tenMinutes = 10 * 60 * 1000;
  if (availabilityScanInFlight || Date.now() - lastAvailabilityScan < tenMinutes) {
    return;
  }
  availabilityScanInFlight = true;
  (async () => {
    try {
      for (let i = 0; i < batches.length; i += 6) {
        const chunk = batches.slice(i, i + 6);
        await Promise.all(
          chunk.map(async (b) => {
            const ok = await checkBatchPlayability(b.id);
            availabilityMap.set(b.id, ok);
          })
        );
      }
      lastAvailabilityScan = Date.now();
    } finally {
      availabilityScanInFlight = false;
    }
  })().catch(() => {
    availabilityScanInFlight = false;
  });
}

async function loadBatches(): Promise<NormalizedBatch[]> {
  const cacheKey = 'all-batches';
  const cached = getCached<NormalizedBatch[]>(cacheKey);
  if (cached) {
    return cached.map((b) =>
      availabilityMap.has(b.id) ? { ...b, playable: availabilityMap.get(b.id) } : b
    );
  }

  const raw = await fetchJsonWithTimeout<{ new?: RawBatch[]; data?: RawBatch[] }>(
    `${UPSTREAM_BASE}/scienceandfun/batches`
  );
  const list = Array.isArray(raw.new) ? raw.new : Array.isArray(raw.data) ? raw.data : [];
  const normalized: NormalizedBatch[] = list
    .filter(
      (b) => b && b.id !== undefined && String(b.title || '').toLowerCase() !== 'testing course 01'
    )
    .map((b) => {
      const title = String(b.title || `Batch ${b.id}`).trim();
      const id = String(b.id);
      return {
        id,
        title,
        thumbnail: cleanImageUrl(b.thumbnail),
        category: classifyBatch(title),
        ...(availabilityMap.has(id) ? { playable: availabilityMap.get(id) } : {}),
      };
    });

  setCached(cacheKey, normalized, 5 * 60 * 1000);
  triggerAvailabilityScan(normalized);
  return normalized;
}

function normalizeFolderItem(item: Record<string, unknown>, courseId: string) {
  const materialType = String(item.material_type || 'FOLDER').toUpperCase();
  const rawPdfLink =
    typeof item.pdf_link === 'string' && item.pdf_link.trim() ? item.pdf_link.trim() : '';
  const rawPdfLink2 =
    typeof item.pdf_link2 === 'string' && item.pdf_link2.trim() ? item.pdf_link2.trim() : '';
  const rawFileLink =
    typeof item.file_link === 'string' && item.file_link.trim() ? item.file_link.trim() : '';
  const rawDecryptedPdf =
    typeof item.decrypted_pdf === 'string' && item.decrypted_pdf.trim()
      ? item.decrypted_pdf.trim()
      : '';
  const safeDecryptedPdf =
    rawDecryptedPdf && isAllowedUpstreamMediaUrl(rawDecryptedPdf) ? rawDecryptedPdf : '';
  const pdfKey =
    typeof item.decrypted_pdf_key === 'string' && item.decrypted_pdf_key.trim()
      ? item.decrypted_pdf_key.trim()
      : 'abcdefg';

  const bestPdfLink = rawPdfLink || rawPdfLink2 || (materialType === 'PDF' ? rawFileLink : '');

  let noteToken = '';
  if (bestPdfLink || safeDecryptedPdf) {
    noteToken = storeToken({
      kind: 'pdf',
      url: bestPdfLink || safeDecryptedPdf,
      key: bestPdfLink ? pdfKey : undefined,
      fallbackUrl: bestPdfLink && safeDecryptedPdf ? safeDecryptedPdf : undefined,
    });
  }

  return {
    id: String(item.id || ''),
    parentId: String(item.parent_id ?? ''),
    courseId: String(item.course_id || courseId),
    title: String(item.Title || item.title || 'Untitled').trim(),
    description: stripHtmlToText(typeof item.description === 'string' ? item.description : ''),
    materialType,
    thumbnail: cleanImageUrl(item.thumbnail),
    videosCount: Number(item.videos_count) || 0,
    filesCount: Number(item.files_count) || 0,
    duration: typeof item.duration === 'string' ? item.duration.trim() : '',
    eventDate: typeof item.event_date === 'string' ? item.event_date.trim() : '',
    dateAndTime: typeof item.date_and_time === 'string' ? item.date_and_time.trim() : '',
    liveStatus: Number(item.live_status ?? 0),
    noteToken,
    imageUrl: materialType === 'IMAGE' ? cleanImageUrl(item.thumbnail) || cleanImageUrl(rawFileLink) : '',
  };
}

function qualityRank(label: string): number {
  const l = label.toLowerCase();
  if (l.includes('1080')) return 1080;
  if (l.includes('720') && !l.includes('480p source')) return 720;
  if (l.includes('480') && !l.includes('720')) return 480;
  if (l.includes('720')) return 490;
  if (l.includes('360')) return 360;
  if (l.includes('240')) return 240;
  if (l.includes('144')) return 144;
  return 0;
}

function rewritePlaylistToOpaqueTokens(playlistText: string): string {
  return playlistText
    .split('\n')
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return line;

      let targetUrl = '';
      if (trimmed.startsWith('/api/scienceandfun/video?url=')) {
        const rawParam = trimmed.slice('/api/scienceandfun/video?url='.length);
        try {
          const decoded = decodeURIComponent(rawParam);
          if (isAllowedUpstreamMediaUrl(decoded)) {
            targetUrl = `${UPSTREAM_BASE}/api/scienceandfun/video?url=${encodeURIComponent(decoded)}`;
          }
        } catch {
          return line;
        }
      } else if (/^https:\/\//i.test(trimmed)) {
        const parsed = isAllowedUpstreamMediaUrl(trimmed);
        if (parsed) {
          targetUrl = `${UPSTREAM_BASE}/api/scienceandfun/video?url=${encodeURIComponent(
            parsed.toString()
          )}`;
        }
      }

      if (!targetUrl) return line;
      const segToken = storeToken({ kind: 'stream', url: targetUrl });
      return `/api/media/s/${segToken}`;
    })
    .join('\n');
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // 1. Catalog of all batches
  app.get('/api/catalog', async (_req, res) => {
    try {
      const batches = await loadBatches();
      const playableCount = batches.filter((b) => b.playable === true).length;
      const scannedCount = batches.filter((b) => typeof b.playable === 'boolean').length;
      res.json({
        batches,
        total: batches.length,
        playableCount,
        scanComplete: scannedCount === batches.length && batches.length > 0,
      });
    } catch {
      res.status(502).json({ error: 'Unable to load batches right now. Please try again.' });
    }
  });

  // 2. Batch details
  app.get('/api/batch/:courseId', async (req, res) => {
    const courseId = String(req.params.courseId || '');
    if (!isValidNumericId(courseId)) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }

    const cacheKey = `course-info:${courseId}`;
    const cached = getCached<Record<string, unknown>>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const raw = await fetchJsonWithTimeout<{ status?: number; data?: Record<string, unknown>[] }>(
        `${UPSTREAM_BASE}/api/scienceandfun/course?action=info&course_id=${encodeURIComponent(
          courseId
        )}`
      );
      const info = Array.isArray(raw.data) ? raw.data[0] : null;
      if (!info) {
        res.status(404).json({ error: 'Batch details were not found.' });
        return;
      }

      const features = [
        info.course_feature_1,
        info.course_feature_2,
        info.course_feature_3,
        info.course_feature_4,
        info.course_feature_5,
      ]
        .filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
        .map((f) => stripHtmlToText(f));

      const payload = {
        id: String(info.id || courseId),
        name: String(info.course_name || `Batch ${courseId}`).trim(),
        examName: String(info.exam_name || '').trim(),
        description: stripHtmlToText(
          typeof info.course_description === 'string' ? info.course_description : ''
        ),
        features,
        thumbnail: cleanImageUrl(info.course_thumbnail),
        teacherName: String(info.teacher_name || '').trim(),
        teacherImage: cleanImageUrl(info.teacher_image),
        startDate: String(info.start_date || '').trim(),
        endDate: String(info.end_date || '').trim(),
        validity: String(info.validity || '').trim(),
        videoCount: Number(info.video_count) || 0,
        pdfCount: Number(info.pdf_count) || 0,
        liveClassCount: Number(info.live_class_count) || 0,
        testCount: Number(info.test_count) || 0,
        price: String(info.price || '').trim(),
        mrp: String(info.mrp || '').trim(),
      };

      setCached(cacheKey, payload, 10 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Unable to load batch details.' });
    }
  });

  // 3. Batch folder contents
  app.get('/api/batch/:courseId/content', async (req, res) => {
    const courseId = String(req.params.courseId || '');
    const parentId = String(req.query.parent ?? '-1');
    const start = String(req.query.start ?? '0');

    if (
      !isValidNumericId(courseId) ||
      !isValidNumericId(parentId, true) ||
      !isValidNumericId(start)
    ) {
      res.status(400).json({ error: 'Invalid folder parameters.' });
      return;
    }

    const cacheKey = `course-folder:${courseId}:${parentId}:${start}`;
    const cached = getCached<Record<string, unknown>>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const raw = await fetchJsonWithTimeout<{
        status?: number;
        total?: number;
        data?: Record<string, unknown>[];
      }>(
        `${UPSTREAM_BASE}/api/scienceandfun/course?action=folder&course_id=${encodeURIComponent(
          courseId
        )}&parent_id=${encodeURIComponent(parentId)}&start=${encodeURIComponent(start)}`
      );

      const items = Array.isArray(raw.data)
        ? raw.data.map((it) => normalizeFolderItem(it, courseId))
        : [];
      const payload = {
        courseId,
        parentId,
        start: Number(start),
        total: Number(raw.total) || items.length,
        items,
      };
      setCached(cacheKey, payload, 5 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Unable to load folder contents.' });
    }
  });

  // 4. Batch live & upcoming classes
  app.get('/api/batch/:courseId/live', async (req, res) => {
    const courseId = String(req.params.courseId || '');
    if (!isValidNumericId(courseId)) {
      res.status(400).json({ error: 'Invalid batch ID.' });
      return;
    }

    const cacheKey = `course-live:${courseId}`;
    const cached = getCached<Record<string, unknown>>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const raw = await fetchJsonWithTimeout<{
        data?: { live?: Record<string, unknown>[]; upcoming?: Record<string, unknown>[] };
      }>(
        `${UPSTREAM_BASE}/api/scienceandfun/course?action=live&course_id=${encodeURIComponent(
          courseId
        )}`
      );

      const live = Array.isArray(raw.data?.live)
        ? raw.data.live.map((it) => normalizeFolderItem(it, courseId))
        : [];
      const upcoming = Array.isArray(raw.data?.upcoming)
        ? raw.data.upcoming.map((it) => normalizeFolderItem(it, courseId))
        : [];

      const payload = { courseId, live, upcoming };
      setCached(cacheKey, payload, 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Unable to load live classes.' });
    }
  });

  // 5. Global Live Classes across active batches
  app.get('/api/schedule/live', async (_req, res) => {
    const cacheKey = 'all-live-classes';
    const cached = getCached<Record<string, unknown>>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const batches = await loadBatches();
      const targetBatches = batches.slice(0, 16);

      const results = await Promise.allSettled(
        targetBatches.map(async (batch) => {
          const raw = await fetchJsonWithTimeout<{
            data?: { live?: Record<string, unknown>[]; upcoming?: Record<string, unknown>[] };
          }>(
            `${UPSTREAM_BASE}/api/scienceandfun/course?action=live&course_id=${encodeURIComponent(
              batch.id
            )}`,
            6000
          );
          return {
            batch,
            live: Array.isArray(raw.data?.live)
              ? raw.data.live.map((it) => ({
                  ...normalizeFolderItem(it, batch.id),
                  batchTitle: batch.title,
                  batchThumbnail: batch.thumbnail,
                }))
              : [],
            upcoming: Array.isArray(raw.data?.upcoming)
              ? raw.data.upcoming.map((it) => ({
                  ...normalizeFolderItem(it, batch.id),
                  batchTitle: batch.title,
                  batchThumbnail: batch.thumbnail,
                }))
              : [],
          };
        })
      );

      const liveItems: unknown[] = [];
      const upcomingItems: unknown[] = [];

      for (const r of results) {
        if (r.status === 'fulfilled') {
          liveItems.push(...r.value.live);
          upcomingItems.push(...r.value.upcoming);
        }
      }

      const payload = { live: liveItems, upcoming: upcomingItems };
      setCached(cacheKey, payload, 90 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Unable to load live schedule.' });
    }
  });

  // 6. Video stream metadata (returns only opaque /api/media/s/<token> URLs)
  app.get('/api/batch/:courseId/stream/:videoId', async (req, res) => {
    const courseId = String(req.params.courseId || '');
    const videoId = String(req.params.videoId || '');
    if (!isValidNumericId(courseId) || !isValidNumericId(videoId)) {
      res.status(400).json({ error: 'Invalid video parameters.' });
      return;
    }

    const cacheKey = `video-meta-opaque:${courseId}:${videoId}`;
    const cached = getCached<Record<string, unknown>>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }

    try {
      const raw = await fetchJsonWithTimeout<{
        status?: number;
        message?: string;
        data?: {
          id?: string;
          title?: string;
          duration?: string;
          is_live?: boolean;
          pdf_url?: string;
          qualities?: { quality?: string; url?: string }[];
        };
      }>(
        `${UPSTREAM_BASE}/api/scienceandfun/course?action=video&course_id=${encodeURIComponent(
          courseId
        )}&video_id=${encodeURIComponent(videoId)}`
      );

      if (
        raw.status === 401 ||
        !raw.data ||
        !Array.isArray(raw.data.qualities) ||
        raw.data.qualities.length === 0
      ) {
        availabilityMap.set(courseId, false);
        res.status(404).json({
          error: 'This lecture stream is not available right now.',
        });
        return;
      }

      availabilityMap.set(courseId, true);

      const qualities = raw.data.qualities
        .filter((q) => typeof q.url === 'string' && isAllowedUpstreamMediaUrl(q.url))
        .map((q) => {
          const qualityLabel = String(q.quality || 'Auto');
          const upstreamManifestUrl = `${UPSTREAM_BASE}/api/scienceandfun/video?url=${encodeURIComponent(
            String(q.url)
          )}`;
          const token = storeToken({ kind: 'stream', url: upstreamManifestUrl });
          return {
            quality: qualityLabel,
            rank: qualityRank(qualityLabel),
            streamUrl: `/api/media/s/${token}`,
          };
        })
        .sort((a, b) => b.rank - a.rank);

      const preferredIdx = qualities.findIndex((q) => q.quality.toLowerCase() === '480p');
      const defaultQualityIndex = preferredIdx >= 0 ? preferredIdx : 0;

      let noteToken = '';
      if (typeof raw.data.pdf_url === 'string' && isAllowedUpstreamMediaUrl(raw.data.pdf_url)) {
        noteToken = storeToken({
          kind: 'pdf',
          url: raw.data.pdf_url,
        });
      }

      const payload = {
        id: String(raw.data.id || videoId),
        title: String(raw.data.title || 'Lecture').trim(),
        duration: String(raw.data.duration || '').trim(),
        isLive: Boolean(raw.data.is_live),
        noteToken,
        defaultQualityIndex,
        qualities: qualities.map(({ quality, streamUrl }) => ({
          quality,
          streamUrl,
        })),
      };

      setCached(cacheKey, payload, raw.data.is_live ? 60 * 1000 : 10 * 60 * 1000);
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Unable to load lecture video.' });
    }
  });

  // 7. Opaque HLS manifest rewriter + zero-buffer streaming segment proxy
  app.get('/api/media/s/:token', async (req, res) => {
    const entry = readToken(String(req.params.token || ''), 'stream');
    if (!entry) {
      res.status(404).json({ error: 'Stream link expired.' });
      return;
    }

    const isSegment = /\.ts(\?|$|%3F)/i.test(entry.url);

    try {
      const upstreamRes = await fetch(entry.url, {
        headers: {
          'User-Agent': 'StudyAstra/1.0',
          ...(req.headers.range ? { Range: req.headers.range } : {}),
        },
      });

      if (!upstreamRes.ok) {
        res.status(upstreamRes.status).end();
        return;
      }

      const contentType = (upstreamRes.headers.get('content-type') || '').toLowerCase();
      const looksLikePlaylist =
        !isSegment &&
        (contentType.includes('mpegurl') || /\.m3u8(\?|$|%3F)/i.test(entry.url));

      if (looksLikePlaylist) {
        const rawText = await upstreamRes.text();
        if (rawText.trimStart().startsWith('#EXTM3U')) {
          const rewritten = rewritePlaylistToOpaqueTokens(rawText);
          res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
          res.setHeader('Cache-Control', 'private, max-age=120');
          res.send(rewritten);
          return;
        }
        res.setHeader('Content-Type', contentType || 'text/plain');
        res.send(rawText);
        return;
      }

      res.setHeader('Content-Type', contentType || 'video/mp2t');
      res.setHeader('Cache-Control', 'public, max-age=3600, immutable');

      const acceptRanges = upstreamRes.headers.get('accept-ranges');
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      const contentLength = upstreamRes.headers.get('content-length');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      const contentRange = upstreamRes.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);

      res.status(upstreamRes.status);

      if (upstreamRes.body) {
        const nodeStream = Readable.fromWeb(
          upstreamRes.body as unknown as import('stream/web').ReadableStream
        );
        nodeStream.on('error', () => {
          if (!res.headersSent) res.status(502).end();
          else res.end();
        });
        req.on('close', () => {
          nodeStream.destroy();
        });
        nodeStream.pipe(res);
      } else {
        res.end();
      }
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Unable to stream segment.' });
      }
    }
  });

  // 8. Opaque PDF note viewer/download proxy
  app.get('/api/media/d/:token', async (req, res) => {
    const entry = readToken(String(req.params.token || ''), 'pdf');
    if (!entry) {
      res.status(404).json({ available: false, error: 'Study note link expired.' });
      return;
    }

    const isDownload = req.query.dl === '1';
    const filename = sanitizeFilename(String(req.query.name || 'study-note'));

    const candidateUrls: string[] = [];
    if (entry.key) {
      candidateUrls.push(
        `${UPSTREAM_BASE}/api/scienceandfun/pdf?url=${encodeURIComponent(
          entry.url
        )}&key=${encodeURIComponent(entry.key)}`
      );
    } else if (isAllowedUpstreamMediaUrl(entry.url)) {
      candidateUrls.push(entry.url);
    }
    if (entry.fallbackUrl && isAllowedUpstreamMediaUrl(entry.fallbackUrl)) {
      candidateUrls.push(entry.fallbackUrl);
    }

    for (const candidate of candidateUrls) {
      try {
        const upstreamRes = await fetch(candidate, {
          headers: { 'User-Agent': 'StudyAstra/1.0' },
        });
        const contentType = (upstreamRes.headers.get('content-type') || '').toLowerCase();
        if (!upstreamRes.ok || contentType.includes('text/html')) {
          continue;
        }
        const buffer = Buffer.from(await upstreamRes.arrayBuffer());
        if (
          buffer.length < 100 ||
          buffer.subarray(0, 15).toString('utf8').toLowerCase().includes('<!doctype')
        ) {
          continue;
        }
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader(
          'Content-Disposition',
          `${isDownload ? 'attachment' : 'inline'}; filename="${filename}"`
        );
        res.setHeader('Cache-Control', 'private, max-age=1800');
        res.send(buffer);
        return;
      } catch {
        // try fallback
      }
    }

    res.status(404).json({
      available: false,
      error: 'This study note is currently unavailable.',
    });
  });

  // 9. Opaque image/thumbnail proxy
  app.get('/api/media/i/:token', async (req, res) => {
    const entry = readToken(String(req.params.token || ''), 'image');
    if (!entry) {
      res.status(404).end();
      return;
    }

    try {
      const upstreamRes = await fetch(entry.url, {
        headers: { 'User-Agent': 'StudyAstra/1.0' },
      });
      if (!upstreamRes.ok) {
        res.status(upstreamRes.status).end();
        return;
      }
      const ct = (upstreamRes.headers.get('content-type') || 'image/jpeg').toLowerCase();
      if (!ct.startsWith('image/')) {
        res.status(404).end();
        return;
      }
      res.setHeader('Content-Type', ct);
      res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
      if (upstreamRes.body) {
        const nodeStream = Readable.fromWeb(
          upstreamRes.body as unknown as import('stream/web').ReadableStream
        );
        nodeStream.on('error', () => {
          if (!res.headersSent) res.status(502).end();
          else res.end();
        });
        req.on('close', () => nodeStream.destroy());
        nodeStream.pipe(res);
      } else {
        res.end();
      }
    } catch {
      if (!res.headersSent) res.status(502).end();
    }
  });

  // Return 404 JSON for any unknown /api/* path
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const candidates = [
      path.resolve(process.cwd(), 'dist'),
      path.resolve(__dirname, 'dist'),
      path.resolve(__dirname, '..', 'dist'),
    ];
    const distDir =
      candidates.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) ||
      candidates[0];
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Study Astra server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Study Astra server:', err instanceof Error ? err.message : err);
  process.exit(1);
});
