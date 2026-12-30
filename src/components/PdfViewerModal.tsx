import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  ExternalLink,
  Loader2,
  X,
} from 'lucide-react';
import { FolderItem } from '../types';
import { buildNoteUrl } from '../lib/api';

interface PdfViewerModalProps {
  item: FolderItem;
  batchTitle: string;
  onClose: () => void;
}

const pdfBlobCache = new Map<string, string>();

export function PdfViewerModal({ item, batchTitle, onClose }: PdfViewerModalProps) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [viewerUrl, setViewerUrl] = useState<string>('');
  const [downloadUrl, setDownloadUrl] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');

  useEffect(() => {
    let active = true;
    const cacheKey = `${item.courseId}:${item.id}:${item.noteToken}`;
    const cachedBlobUrl = pdfBlobCache.get(cacheKey);
    const viewHref = buildNoteUrl(item.noteToken, item.title, false);
    const dlHref = buildNoteUrl(item.noteToken, item.title, true);

    if (cachedBlobUrl) {
      setViewerUrl(cachedBlobUrl);
      setDownloadUrl(dlHref);
      setStatus('ready');
      return;
    }

    if (!item.noteToken) {
      setStatus('error');
      setErrorMessage('No study note file is attached to this item.');
      return;
    }

    setStatus('loading');
    setErrorMessage('');

    (async () => {
      try {
        const res = await fetch(viewHref);
        if (!active) return;
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('pdf')) {
          const blob = await res.blob();
          if (!active) return;
          if (blob.size >= 100) {
            const objectUrl = URL.createObjectURL(blob);
            if (pdfBlobCache.size > 30) {
              const firstKey = pdfBlobCache.keys().next().value;
              if (firstKey) {
                const oldUrl = pdfBlobCache.get(firstKey);
                if (oldUrl) URL.revokeObjectURL(oldUrl);
                pdfBlobCache.delete(firstKey);
              }
            }
            pdfBlobCache.set(cacheKey, objectUrl);
            setViewerUrl(objectUrl);
            setDownloadUrl(dlHref);
            setStatus('ready');
            return;
          }
        }
      } catch {
        // fall through to error state
      }
      if (active) {
        setStatus('error');
        setErrorMessage('This study note is currently unavailable.');
      }
    })();

    return () => {
      active = false;
    };
  }, [item.courseId, item.id, item.noteToken, item.title]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-[#0F141B]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800 sm:px-5">
          <div className="min-w-0">
            <h2 className="truncate font-display text-base font-bold text-slate-900 dark:text-white">
              {item.title}
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
              {batchTitle} · Study Note PDF
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {status === 'ready' && downloadUrl && (
              <>
                <a
                  href={viewerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden sm:inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Open Tab</span>
                </a>
                <a
                  href={downloadUrl}
                  download
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </a>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
              aria-label="Close PDF viewer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="relative flex-1 bg-slate-100 dark:bg-[#0B0F14]">
          {status === 'loading' && (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
              <Loader2 className="h-8 w-8 animate-spin text-emerald-500" />
              <p className="text-sm">Loading study note...</p>
            </div>
          )}

          {status === 'error' && (
            <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
              <AlertCircle className="mb-3 h-10 w-10 text-amber-500" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Note Unavailable
              </h3>
              <p className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">
                {errorMessage}
              </p>
            </div>
          )}

          {status === 'ready' && viewerUrl && (
            <iframe
              src={viewerUrl}
              title={item.title}
              className="h-full w-full border-0"
            />
          )}
        </div>
      </div>
    </div>
  );
}
