import { Clock, FileText, Play, Trash2 } from 'lucide-react';
import { FolderItem, HistoryItem } from '../types';

interface HistoryViewProps {
  history: HistoryItem[];
  onClearHistory: () => void;
  onResumeVideo: (item: FolderItem, batchTitle: string) => void;
  onResumePdf: (item: FolderItem, batchTitle: string) => void;
}

export function HistoryView({
  history,
  onClearHistory,
  onResumeVideo,
  onResumePdf,
}: HistoryViewProps) {
  const formatTime = (ts: number) => {
    const diffMin = Math.floor((Date.now() - ts) / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return new Date(ts).toLocaleDateString();
  };

  const toFolderItem = (h: HistoryItem): FolderItem => ({
    id: h.id,
    parentId: '',
    courseId: h.courseId,
    title: h.title,
    description: '',
    materialType: h.type,
    thumbnail: h.thumbnail,
    videosCount: 0,
    filesCount: 0,
    duration: h.duration || '',
    eventDate: '',
    dateAndTime: '',
    liveStatus: 0,
    noteToken: h.noteToken || '',
  });

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Study History
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Jump back into recently watched lectures and opened study notes.
          </p>
        </div>

        {history.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-red-300 hover:text-red-600 dark:border-slate-800 dark:bg-[#121820] dark:text-slate-300 dark:hover:border-red-500/40 dark:hover:text-red-400 sm:self-auto"
          >
            <Trash2 className="h-4 w-4" />
            <span>Clear History</span>
          </button>
        )}
      </div>

      {history.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-[#121820]">
          <Clock className="mx-auto mb-3 h-8 w-8 text-slate-400" />
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
            No recent activity yet
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Lectures you watch and notes you open will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {history.map((h) => (
            <button
              key={`${h.type}-${h.courseId}-${h.id}`}
              type="button"
              onClick={() =>
                h.type === 'VIDEO'
                  ? onResumeVideo(toFolderItem(h), h.batchTitle)
                  : onResumePdf(toFolderItem(h), h.batchTitle)
              }
              className="astra-card flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-emerald-400 dark:border-slate-800 dark:bg-[#121820] dark:hover:border-emerald-500/40"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
                {h.type === 'VIDEO' ? (
                  <Play className="h-5 w-5 fill-current" />
                ) : (
                  <FileText className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {h.type === 'VIDEO' ? 'Video lecture' : 'Study note'} · {formatTime(h.timestamp)}
                </p>
                <h3 className="mt-0.5 line-clamp-2 font-display text-sm font-bold text-slate-900 dark:text-white">
                  {h.title}
                </h3>
                <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">
                  {h.batchTitle}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
