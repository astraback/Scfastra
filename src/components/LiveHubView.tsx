import { useEffect, useState } from 'react';
import { Calendar, Loader2, Play, Radio, RefreshCw } from 'lucide-react';
import { FolderItem } from '../types';
import { fetchAllLive } from '../lib/api';

interface LiveHubViewProps {
  onOpenVideo: (item: FolderItem, batchTitle: string) => void;
}

export function LiveHubView({ onOpenVideo }: LiveHubViewProps) {
  const [live, setLive] = useState<FolderItem[]>([]);
  const [upcoming, setUpcoming] = useState<FolderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchAllLive();
      setLive(res.live);
      setUpcoming(res.upcoming);
    } catch (err) {
      setError((err as Error).message || 'Unable to load live schedule.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Live &amp; Upcoming Classes
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Active live streams and upcoming schedule across current Study Astra batches.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-800 dark:bg-[#121820] dark:text-slate-200 dark:hover:bg-slate-800 sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {loading ? (
        <div className="mt-12 flex flex-col items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-500" />
          <span>Checking live sessions across batches...</span>
        </div>
      ) : error ? (
        <div className="mt-8 rounded-2xl border border-red-200 bg-red-50/70 p-6 text-center text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-300">
          {error}
        </div>
      ) : live.length === 0 && upcoming.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-[#121820]">
          <Radio className="mx-auto mb-3 h-8 w-8 text-slate-400" />
          <p className="font-display text-base font-bold text-slate-900 dark:text-white">
            No live sessions scheduled right now
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Explore recorded lectures and study notes from any batch.
          </p>
        </div>
      ) : (
        <div className="mt-8 space-y-10">
          {live.length > 0 && (
            <section>
              <h2 className="mb-4 font-display text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                Streaming Now ({live.length})
              </h2>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {live.map((item) => (
                  <article
                    key={`${item.courseId}-${item.id}`}
                    className="astra-card flex flex-col overflow-hidden rounded-2xl border border-emerald-300 bg-white dark:border-emerald-500/40 dark:bg-[#121820]"
                  >
                    <div className="relative aspect-[16/9] w-full bg-slate-900">
                      {item.thumbnail || item.batchThumbnail ? (
                        <img
                          src={item.thumbnail || item.batchThumbnail}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 to-emerald-950">
                          <Radio className="h-9 w-9 text-emerald-400" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                      <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                        <Radio className="h-3.5 w-3.5 text-red-400" />
                        Live now
                      </span>
                    </div>
                    <div className="flex flex-1 flex-col p-4">
                      <p className="truncate text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        {item.batchTitle || `Batch ${item.courseId}`}
                      </p>
                      <h3 className="mt-1 line-clamp-2 font-display text-[15px] font-bold text-slate-900 dark:text-white">
                        {item.title}
                      </h3>
                      {item.dateAndTime && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {item.dateAndTime}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onOpenVideo(item, item.batchTitle || `Batch ${item.courseId}`)
                        }
                        className="mt-auto pt-4"
                      >
                        <span className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950">
                          <Play className="h-4 w-4 fill-current" />
                          <span>Watch Live</span>
                        </span>
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {upcoming.length > 0 && (
            <section>
              <h2 className="mb-4 font-display text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                Upcoming Schedule ({upcoming.length})
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {upcoming.map((item) => (
                  <article
                    key={`${item.courseId}-${item.id}`}
                    className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#121820]"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        <Calendar className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          {item.batchTitle || `Batch ${item.courseId}`}
                        </p>
                        <h3 className="mt-0.5 line-clamp-2 font-display text-[15px] font-bold text-slate-900 dark:text-white">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {item.dateAndTime || item.eventDate || 'Scheduled soon'}
                        </p>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
