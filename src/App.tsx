/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import { Bookmark, RefreshCw, Search, ShieldOff } from 'lucide-react';
import { AppView, Batch, FolderItem, HistoryItem } from './types';
import { fetchBatches } from './lib/api';
import { initInspectProtection } from './lib/protection';
import {
  getCompletedIds,
  getEnrolled,
  getFavorites,
  getHistory,
  getSavedTheme,
  saveCompletedIds,
  saveEnrolled,
  saveFavorites,
  saveHistory,
  saveTheme,
} from './lib/storage';
import { Header } from './components/Header';
import { BatchCard } from './components/BatchCard';
import { CourseWorkspace } from './components/CourseWorkspace';
import { VideoPlayerModal } from './components/VideoPlayerModal';
import { PdfViewerModal } from './components/PdfViewerModal';
import { LiveHubView } from './components/LiveHubView';
import { HistoryView } from './components/HistoryView';
import { TelegramPopup } from './components/TelegramPopup';

export default function App() {
  const [blocked, setBlocked] = useState(false);
  const [showTelegram, setShowTelegram] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => getSavedTheme());
  const [view, setView] = useState<AppView>('batches');
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeBatch, setActiveBatch] = useState<Batch | null>(null);

  const [favorites, setFavorites] = useState<string[]>(() => getFavorites());
  const [enrolled, setEnrolled] = useState<string[]>(() => getEnrolled());
  const [history, setHistory] = useState<HistoryItem[]>(() => getHistory());
  const [completedIds, setCompletedIds] = useState<string[]>(() => getCompletedIds());

  const [videoModal, setVideoModal] = useState<{
    item: FolderItem;
    batchTitle: string;
    playlist: FolderItem[];
    notes: FolderItem[];
  } | null>(null);
  const [pdfModal, setPdfModal] = useState<{ item: FolderItem; batchTitle: string } | null>(null);

  // Client-side inspect/DevTools deterrence
  useEffect(() => {
    return initInspectProtection(() => setBlocked(true));
  }, []);

  // Sync Tailwind dark mode class
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  const loadAllBatches = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchBatches();
      setBatches(res.batches);
    } catch (err) {
      setError((err as Error).message || 'Unable to fetch batches.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllBatches();
  }, []);

  const toggleFavorite = (batchId: string) => {
    setFavorites((prev) => {
      const next = prev.includes(batchId)
        ? prev.filter((id) => id !== batchId)
        : [batchId, ...prev];
      saveFavorites(next);
      return next;
    });
  };

  const toggleEnroll = (batchId: string) => {
    setEnrolled((prev) => {
      const next = prev.includes(batchId)
        ? prev.filter((id) => id !== batchId)
        : [batchId, ...prev];
      saveEnrolled(next);
      return next;
    });
  };

  const toggleComplete = (videoId: string) => {
    setCompletedIds((prev) => {
      const next = prev.includes(videoId)
        ? prev.filter((id) => id !== videoId)
        : [videoId, ...prev];
      saveCompletedIds(next);
      return next;
    });
  };

  const recordHistory = (entry: HistoryItem) => {
    setHistory((prev) => {
      const filtered = prev.filter(
        (h) => !(h.type === entry.type && h.courseId === entry.courseId && h.id === entry.id)
      );
      const next = [entry, ...filtered].slice(0, 60);
      saveHistory(next);
      return next;
    });
  };

  const handleOpenVideo = (
    item: FolderItem,
    batchTitle: string,
    playlist: FolderItem[] = [],
    notes: FolderItem[] = []
  ) => {
    recordHistory({
      id: item.id,
      courseId: item.courseId,
      batchTitle,
      title: item.title,
      type: 'VIDEO',
      thumbnail: item.thumbnail,
      duration: item.duration,
      noteToken: item.noteToken,
      timestamp: Date.now(),
    });
    setVideoModal({ item, batchTitle, playlist, notes });
  };

  const handleOpenPdf = (item: FolderItem, batchTitle: string) => {
    recordHistory({
      id: item.id,
      courseId: item.courseId,
      batchTitle,
      title: item.title,
      type: 'PDF',
      thumbnail: item.thumbnail,
      noteToken: item.noteToken,
      timestamp: Date.now(),
    });
    setPdfModal({ item, batchTitle });
  };

  const handleClearHistory = () => {
    setHistory([]);
    saveHistory([]);
  };

  const handleOpenBatch = (batch: Batch) => {
    setActiveBatch(batch);
    setView('course');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (nextView: AppView) => {
    setView(nextView);
    if (nextView !== 'course') {
      setActiveBatch(null);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const visibleBatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return batches.filter((b) => {
      if (view === 'favorites' && !favorites.includes(b.id) && !enrolled.includes(b.id)) {
        return false;
      }
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q)
      );
    });
  }, [batches, view, searchQuery, favorites, enrolled]);

  const savedCombinedCount = useMemo(() => {
    return new Set([...favorites, ...enrolled]).size;
  }, [favorites, enrolled]);

  if (blocked) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0B0F14] px-6 text-center text-slate-100">
        <ShieldOff className="mb-3 h-10 w-10 text-amber-400" />
        <h1 className="font-display text-xl font-bold">Session Closed</h1>
        <p className="mt-1.5 max-w-sm text-sm text-slate-400">
          Developer inspection tools are not permitted on this site.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F7FA] text-slate-900 dark:bg-[#0B0F14] dark:text-slate-100">
      <Header
        activeView={view}
        theme={theme}
        favoritesCount={savedCombinedCount}
        onNavigate={handleNavigate}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />

      <main className="flex-1">
        {(view === 'batches' || view === 'favorites') && (
          <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 lg:px-8">
            {/* Search bar */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search batches..."
                className="w-full rounded-2xl border border-slate-200 bg-white py-3.5 pl-11 pr-4 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 transition-colors focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-800 dark:bg-[#121820] dark:text-white dark:shadow-none dark:placeholder:text-slate-500"
              />
            </div>

            {/* Section heading & count */}
            <div className="mb-5 mt-7 flex items-baseline justify-between gap-4">
              <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
                {view === 'favorites' ? 'Saved & Enrolled Batches' : 'Batches'}
              </h1>
              <span className="text-sm font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                {loading ? 'Loading...' : `${visibleBatches.length} batches`}
              </span>
            </div>

            {/* Grid States */}
            {loading ? (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#121820]"
                  >
                    <div className="aspect-[16/9] w-full animate-pulse bg-slate-200 dark:bg-slate-800" />
                    <div className="space-y-3 p-5">
                      <div className="h-4 w-4/5 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                      <div className="h-3 w-1/3 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
                      <div className="grid grid-cols-2 gap-2.5 pt-2">
                        <div className="h-10 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
                        <div className="h-10 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/70" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="rounded-2xl border border-red-200 bg-red-50/70 p-8 text-center dark:border-red-900/40 dark:bg-red-950/20">
                <p className="text-sm font-medium text-red-700 dark:text-red-300">{error}</p>
                <button
                  type="button"
                  onClick={loadAllBatches}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>Try Again</span>
                </button>
              </div>
            ) : visibleBatches.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-[#121820]">
                <Bookmark className="mx-auto mb-3 h-8 w-8 text-slate-400" />
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {view === 'favorites' ? 'No saved batches yet' : 'No matching batches found'}
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {view === 'favorites'
                    ? 'Click Enroll or the bookmark icon on any batch to keep it handy here.'
                    : 'Try adjusting your search query.'}
                </p>
                {(searchQuery || view === 'favorites') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setView('batches');
                    }}
                    className="mt-4 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
                  >
                    Browse All Batches
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {visibleBatches.map((batch) => (
                  <BatchCard
                    key={batch.id}
                    batch={batch}
                    isFavorite={favorites.includes(batch.id)}
                    isEnrolled={enrolled.includes(batch.id)}
                    onStudy={handleOpenBatch}
                    onToggleFavorite={toggleFavorite}
                    onToggleEnroll={toggleEnroll}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {view === 'course' && activeBatch && (
          <CourseWorkspace
            batch={activeBatch}
            isFavorite={favorites.includes(activeBatch.id)}
            completedIds={completedIds}
            onBack={() => handleNavigate('batches')}
            onToggleFavorite={toggleFavorite}
            onOpenVideo={handleOpenVideo}
            onOpenPdf={handleOpenPdf}
          />
        )}

        {view === 'live' && <LiveHubView onOpenVideo={handleOpenVideo} />}

        {view === 'history' && (
          <HistoryView
            history={history}
            onClearHistory={handleClearHistory}
            onResumeVideo={handleOpenVideo}
            onResumePdf={handleOpenPdf}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200/80 bg-white py-6 dark:border-slate-800/80 dark:bg-[#0B0F14]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 text-xs text-slate-500 dark:text-slate-400 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <img
              src="/assets/aistudio/image_c30497c6.png"
              alt="Study Astra"
              className="astra-logo-blend h-5 w-5 object-contain bg-white"
              referrerPolicy="no-referrer"
            />
            <span className="font-display font-semibold text-slate-700 dark:text-slate-200">
              Study Astra
            </span>
          </div>
          <p>Live batches, recorded lectures, and downloadable study notes.</p>
        </div>
      </footer>

      {/* Video Player Modal */}
      {videoModal && (
        <VideoPlayerModal
          item={videoModal.item}
          batchTitle={videoModal.batchTitle}
          playlistVideos={videoModal.playlist}
          chapterNotes={videoModal.notes}
          completedIds={completedIds}
          onClose={() => setVideoModal(null)}
          onSelectVideo={(nextItem) =>
            handleOpenVideo(nextItem, videoModal.batchTitle, videoModal.playlist, videoModal.notes)
          }
          onToggleComplete={toggleComplete}
          onOpenPdf={(pdfItem, title) => handleOpenPdf(pdfItem, title)}
        />
      )}

      {/* PDF Viewer Modal */}
      {pdfModal && (
        <PdfViewerModal
          item={pdfModal.item}
          batchTitle={pdfModal.batchTitle}
          onClose={() => setPdfModal(null)}
        />
      )}

      {/* Telegram Community Popup on site open */}
      {showTelegram && <TelegramPopup onClose={() => setShowTelegram(false)} />}
    </div>
  );
}
