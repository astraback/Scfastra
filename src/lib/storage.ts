import { HistoryItem } from '../types';

const KEYS = {
  theme: 'study-astra-theme',
  favorites: 'study-astra-favorites',
  enrolled: 'study-astra-enrolled',
  history: 'study-astra-history',
  completed: 'study-astra-completed',
  progress: 'study-astra-video-progress',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

export function getSavedTheme(): 'light' | 'dark' {
  try {
    const val = localStorage.getItem(KEYS.theme);
    return val === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(KEYS.theme, theme);
  } catch {
    // ignore
  }
}

export function getFavorites(): string[] {
  return readJson<string[]>(KEYS.favorites, []);
}

export function saveFavorites(ids: string[]): void {
  writeJson(KEYS.favorites, ids);
}

export function getEnrolled(): string[] {
  return readJson<string[]>(KEYS.enrolled, []);
}

export function saveEnrolled(ids: string[]): void {
  writeJson(KEYS.enrolled, ids);
}

export function getHistory(): HistoryItem[] {
  return readJson<HistoryItem[]>(KEYS.history, []);
}

export function saveHistory(items: HistoryItem[]): void {
  writeJson(KEYS.history, items.slice(0, 60));
}

export function getCompletedIds(): string[] {
  return readJson<string[]>(KEYS.completed, []);
}

export function saveCompletedIds(ids: string[]): void {
  writeJson(KEYS.completed, ids);
}

export function getVideoProgress(courseId: string, videoId: string): number {
  const map = readJson<Record<string, number>>(KEYS.progress, {});
  const val = map[`${courseId}:${videoId}`];
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

export function saveVideoProgress(courseId: string, videoId: string, seconds: number): void {
  if (!Number.isFinite(seconds) || seconds < 5) return;
  const map = readJson<Record<string, number>>(KEYS.progress, {});
  map[`${courseId}:${videoId}`] = Math.floor(seconds);
  const keys = Object.keys(map);
  if (keys.length > 150) {
    delete map[keys[0]];
  }
  writeJson(KEYS.progress, map);
}
