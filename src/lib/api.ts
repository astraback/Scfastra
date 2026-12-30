import { Batch, CourseInfo, FolderItem, VideoStream } from '../types';

const folderMemoryCache = new Map<string, FolderResponse>();
const videoMemoryCache = new Map<string, Promise<VideoStream>>();

export interface BatchesResponse {
  batches: Batch[];
  total: number;
}

export async function fetchBatches(): Promise<BatchesResponse> {
  const res = await fetch('/api/catalog');
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load batches');
  return {
    batches: data.batches || [],
    total: data.total || 0,
  };
}

export async function fetchCourseInfo(courseId: string): Promise<CourseInfo> {
  const res = await fetch(`/api/batch/${encodeURIComponent(courseId)}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load batch details');
  return data as CourseInfo;
}

export interface FolderResponse {
  courseId: string;
  parentId: string;
  start: number;
  total: number;
  items: FolderItem[];
}

export async function fetchFolder(
  courseId: string,
  parentId = '-1',
  start = 0
): Promise<FolderResponse> {
  const key = `${courseId}:${parentId}:${start}`;
  const cached = folderMemoryCache.get(key);
  if (cached) return cached;

  const res = await fetch(
    `/api/batch/${encodeURIComponent(courseId)}/content?parent=${encodeURIComponent(
      parentId
    )}&start=${encodeURIComponent(String(start))}`
  );
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load folder contents');
  folderMemoryCache.set(key, data as FolderResponse);
  return data as FolderResponse;
}

export async function fetchCourseLive(
  courseId: string
): Promise<{ live: FolderItem[]; upcoming: FolderItem[] }> {
  const res = await fetch(`/api/batch/${encodeURIComponent(courseId)}/live`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load live classes');
  return { live: data.live || [], upcoming: data.upcoming || [] };
}

export async function fetchAllLive(): Promise<{ live: FolderItem[]; upcoming: FolderItem[] }> {
  const res = await fetch('/api/schedule/live');
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to load live schedule');
  return { live: data.live || [], upcoming: data.upcoming || [] };
}

export async function fetchVideoStream(courseId: string, videoId: string): Promise<VideoStream> {
  const key = `${courseId}:${videoId}`;
  const existing = videoMemoryCache.get(key);
  if (existing) {
    try {
      return await existing;
    } catch {
      videoMemoryCache.delete(key);
    }
  }

  const promise = (async () => {
    const res = await fetch(
      `/api/batch/${encodeURIComponent(courseId)}/stream/${encodeURIComponent(videoId)}`
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'This lecture is currently unavailable.');
    return data as VideoStream;
  })();

  videoMemoryCache.set(key, promise);
  promise.catch(() => {
    videoMemoryCache.delete(key);
  });
  return promise;
}

export function prefetchVideoStream(courseId: string, videoId: string): void {
  const key = `${courseId}:${videoId}`;
  if (!videoMemoryCache.has(key)) {
    fetchVideoStream(courseId, videoId).catch(() => {
      // silent prefetch
    });
  }
}

export function buildNoteUrl(noteToken: string, title = 'study-note', download = false): string {
  if (!noteToken) return '#';
  const params = new URLSearchParams({ name: title });
  if (download) params.set('dl', '1');
  return `/api/media/d/${encodeURIComponent(noteToken)}?${params.toString()}`;
}
