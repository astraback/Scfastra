import { useState } from 'react';
import { BookOpen, Bookmark, BookmarkCheck, Check } from 'lucide-react';
import { Batch } from '../types';

interface BatchCardProps {
  batch: Batch;
  isFavorite: boolean;
  isEnrolled: boolean;
  onStudy: (batch: Batch) => void;
  onToggleFavorite: (batchId: string) => void;
  onToggleEnroll: (batchId: string) => void;
}

export function BatchCard({
  batch,
  isFavorite,
  isEnrolled,
  onStudy,
  onToggleFavorite,
  onToggleEnroll,
}: BatchCardProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <article className="astra-card group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md dark:border-slate-800 dark:bg-[#121820] dark:shadow-none dark:hover:border-emerald-500/40">
      {/* Thumbnail stage */}
      <button
        type="button"
        onClick={() => onStudy(batch)}
        className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100 text-left dark:bg-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500"
      >
        {batch.thumbnail && !imgError ? (
          <img
            src={batch.thumbnail}
            alt={batch.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-emerald-50/70 to-slate-200 px-6 text-center dark:from-slate-900 dark:via-emerald-950/30 dark:to-slate-900">
            <BookOpen className="mb-2 h-8 w-8 text-emerald-600/80 dark:text-emerald-400/80" />
            <span className="line-clamp-2 font-display text-sm font-semibold text-slate-700 dark:text-slate-300">
              {batch.title}
            </span>
          </div>
        )}
      </button>

      {/* Body */}
      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-2 font-display text-[15px] font-bold leading-snug text-slate-900 dark:text-white">
            {batch.title}
          </h3>
          <button
            type="button"
            onClick={() => onToggleFavorite(batch.id)}
            className={`shrink-0 rounded-lg p-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
              isFavorite
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200'
            }`}
            aria-label={isFavorite ? 'Remove from saved' : 'Save batch'}
            title={isFavorite ? 'Saved' : 'Save batch'}
          >
            {isFavorite ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
          </button>
        </div>

        {/* Clean unboxed metadata */}
        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          <span>Batch {batch.id}</span>
          <span aria-hidden="true">·</span>
          <span>{batch.category}</span>
          {batch.playable === true && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-emerald-600 dark:text-emerald-400">Active</span>
            </>
          )}
          {batch.playable === false && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-amber-600 dark:text-amber-400">Restricted</span>
            </>
          )}
        </p>

        {/* Action row */}
        <div className="mt-auto grid grid-cols-2 gap-2.5 pt-4">
          <button
            type="button"
            onClick={() => onStudy(batch)}
            className="flex min-h-[40px] items-center justify-center whitespace-nowrap rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 active:scale-[0.99] dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            Let&apos;s Study
          </button>
          <button
            type="button"
            onClick={() => onToggleEnroll(batch.id)}
            className={`flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-4 py-2 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
              isEnrolled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
                : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600 dark:hover:bg-slate-800'
            }`}
          >
            {isEnrolled && <Check className="h-3.5 w-3.5" />}
            <span>{isEnrolled ? 'Enrolled' : 'Enroll'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
