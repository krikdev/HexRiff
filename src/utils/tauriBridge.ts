import {LyricLine} from '../types/music';

/**
 * Runtime bridge between HexRiff Web/PWA frontend and the optional Tauri v2 macOS native shell.
 * In regular browsers / PWAs, every function safely no-ops with zero runtime overhead.
 */

interface TauriInternals {
  invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInternals(): TauriInternals | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    __TAURI_INTERNALS__?: TauriInternals;
    __TAURI__?: {core?: TauriInternals};
  };
  return w.__TAURI_INTERNALS__ ?? w.__TAURI__?.core ?? null;
}

export function isTauriRuntime(): boolean {
  return Boolean(getTauriInternals()?.invoke);
}

export async function invokeTauri<T = unknown>(
  command: string,
  args?: Record<string, unknown>
): Promise<T | null> {
  const internals = getTauriInternals();
  if (!internals?.invoke) return null;
  try {
    return await internals.invoke<T>(command, args);
  } catch {
    return null;
  }
}

export async function toggleNativeDesktopLyrics(): Promise<boolean | null> {
  return invokeTauri<boolean>('toggle_desktop_lyrics');
}

export async function closeNativeDesktopLyrics(): Promise<void> {
  await invokeTauri('close_desktop_lyrics');
}

export async function setNativeLyricsClickThrough(enabled: boolean): Promise<void> {
  await invokeTauri('set_lyrics_click_through', {enabled});
}

export interface NativeLyricsSyncPayload {
  trackTitle: string;
  artist: string;
  lines: LyricLine[];
  isSynced: boolean;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  lyricOffsetSec: number;
  showBilingual: boolean;
  updatedAt: number;
}

const LYRICS_SYNC_STORAGE_KEY = 'hexriff_native_lyrics_state';
const LYRICS_CLOSED_STORAGE_KEY = 'hexriff_native_lyrics_closed_at';
const LYRICS_LOCKED_STORAGE_KEY = 'hexriff_native_lyrics_locked';

/**
 * Publishes live lyric playback state for the separate frameless Tauri desktop-lyrics window.
 */
export function publishDesktopLyricsState(payload: NativeLyricsSyncPayload): void {
  try {
    window.localStorage.setItem(LYRICS_SYNC_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

export function readDesktopLyricsState(): NativeLyricsSyncPayload | null {
  try {
    const raw = window.localStorage.getItem(LYRICS_SYNC_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as NativeLyricsSyncPayload;
  } catch {
    return null;
  }
}

export function subscribeDesktopLyricsState(
  onChange: (payload: NativeLyricsSyncPayload) => void
): () => void {
  const handler = (e: StorageEvent) => {
    if (e.key !== LYRICS_SYNC_STORAGE_KEY || !e.newValue) return;
    try {
      onChange(JSON.parse(e.newValue) as NativeLyricsSyncPayload);
    } catch {
      // ignore malformed payload
    }
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
}

export function notifyNativeLyricsClosed(): void {
  try {
    window.localStorage.setItem(LYRICS_CLOSED_STORAGE_KEY, String(Date.now()));
  } catch {
    // ignore
  }
}

export function subscribeNativeLyricsClosed(onClosed: () => void): () => void {
  const handler = (e: StorageEvent) => {
    if (e.key === LYRICS_CLOSED_STORAGE_KEY) {
      onClosed();
    }
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
}

export function publishNativeLyricsLocked(locked: boolean): void {
  try {
    window.localStorage.setItem(LYRICS_LOCKED_STORAGE_KEY, locked ? '1' : '0');
  } catch {
    // ignore
  }
}

export function subscribeNativeLyricsLocked(onChange: (locked: boolean) => void): () => void {
  const handler = (e: StorageEvent) => {
    if (e.key === LYRICS_LOCKED_STORAGE_KEY && e.newValue !== null) {
      onChange(e.newValue === '1');
    }
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
}
