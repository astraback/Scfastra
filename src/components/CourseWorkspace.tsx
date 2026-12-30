import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Play,
  Radio,
  Search,
  User,
  X,
} from 'lucide-react';
import { Batch, BreadcrumbNode, CourseInfo, CourseTab, FolderItem } from '../types';
import {
  buildNoteUrl,
  fetchCourseInfo,
  fetchCourseLive,
  fetchFolder,
  prefetchVideoStream,
} from '../lib/api';

interface CourseWorkspaceProps {
  batch: Batch;
  isFavorite: boolean;
  completedIds: string[];
  onBack: () => void;
  onToggleFavorite: (batchId: string) => void;
  onOpenVideo: (
    item: FolderItem,
    batchTitle: string,
    playlist?: FolderItem[],
    notes?: FolderItem[]
  ) => void;
  onOpenPdf: (item: FolderItem, batchTitle: string) => void;
}

function FolderThumb({ item }: { item: FolderItem }) {
  const [failed, setFailed] = useState(false);

  if (item.thumbnail && !failed) {
    return (
      <img
        src={item.thumbnail}
        alt={item.title}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-10 w-14 shrink-0 rounded-lg object-cover border border-slate-200 dark:border-slate-700/80"
      />
    );
  }

  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-slate-300 bg-slate-100 font-display text-xs font-bold text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
      SA
    </div>
  );
}

function LectureThumb({ item }: { item: FolderItem }) {
  const [failed, setFailed] = useState(false);
  return item.thumbnail && !failed ? (
    <img
      src={item.thumbnail}
      alt={item.title}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  ) : (
    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-emerald-950">
      <Play className="h-10 w-10 text-emerald-400/90" />
    </div>
  );
}

export function CourseWorkspace({
  batch,
  isFavorite,
  completedIds,
  onBack,
  onToggleFavorite,
  onOpenVideo,
  onOpenPdf,
}: CourseWorkspaceProps) {
  const [tab, setTab] = useState<CourseTab>('content');
  const [info, setInfo] = useState<CourseInfo | null>(null);
  const [infoLoading, setInfoLoading] = useState(true);

  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbNode[]>([
    { id: '-1', title: 'All Content' },
  ]);
  const [items, setItems] = useState<FolderItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [rootTotals, setRootTotals] = useState<{ videos: number; files: number } | null>(null);
  const [folderLoading, setFolderLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [liveData, setLiveData] = useState<{ live: FolderItem[]; upcoming: FolderItem[] }>({
    live: [],
    upcoming: [],
  });
  const [liveLoading, setLiveLoading] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  const [previewImage, setPreviewImage] = useState<FolderItem | null>(null);

  const currentFolderId = breadcrumbs[breadcrumbs.length - 1].id;

  // Load course info + initial live classes count
  useEffect(() => {
    let active = true;
    setInfoLoading(true);
    setInfo(null);
    setRootTotals(null);
    setTab('content');
    setBreadcrumbs([{ id: '-1', title: 'All Content' }]);
    setSearchQuery('');

    fetchCourseInfo(batch.id)
      .then((res) => {
        if (active) setInfo(res);
      })
      .catch(() => {
        if (active) setInfo(null);
      })
      .finally(() => {
        if (active) setInfoLoading(false);
      });

    setLiveLoading(true);
    setLiveError(null);
    fetchCourseLive(batch.id)
      .then((res) => {
        if (active) setLiveData(res);
      })
      .catch((err: Error) => {
        if (active) setLiveError(err.message);
      })
      .finally(() => {
        if (active) setLiveLoading(false);
      });

    return () => {
      active = false;
    };
  }, [batch.id]);

  // Load current folder
  useEffect(() => {
    let active = true;
    setFolderLoading(true);
    setFolderError(null);

    fetchFolder(batch.id, currentFolderId, 0)
      .then((res) => {
        if (!active) return;
        // Auto-step into a single "Home" root folder cleanly just like screenshots 3-5
        if (
          currentFolderId === '-1' &&
          res.items.length === 1 &&
          res.items[0].materialType === 'FOLDER'
        ) {
          const homeFolder = res.items[0];
          setRootTotals({ videos: homeFolder.videosCount, files: homeFolder.filesCount });
          setBreadcrumbs([
            { id: '-1', title: 'All Content' },
            { id: homeFolder.id, title: homeFolder.title },
          ]);
          return;
        }
        setItems(res.items);
        setTotalItems(res.total);
      })
      .catch((err: Error) => {
        if (active) setFolderError(err.message);
      })
      .finally(() => {
        if (active) setFolderLoading(false);
      });

    return () => {
      active = false;
    };
  }, [batch.id, currentFolderId]);

  const handleLoadMore = async () => {
    setLoadingMore(true);
    try {
      const res = await fetchFolder(batch.id, currentFolderId, items.length);
      setItems((prev) => {
        const existing = new Set(prev.map((x) => x.id));
        const extra = res.items.filter((x) => !existing.has(x.id));
        return [...prev, ...extra];
      });
      setTotalItems(res.total);
    } catch {
      // Keep current list visible
    } finally {
      setLoadingMore(false);
    }
  };

  const handleOpenFolder = (folder: FolderItem) => {
    setSearchQuery('');
    setBreadcrumbs((prev) => [...prev, { id: folder.id, title: folder.title }]);
  };

  const handleBreadcrumbClick = (index: number) => {
    setSearchQuery('');
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.materialType.toLowerCase().includes(q)
    );
  }, [items, searchQuery]);

  const folders = filteredItems.filter((i) => i.materialType === 'FOLDER');
  const videos = filteredItems.filter((i) => i.materialType === 'VIDEO');
  const pdfs = filteredItems.filter((i) => i.materialType === 'PDF');
  const images = filteredItems.filter((i) => i.materialType === 'IMAGE');

  const isTopSubjectLevel = breadcrumbs.length <= 2;
  const folderSectionHeading = isTopSubjectLevel ? 'Subjects' : 'Chapters';

  const getDownloadHref = (item: FolderItem) => {
    return buildNoteUrl(item.noteToken, item.title, true);
  };

  const displayTitle = info?.name || batch.title;
  const totalLiveCount = liveData.live.length + liveData.upcoming.length;
  const totalVideosCount = (info?.videoCount || 0) > 0 ? info!.videoCount : (rootTotals?.videos ?? 0);
  const totalNotesCount = (info?.pdfCount || 0) > 0 ? info!.pdfCount : (rootTotals?.files ?? 0);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
      {/* Top Batch Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-[#121820] dark:text-slate-200 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            aria-label="Back to batches"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              {displayTitle}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>Batch {batch.id}</span>
              <span aria-hidden="true">·</span>
              <span>{info?.examName || batch.category}</span>
              {(totalVideosCount > 0 || totalNotesCount > 0) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {totalVideosCount} Videos · {totalNotesCount} Notes
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onToggleFavorite(batch.id)}
          className={`inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 self-start rounded-xl border px-4 py-2 text-sm font-semibold transition-colors sm:self-auto ${
            isFavorite
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#121820] dark:text-slate-200 dark:hover:bg-slate-800'
          }`}
        >
          {isFavorite ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
          <span>{isFavorite ? 'Saved Batch' : 'Save Batch'}</span>
        </button>
      </div>

      {/* Restricted batch notice if upstream reports unavailable */}
      {batch.playable === false && (
        <div className="mt-5 flex flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <p>
            Video streams in this batch are currently restricted by the source server. Folders and available notes can still be browsed.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="shrink-0 self-start rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 sm:self-auto dark:border-amber-500/40 dark:bg-transparent dark:text-amber-200 dark:hover:bg-amber-500/20"
          >
            View Active Batches
          </button>
        </div>
      )}

      {/* Underline Tab Bar (matching screenshots 3-5) */}
      <div className="mt-6 flex items-center gap-6 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {(
          [
            { id: 'content', label: 'All Content' },
            {
              id: 'live',
              label: totalLiveCount > 0 ? `Live Classes (${totalLiveCount})` : 'Live Classes',
            },
            { id: 'overview', label: 'Overview' },
          ] as { id: CourseTab; label: string }[]
        ).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative whitespace-nowrap shrink-0 pb-3.5 text-sm font-semibold transition-colors focus:outline-none ${
                active
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {t.label}
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-t bg-emerald-600 dark:bg-emerald-400" />
              )}
            </button>
          );
        })}
      </div>

      {/* ALL CONTENT TAB */}
      {tab === 'content' && (
        <div className="mt-5">
          {/* Breadcrumbs + Search bar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <nav
              aria-label="Folder breadcrumb"
              className="flex flex-wrap items-center gap-1.5 text-sm"
            >
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <div key={`${crumb.id}-${idx}`} className="flex items-center gap-1.5">
                    {idx > 0 && (
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400 dark:text-slate-600" />
                    )}
                    <button
                      type="button"
                      onClick={() => handleBreadcrumbClick(idx)}
                      disabled={isLast}
                      className={`max-w-[200px] truncate font-medium transition-colors ${
                        isLast
                          ? 'text-slate-900 dark:text-white cursor-default'
                          : 'text-emerald-600 hover:underline dark:text-emerald-400'
                      }`}
                    >
                      {crumb.title}
                    </button>
                  </div>
                );
              })}
            </nav>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chapters or notes..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-800 dark:bg-[#121820] dark:text-white dark:placeholder:text-slate-500"
              />
            </div>
          </div>

          {folderLoading ? (
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-[#121820]"
                />
              ))}
            </div>
          ) : folderError ? (
            <div className="mt-8 rounded-2xl border border-red-200 bg-red-50/70 p-6 text-center dark:border-red-900/40 dark:bg-red-950/20">
              <p className="text-sm font-medium text-red-700 dark:text-red-300">{folderError}</p>
              <button
                type="button"
                onClick={() => setBreadcrumbs([...breadcrumbs])}
                className="mt-3 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
              >
                Retry
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-[#121820]">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                {searchQuery
                  ? `No matches found for "${searchQuery}".`
                  : 'No content has been added to this folder yet.'}
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-8">
              {/* Subjects / Chapters Grid (screenshots 3-5) */}
              {folders.length > 0 && (
                <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F141B] sm:p-6">
                  <h2 className="mb-4 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {folderSectionHeading}
                  </h2>
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                    {folders.map((folder) => (
                      <button
                        key={folder.id}
                        type="button"
                        onClick={() => handleOpenFolder(folder)}
                        className="astra-card group flex min-h-[76px] items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 px-4 py-3 text-left hover:border-emerald-400 hover:bg-white dark:border-slate-800 dark:bg-[#121820] dark:hover:border-emerald-500/50 dark:hover:bg-[#161D27] focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <FolderThumb item={folder} />
                          <div className="min-w-0">
                            <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
                              {folder.title}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {folder.videosCount} Videos
                              {folder.filesCount > 0 ? ` · ${folder.filesCount} Notes` : ''}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-500" />
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Study Notes Grid (screenshot 6) */}
              {pdfs.length > 0 && (
                <section>
                  <h2 className="mb-4 font-display text-lg font-bold text-slate-900 dark:text-white">
                    Study Notes
                  </h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {pdfs.map((note) => (
                      <article
                        key={note.id}
                        className="astra-card flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 hover:border-emerald-400 dark:border-slate-800 dark:bg-[#121820] dark:hover:border-emerald-500/40"
                      >
                        <div className="flex items-start gap-3.5">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
                            <FileText className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold tracking-wider text-slate-500 dark:text-slate-400">
                              Study note
                            </p>
                            <h3 className="mt-1 line-clamp-2 font-display text-[15px] font-bold leading-snug text-slate-900 dark:text-white">
                              {note.title}
                            </h3>
                          </div>
                        </div>

                        <div className="mt-5 flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => onOpenPdf(note, displayTitle)}
                            className="flex min-h-[40px] flex-1 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-800 transition-colors hover:border-emerald-400 hover:bg-emerald-50 hover:text-emerald-700 dark:border-slate-700/80 dark:bg-[#0D131A] dark:text-slate-100 dark:hover:border-emerald-500/50 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-300"
                          >
                            <span>Open Notes</span>
                            <ExternalLink className="h-4 w-4 text-slate-400" />
                          </button>
                          {note.noteToken && (
                            <a
                              href={getDownloadHref(note)}
                              download
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:border-emerald-400 hover:text-emerald-600 dark:border-slate-700/80 dark:bg-[#0D131A] dark:text-slate-300 dark:hover:border-emerald-500/50 dark:hover:text-emerald-400"
                              title="Download PDF"
                              aria-label={`Download ${note.title}`}
                            >
                              <Download className="h-4 w-4" />
                            </a>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {/* Video Lectures Grid */}
              {videos.length > 0 && (
                <section>
                  <h2 className="mb-4 font-display text-lg font-bold text-slate-900 dark:text-white">
                    Lectures
                  </h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {videos.map((video) => {
                      const isDone = completedIds.includes(video.id);
                      const hasNote = Boolean(video.noteToken);
                      return (
                        <article
                          key={video.id}
                          onMouseEnter={() => prefetchVideoStream(video.courseId, video.id)}
                          className="astra-card group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white hover:border-emerald-400 dark:border-slate-800 dark:bg-[#121820] dark:hover:border-emerald-500/40"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenVideo(video, displayTitle, videos, pdfs)}
                            className="relative aspect-[16/9] w-full overflow-hidden bg-slate-900 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500"
                          >
                            <LectureThumb item={video} />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/15 to-transparent flex items-center justify-center">
                              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/95 text-emerald-600 shadow-md transition-transform duration-200 group-hover:scale-110">
                                <Play className="ml-0.5 h-5 w-5 fill-current" />
                              </span>
                            </div>
                          </button>
                          <div className="flex flex-1 flex-col p-4">
                            <h3 className="line-clamp-2 font-display text-[15px] font-bold leading-snug text-slate-900 dark:text-white">
                              {video.title}
                            </h3>
                            <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {video.duration ? (
                                <span>{video.duration}</span>
                              ) : (
                                <span>Video lecture</span>
                              )}
                              {video.eventDate && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>{video.eventDate.split(' ')[0]}</span>
                                </>
                              )}
                              {isDone && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    Watched
                                  </span>
                                </>
                              )}
                            </p>

                            <div className="mt-auto flex items-center gap-2 pt-4">
                              <button
                                type="button"
                                onClick={() => onOpenVideo(video, displayTitle, videos, pdfs)}
                                className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                              >
                                <Play className="h-3.5 w-3.5 fill-current" />
                                <span>Watch</span>
                              </button>
                              {hasNote && (
                                <button
                                  type="button"
                                  onClick={() => onOpenPdf(video, displayTitle)}
                                  className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:border-emerald-400 hover:text-emerald-600 dark:border-slate-700 dark:text-slate-200 dark:hover:border-emerald-500/50 dark:hover:text-emerald-400"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                  <span>Notes</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Schedules / Images */}
              {images.length > 0 && (
                <section>
                  <h2 className="mb-4 font-display text-lg font-bold text-slate-900 dark:text-white">
                    Schedules &amp; Resources
                  </h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {images.map((imgItem) => (
                      <button
                        key={imgItem.id}
                        type="button"
                        onClick={() => setPreviewImage(imgItem)}
                        className="astra-card group flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-emerald-400 dark:border-slate-800 dark:bg-[#121820] dark:hover:border-emerald-500/40"
                      >
                        <div className="h-14 w-20 shrink-0 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-900">
                          {imgItem.thumbnail || imgItem.imageUrl ? (
                            <img
                              src={imgItem.thumbnail || imgItem.imageUrl}
                              alt={imgItem.title}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-slate-400">
                              <ImageIcon className="h-5 w-5" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            Schedule image
                          </p>
                          <p className="mt-0.5 truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                            {imgItem.title}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Load More pagination */}
              {!searchQuery && items.length < totalItems && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-2 text-sm font-semibold text-slate-800 transition-colors hover:border-emerald-500 hover:text-emerald-600 disabled:opacity-60 dark:border-slate-700 dark:bg-[#121820] dark:text-slate-100 dark:hover:border-emerald-500"
                  >
                    {loadingMore && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>Load More ({totalItems - items.length} remaining)</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* LIVE CLASSES TAB */}
      {tab === 'live' && (
        <div className="mt-6 space-y-8">
          {liveLoading ? (
            <div className="flex items-center justify-center py-14 text-sm text-slate-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-emerald-500" />
              Checking live schedule...
            </div>
          ) : liveError ? (
            <div className="rounded-2xl border border-red-200 bg-red-50/70 p-6 text-center text-sm text-red-700 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-300">
              {liveError}
            </div>
          ) : liveData.live.length === 0 && liveData.upcoming.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-[#121820]">
              <Radio className="mx-auto mb-3 h-8 w-8 text-slate-400" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                No live classes right now
              </h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                All recorded sessions are ready inside the All Content tab.
              </p>
            </div>
          ) : (
            <>
              {liveData.live.length > 0 && (
                <section>
                  <h2 className="mb-4 font-display text-lg font-bold text-slate-900 dark:text-white">
                    Live Now
                  </h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {liveData.live.map((item) => (
                      <article
                        key={item.id}
                        className="overflow-hidden rounded-2xl border border-emerald-300 bg-white dark:border-emerald-500/40 dark:bg-[#121820]"
                      >
                        <div className="relative aspect-[16/9] w-full bg-slate-900">
                          <LectureThumb item={item} />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                            <Radio className="h-3.5 w-3.5 text-red-400" />
                            Live now
                          </span>
                        </div>
                        <div className="p-4">
                          <h3 className="line-clamp-2 font-display text-[15px] font-bold text-slate-900 dark:text-white">
                            {item.title}
                          </h3>
                          {item.dateAndTime && (
                            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                              {item.dateAndTime}
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenVideo(item, displayTitle, liveData.live, [])}
                            className="mt-4 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
                          >
                            <Play className="h-4 w-4 fill-current" />
                            <span>Watch Live</span>
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {liveData.upcoming.length > 0 && (
                <section>
                  <h2 className="mb-4 font-display text-lg font-bold text-slate-900 dark:text-white">
                    Upcoming Classes
                  </h2>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {liveData.upcoming.map((item) => (
                      <article
                        key={item.id}
                        className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#121820]"
                      >
                        <div className="flex items-start gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            <Calendar className="h-5 w-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                              Upcoming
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
            </>
          )}
        </div>
      )}

      {/* OVERVIEW TAB */}
      {tab === 'overview' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121820]">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                About this batch
              </h2>
              {infoLoading ? (
                <div className="mt-4 space-y-2">
                  <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-4 w-full animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                  <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                </div>
              ) : (
                <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {info?.description ||
                    'Complete syllabus coverage with live lectures, recorded revision sessions, chapter assignments, and downloadable study notes.'}
                </p>
              )}
            </section>

            {info && info.features.length > 0 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121820]">
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  What&apos;s included
                </h2>
                <ul className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {info.features.map((feat, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <aside className="space-y-6">
            <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121820]">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Batch summary
              </h2>
              <dl className="mt-4 space-y-3 text-sm tabular-nums">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                  <dt className="text-slate-500 dark:text-slate-400">Videos</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">
                    {totalVideosCount > 0 ? totalVideosCount : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                  <dt className="text-slate-500 dark:text-slate-400">Study Notes</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">
                    {totalNotesCount > 0 ? totalNotesCount : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 dark:border-slate-800">
                  <dt className="text-slate-500 dark:text-slate-400">Start Date</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">
                    {info?.startDate || '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-slate-500 dark:text-slate-400">Validity</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white">
                    {info?.validity ? `${info.validity} months` : '—'}
                  </dd>
                </div>
              </dl>
            </section>

            {info?.teacherName && (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#121820]">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Faculty
                </h2>
                <div className="mt-4 flex items-center gap-3">
                  {info.teacherImage ? (
                    <img
                      src={info.teacherImage}
                      alt={info.teacherName}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                    />
                  ) : (
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
                      <User className="h-5 w-5" />
                    </div>
                  )}
                  <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    {info.teacherName}
                  </p>
                </div>
              </section>
            )}
          </aside>
        </div>
      )}

      {/* Image Lightbox */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl bg-white dark:bg-[#121820]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <h3 className="truncate font-display text-sm font-bold text-slate-900 dark:text-white">
                {previewImage.title}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                aria-label="Close preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[80vh] overflow-auto bg-slate-950 p-2">
              <img
                src={previewImage.thumbnail || previewImage.imageUrl}
                alt={previewImage.title}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[75vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
