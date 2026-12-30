import { useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  ListVideo,
  Loader2,
  Maximize,
  Minimize,
  MoreVertical,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { FolderItem, VideoStream } from '../types';
import {
  buildNoteUrl,
  fetchVideoStream,
  prefetchVideoStream,
} from '../lib/api';
import { getVideoProgress, saveVideoProgress } from '../lib/storage';

interface VideoPlayerModalProps {
  item: FolderItem;
  batchTitle: string;
  playlistVideos?: FolderItem[];
  chapterNotes?: FolderItem[];
  completedIds: string[];
  onClose: () => void;
  onSelectVideo: (item: FolderItem) => void;
  onToggleComplete: (videoId: string) => void;
  onOpenPdf?: (item: FolderItem, batchTitle: string) => void;
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

function formatTime(secs: number): string {
  if (!Number.isFinite(secs) || secs < 0) return '0:00';
  const total = Math.floor(secs);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function VideoPlayerModal({
  item,
  batchTitle,
  playlistVideos = [],
  chapterNotes = [],
  completedIds,
  onClose,
  onSelectVideo,
  onToggleComplete,
  onOpenPdf,
}: VideoPlayerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const lastSavedRef = useRef(0);
  const hideTimerRef = useRef<number | null>(null);
  const seekBarRef = useRef<HTMLDivElement | null>(null);

  const [stream, setStream] = useState<VideoStream | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedQualityIndex, setSelectedQualityIndex] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [retryToken, setRetryToken] = useState(0);

  // Playback UI state
  const [isPlaying, setIsPlaying] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [skipFlash, setSkipFlash] = useState<'back' | 'forward' | null>(null);

  // Menus & Drawers
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'quality' | 'speed'>('quality');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'playlist' | 'notes'>(
    playlistVideos.length > 1 ? 'playlist' : 'notes'
  );

  const isCompleted = completedIds.includes(item.id);

  // Merge lecture-attached PDFs + chapter notes
  const mergedNotes = useMemo(() => {
    const list: FolderItem[] = [];
    const seen = new Set<string>();
    const addIfValid = (note: FolderItem) => {
      const key = `${note.id}-${note.noteToken}`;
      if (!seen.has(key) && note.noteToken) {
        seen.add(key);
        list.push(note);
      }
    };
    if (item.noteToken) {
      addIfValid({ ...item, title: `${item.title} (Lecture Note)` });
    }
    if (stream?.noteToken) {
      addIfValid({
        ...item,
        id: `${item.id}-stream-pdf`,
        title: `${stream.title || item.title} (Attached PDF)`,
        materialType: 'PDF',
        noteToken: stream.noteToken,
      });
    }
    for (const n of chapterNotes) {
      addIfValid(n);
    }
    return list;
  }, [item, stream, chapterNotes]);

  const currentIdx = playlistVideos.findIndex((v) => v.id === item.id);
  const prevVideo = currentIdx > 0 ? playlistVideos[currentIdx - 1] : null;
  const nextVideo =
    currentIdx >= 0 && currentIdx < playlistVideos.length - 1
      ? playlistVideos[currentIdx + 1]
      : null;

  const scheduleHideControls = () => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
    if (!settingsOpen && !moreMenuOpen && !drawerOpen) {
      hideTimerRef.current = window.setTimeout(() => {
        if (videoRef.current && !videoRef.current.paused) {
          setControlsVisible(false);
        }
      }, 3500);
    }
  };

  useEffect(() => {
    if (!isPlaying || settingsOpen || moreMenuOpen || drawerOpen) {
      setControlsVisible(true);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    } else {
      scheduleHideControls();
    }
  }, [isPlaying, settingsOpen, moreMenuOpen, drawerOpen]);

  // Fetch stream metadata
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setStream(null);
    setCurrentTime(0);
    setDuration(0);
    setBufferedEnd(0);
    setIsPlaying(false);

    fetchVideoStream(item.courseId, item.id)
      .then((res) => {
        if (!active) return;
        setStream(res);
        setSelectedQualityIndex(
          typeof res.defaultQualityIndex === 'number' &&
            res.defaultQualityIndex >= 0 &&
            res.defaultQualityIndex < res.qualities.length
            ? res.defaultQualityIndex
            : 0
        );
      })
      .catch((err: Error) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [item.courseId, item.id, retryToken]);

  // Prefetch next lecture
  useEffect(() => {
    if (nextVideo) {
      prefetchVideoStream(nextVideo.courseId, nextVideo.id);
    }
  }, [nextVideo]);

  // Attach HLS stream
  useEffect(() => {
    const videoEl = videoRef.current;
    const activeQuality = stream?.qualities[selectedQualityIndex];
    if (!videoEl || !activeQuality) return;

    const resumeAt = stream?.isLive ? 0 : getVideoProgress(item.courseId, item.id);
    const previousTime = videoEl.currentTime > 5 ? videoEl.currentTime : resumeAt;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    setBuffering(true);
    setError(null);

    const restoreAndPlay = () => {
      videoEl.playbackRate = playbackSpeed;
      videoEl.volume = volume;
      videoEl.muted = isMuted;
      if (previousTime > 5 && !stream?.isLive) {
        try {
          if (!videoEl.duration || previousTime < videoEl.duration - 10) {
            videoEl.currentTime = previousTime;
          }
        } catch {
          // ignore
        }
      }
      videoEl.play().catch(() => {
        // User taps play
      });
    };

    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: Boolean(stream?.isLive),
        startFragPrefetch: true,
        maxBufferLength: 30,
        maxMaxBufferLength: 90,
        backBufferLength: 30,
        manifestLoadingTimeOut: 10000,
        manifestLoadingMaxRetry: 2,
        fragLoadingTimeOut: 15000,
        fragLoadingMaxRetry: 4,
        fragLoadingRetryDelay: 300,
      });
      hls.loadSource(activeQuality.streamUrl);
      hls.attachMedia(videoEl);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setBuffering(false);
        restoreAndPlay();
      });
      hls.on(Hls.Events.FRAG_BUFFERED, () => setBuffering(false));
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hls.startLoad();
          } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
          } else {
            setError('Playback interrupted. Try switching quality or retrying.');
          }
        }
      });
      hlsRef.current = hls;
    } else if (videoEl.canPlayType('application/vnd.apple.mpegurl')) {
      videoEl.src = activeQuality.streamUrl;
      videoEl.addEventListener(
        'loadedmetadata',
        () => {
          setBuffering(false);
          restoreAndPlay();
        },
        { once: true }
      );
    } else {
      setError('Your browser does not support HLS video streaming.');
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [stream, selectedQualityIndex, item.courseId, item.id]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
    scheduleHideControls();
  };

  const skipBy = (delta: number) => {
    const el = videoRef.current;
    if (!el) return;
    const max = Number.isFinite(el.duration) ? el.duration : Infinity;
    el.currentTime = Math.max(0, Math.min(max, el.currentTime + delta));
    setCurrentTime(el.currentTime);
    setSkipFlash(delta < 0 ? 'back' : 'forward');
    window.setTimeout(() => setSkipFlash(null), 500);
    scheduleHideControls();
  };

  const toggleMute = () => {
    const el = videoRef.current;
    if (!el) return;
    const nextMuted = !el.muted;
    el.muted = nextMuted;
    setIsMuted(nextMuted);
    scheduleHideControls();
  };

  const handleVolumeChange = (nextVal: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = nextVal;
    el.muted = nextVal === 0;
    setVolume(nextVal);
    setIsMuted(nextVal === 0);
  };

  const toggleFullscreen = () => {
    const target = rootRef.current || videoRef.current;
    if (!target) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      target.requestFullscreen?.().catch(() => {});
    }
  };

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(playbackSpeed);
    const next = SPEEDS[(idx + 1) % SPEEDS.length];
    setPlaybackSpeed(next);
    scheduleHideControls();
  };

  const handleSeek = (clientX: number) => {
    const bar = seekBarRef.current;
    const el = videoRef.current;
    if (!bar || !el || !duration) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    el.currentTime = ratio * duration;
    setCurrentTime(el.currentTime);
    scheduleHideControls();
  };

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    setCurrentTime(el.currentTime);
    if (Number.isFinite(el.duration) && el.duration > 0) {
      setDuration(el.duration);
    }
    if (el.buffered.length > 0) {
      setBufferedEnd(el.buffered.end(el.buffered.length - 1));
    }
    if (!stream?.isLive) {
      const now = Date.now();
      if (now - lastSavedRef.current > 4000) {
        lastSavedRef.current = now;
        saveVideoProgress(item.courseId, item.id, el.currentTime);
      }
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        if (settingsOpen) setSettingsOpen(false);
        else if (moreMenuOpen) setMoreMenuOpen(false);
        else if (drawerOpen) setDrawerOpen(false);
        else onClose();
      } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
        e.preventDefault();
        skipBy(10);
      } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
        e.preventDefault();
        skipBy(-10);
      } else if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'm') {
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, settingsOpen, moreMenuOpen, drawerOpen]);

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;
  const streamTag = stream?.isLive ? 'LIVE STREAM' : 'HLS STREAM';
  const showDrawerButton = playlistVideos.length > 1 || mergedNotes.length > 0;

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-50 flex flex-col bg-black text-white select-none"
      role="dialog"
      aria-modal="true"
      onMouseMove={scheduleHideControls}
    >
      {/* Top Overlay Bar (matching attached screenshot) */}
      <div
        className={`absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-gradient-to-b from-black/90 via-black/50 to-transparent px-4 py-4 transition-opacity duration-200 ${
          controlsVisible || loading || error ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close player"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7C72F5]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h2 className="truncate font-display text-[15px] font-semibold tracking-tight text-white sm:text-base">
            {stream?.title || item.title}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden xs:inline-flex rounded-full border border-white/25 bg-white/10 px-3 py-1 text-[11px] font-semibold tracking-wider text-white/90 sm:inline-flex">
            {streamTag}
          </span>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setMoreMenuOpen((prev) => !prev);
              }}
              aria-label="More options"
              className="flex h-10 w-10 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 focus:outline-none"
            >
              <MoreVertical className="h-5 w-5" />
            </button>

            {moreMenuOpen && (
              <div className="absolute right-0 top-12 w-56 overflow-hidden rounded-2xl border border-white/15 bg-[#12161E]/95 p-1.5 shadow-2xl backdrop-blur-md">
                {showDrawerButton && (
                  <>
                    {playlistVideos.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setDrawerTab('playlist');
                          setDrawerOpen(true);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-white hover:bg-white/10"
                      >
                        <ListVideo className="h-4 w-4 text-[#8B82FF]" />
                        <span>Playlist ({playlistVideos.length})</span>
                      </button>
                    )}
                    {mergedNotes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setDrawerTab('notes');
                          setDrawerOpen(true);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-white hover:bg-white/10"
                      >
                        <FileText className="h-4 w-4 text-emerald-400" />
                        <span>Notes ({mergedNotes.length})</span>
                      </button>
                    )}
                  </>
                )}
                {prevVideo && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onSelectVideo(prevVideo);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-white hover:bg-white/10"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    <span>Previous Lecture</span>
                  </button>
                )}
                {nextVideo && (
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onSelectVideo(nextVideo);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-white hover:bg-white/10"
                  >
                    <ChevronRight className="h-4 w-4" />
                    <span>Next Lecture</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    onToggleComplete(item.id);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-white hover:bg-white/10"
                >
                  <CheckCircle2
                    className={`h-4 w-4 ${isCompleted ? 'text-emerald-400' : 'text-white/60'}`}
                  />
                  <span>{isCompleted ? 'Completed' : 'Mark Completed'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Black Stage */}
      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden bg-black"
        onClick={(e) => {
          if (settingsOpen) {
            setSettingsOpen(false);
            return;
          }
          if (moreMenuOpen) {
            setMoreMenuOpen(false);
            return;
          }
          // Single click toggles controls / double click seeks or toggles fullscreen
          if (e.detail === 1) {
            if (!controlsVisible) {
              scheduleHideControls();
            } else {
              togglePlay();
            }
          }
        }}
      >
        {loading ? (
          <div className="flex flex-col items-center gap-3 text-white/80">
            <Loader2 className="h-10 w-10 animate-spin text-[#8B82FF]" />
            <p className="text-sm font-medium">Loading stream...</p>
          </div>
        ) : error ? (
          <div
            className="flex flex-col items-center px-6 text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <AlertCircle className="mb-3 h-11 w-11 text-amber-400" />
            <h3 className="font-display text-lg font-bold text-white">Lecture Unavailable</h3>
            <p className="mt-1 max-w-md text-sm text-white/60">{error}</p>
            <button
              type="button"
              onClick={() => setRetryToken((t) => t + 1)}
              className="mt-5 rounded-full bg-[#7C72F5] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#6A60E5]"
            >
              Retry Stream
            </button>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              playsInline
              preload="auto"
              onTimeUpdate={handleTimeUpdate}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onWaiting={() => setBuffering(true)}
              onPlaying={() => setBuffering(false)}
              onCanPlay={() => setBuffering(false)}
              onLoadedMetadata={() => {
                if (videoRef.current && Number.isFinite(videoRef.current.duration)) {
                  setDuration(videoRef.current.duration);
                }
              }}
              onEnded={() => {
                setIsPlaying(false);
                if (!isCompleted) onToggleComplete(item.id);
              }}
              className="max-h-full w-full object-contain"
              poster={item.thumbnail || undefined}
            />

            {/* Buffering spinner */}
            {buffering && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <Loader2 className="h-12 w-12 animate-spin text-white/90" />
              </div>
            )}

            {/* Center circular Play/Pause button (matching attached screenshot) */}
            {!buffering && (!isPlaying || controlsVisible) && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  togglePlay();
                }}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="absolute flex h-[72px] w-[72px] items-center justify-center rounded-full border border-white/15 bg-black/60 text-white shadow-xl backdrop-blur-sm transition-transform duration-150 hover:scale-105 hover:bg-black/75 active:scale-95"
              >
                {isPlaying ? (
                  <Pause className="h-8 w-8 fill-white" />
                ) : (
                  <Play className="ml-1 h-8 w-8 fill-white" />
                )}
              </button>
            )}

            {/* Skip feedback flash */}
            {skipFlash && (
              <div
                className={`pointer-events-none absolute top-1/2 -translate-y-1/2 rounded-full bg-black/70 px-4 py-2 text-xs font-bold tracking-wider text-white ${
                  skipFlash === 'back' ? 'left-8' : 'right-8'
                }`}
              >
                {skipFlash === 'back' ? '-10s' : '+10s'}
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Custom Controls Dock (exact match to attached screenshot) */}
      {!loading && !error && (
        <div
          className={`absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black via-black/80 to-transparent px-4 pb-5 pt-10 transition-opacity duration-200 sm:px-6 ${
            controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Row 1: Current time + Speed pill | Duration */}
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-sm font-medium text-white tabular-nums">
                {formatTime(currentTime)}
              </span>
              <button
                type="button"
                onClick={cycleSpeed}
                title="Change playback speed"
                className="rounded-full border border-white/25 bg-white/10 px-3 py-0.5 text-xs font-semibold text-white transition-colors hover:bg-white/20 tabular-nums"
              >
                {playbackSpeed}x
              </button>
            </div>
            <span className="font-mono text-sm font-medium text-white/90 tabular-nums">
              {stream?.isLive ? 'LIVE' : formatTime(duration)}
            </span>
          </div>

          {/* Row 2: Smooth purple/indigo seek progress bar */}
          <div
            ref={seekBarRef}
            role="slider"
            aria-label="Seek video"
            aria-valuemin={0}
            aria-valuemax={Math.floor(duration)}
            aria-valuenow={Math.floor(currentTime)}
            onClick={(e) => handleSeek(e.clientX)}
            onTouchStart={(e) => handleSeek(e.touches[0].clientX)}
            onTouchMove={(e) => handleSeek(e.touches[0].clientX)}
            className="group relative flex h-5 cursor-pointer items-center"
          >
            <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/25">
              {/* Buffered track */}
              <div
                className="absolute inset-y-0 left-0 bg-white/35"
                style={{ width: `${bufferedPct}%` }}
              />
              {/* Played track */}
              <div
                className="absolute inset-y-0 left-0 bg-[#7C72F5]"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            {/* Thumb dot */}
            <div
              className="absolute h-4 w-4 -translate-x-1/2 rounded-full bg-[#8B82FF] shadow-[0_0_0_4px_rgba(124,114,245,0.28)] transition-transform group-hover:scale-110"
              style={{ left: `${progressPct}%` }}
            />
          </div>

          {/* Row 3: Icon control bar */}
          <div className="mt-2 flex items-center justify-between">
            <div className="flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10"
              >
                {isPlaying ? (
                  <Pause className="h-6 w-6 fill-white" />
                ) : (
                  <Play className="h-6 w-6 fill-white" />
                )}
              </button>

              <button
                type="button"
                onClick={() => skipBy(-10)}
                aria-label="Rewind 10 seconds"
                className="relative flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10"
              >
                <RotateCcw className="h-6 w-6" />
                <span className="pointer-events-none absolute text-[9px] font-bold tabular-nums translate-y-[1px]">
                  10
                </span>
              </button>

              <button
                type="button"
                onClick={() => skipBy(10)}
                aria-label="Forward 10 seconds"
                className="relative flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10"
              >
                <RotateCw className="h-6 w-6" />
                <span className="pointer-events-none absolute text-[9px] font-bold tabular-nums translate-y-[1px]">
                  10
                </span>
              </button>

              <div className="group flex items-center">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted ? 'Unmute' : 'Mute'}
                  className="flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="h-6 w-6" />
                  ) : (
                    <Volume2 className="h-6 w-6" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  aria-label="Volume"
                  className="hidden h-1 w-20 cursor-pointer accent-[#7C72F5] sm:block"
                />
              </div>
            </div>

            <div className="relative flex items-center gap-1 sm:gap-2">
              {mergedNotes.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setDrawerTab('notes');
                    setDrawerOpen(true);
                  }}
                  aria-label="Open notes"
                  title="Study Notes"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10"
                >
                  <FileText className="h-5 w-5" />
                </button>
              )}

              {playlistVideos.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setDrawerTab('playlist');
                    setDrawerOpen(true);
                  }}
                  aria-label="Open playlist"
                  title="Playlist"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10"
                >
                  <ListVideo className="h-5 w-5" />
                </button>
              )}

              {/* Settings gear: Quality & Speed popup */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false);
                    setSettingsOpen((prev) => !prev);
                  }}
                  aria-label="Player settings"
                  className="flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10"
                >
                  <Settings
                    className={`h-5 w-5 transition-transform ${settingsOpen ? 'rotate-45' : ''}`}
                  />
                </button>

                {settingsOpen && (
                  <div className="absolute bottom-14 right-0 w-56 overflow-hidden rounded-2xl border border-white/15 bg-[#12161E]/95 p-2 shadow-2xl backdrop-blur-md">
                    <div className="mb-2 flex rounded-xl bg-white/5 p-1">
                      <button
                        type="button"
                        onClick={() => setSettingsTab('quality')}
                        className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                          settingsTab === 'quality'
                            ? 'bg-[#7C72F5] text-white'
                            : 'text-white/60 hover:text-white'
                        }`}
                      >
                        Quality
                      </button>
                      <button
                        type="button"
                        onClick={() => setSettingsTab('speed')}
                        className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                          settingsTab === 'speed'
                            ? 'bg-[#7C72F5] text-white'
                            : 'text-white/60 hover:text-white'
                        }`}
                      >
                        Speed
                      </button>
                    </div>

                    <div className="max-h-52 space-y-0.5 overflow-y-auto">
                      {settingsTab === 'quality'
                        ? (stream?.qualities || []).map((q, idx) => (
                            <button
                              key={`${q.quality}-${idx}`}
                              type="button"
                              onClick={() => {
                                setSelectedQualityIndex(idx);
                                setSettingsOpen(false);
                              }}
                              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                                idx === selectedQualityIndex
                                  ? 'bg-white/10 text-[#A59DFF]'
                                  : 'text-white/80 hover:bg-white/5'
                              }`}
                            >
                              <span>{q.quality}</span>
                              {idx === selectedQualityIndex && <Check className="h-3.5 w-3.5" />}
                            </button>
                          ))
                        : SPEEDS.map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => {
                                setPlaybackSpeed(s);
                                setSettingsOpen(false);
                              }}
                              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-semibold tabular-nums transition-colors ${
                                s === playbackSpeed
                                  ? 'bg-white/10 text-[#A59DFF]'
                                  : 'text-white/80 hover:bg-white/5'
                              }`}
                            >
                              <span>{s === 1 ? 'Normal (1x)' : `${s}x`}</span>
                              {s === playbackSpeed && <Check className="h-3.5 w-3.5" />}
                            </button>
                          ))}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                className="flex h-11 w-11 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10"
              >
                {isFullscreen ? (
                  <Minimize className="h-5 w-5" />
                ) : (
                  <Maximize className="h-5 w-5" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-over Playlist & Notes Drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-30 flex justify-end bg-black/60 backdrop-blur-[2px]"
          onClick={() => setDrawerOpen(false)}
        >
          <aside
            className="flex h-full w-full max-w-sm flex-col border-l border-white/10 bg-[#0F141A]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
              <div className="flex items-center gap-2">
                {playlistVideos.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setDrawerTab('playlist')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      drawerTab === 'playlist'
                        ? 'bg-[#7C72F5] text-white'
                        : 'text-white/60 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    Playlist ({playlistVideos.length})
                  </button>
                )}
                {mergedNotes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDrawerTab('notes')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      drawerTab === 'notes' || playlistVideos.length <= 1
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-white/60 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    Notes ({mergedNotes.length})
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close panel"
                className="flex h-9 w-9 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {drawerTab === 'playlist' && playlistVideos.length > 1 ? (
                playlistVideos.map((vid, idx) => {
                  const active = vid.id === item.id;
                  const done = completedIds.includes(vid.id);
                  return (
                    <button
                      key={vid.id}
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        onSelectVideo(vid);
                      }}
                      onMouseEnter={() => prefetchVideoStream(vid.courseId, vid.id)}
                      className={`flex w-full items-start gap-3 rounded-xl p-3 text-left transition-colors ${
                        active ? 'bg-[#7C72F5]/20 text-white' : 'hover:bg-white/5 text-white/80'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tabular-nums ${
                          active
                            ? 'bg-[#7C72F5] text-white'
                            : done
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-white/10 text-white/60'
                        }`}
                      >
                        {active ? (
                          <Play className="h-3 w-3 fill-current" />
                        ) : done ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-xs font-semibold leading-snug">
                          {vid.title}
                        </p>
                        {(vid.duration || vid.noteToken) && (
                          <p className="mt-1 text-[11px] text-white/50 tabular-nums">
                            {vid.duration || 'Lecture'}
                            {vid.noteToken ? ' · Notes' : ''}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })
              ) : (
                mergedNotes.map((note) => (
                  <div
                    key={`${note.id}-${note.title}`}
                    className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenPdf?.(note, batchTitle)}
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="line-clamp-2 text-xs font-semibold leading-snug text-white">
                          {note.title}
                        </p>
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-emerald-400">
                          <span>Open PDF</span>
                          <ExternalLink className="h-3 w-3" />
                        </p>
                      </div>
                    </button>
                    <a
                      href={buildNoteUrl(note.noteToken, note.title, true)}
                      download
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white"
                      title="Download PDF"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
