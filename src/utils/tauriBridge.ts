import {LyricLine} from '../types/music';

/**
 * Runtime bridge between HexRiff Web/PWA frontend and the optional Tauri v2 macOS & iOS native shells.
 * In regular browsers / PWAs, every function safely no-ops with zero runtime overhead.
 */

interface TauriInternals {
  invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  convertFileSrc?: (filePath: string, protocol?: string) => string;
}

export interface NativeAudioEntry {
  relativePath: string;
  absolutePath: string;
  fileName: string;
  size: number;
  lastModified: number;
  isLyric: boolean;
}

export interface NativeFolderScanResult {
  rootName: string;
  rootPath: string;
  entries: NativeAudioEntry[];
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

/**
 * Detects iPhone / iPad / iPod (including iPadOS reporting MacIntel with touch points).
 */
export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

/** True ONLY when running inside the native Tauri v2 iOS app on iPhone or iPad. */
export function isTauriIOS(): boolean {
  return isTauriRuntime() && isIOSDevice();
}

/** True ONLY when running inside the native Tauri v2 desktop app (macOS / Windows / Linux). */
export function isTauriDesktop(): boolean {
  return isTauriRuntime() && !isIOSDevice();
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

/**
 * Converts a local filesystem path into a streamable Tauri asset:// URL for <audio> playback.
 */
export function convertNativeFileSrc(filePath: string): string {
  const internals = getTauriInternals();
  if (internals?.convertFileSrc) {
    return internals.convertFileSrc(filePath, 'asset');
  }
  return `asset://localhost/${encodeURIComponent(filePath)}`;
}

export async function scanIosDocumentsLibrary(): Promise<NativeFolderScanResult | null> {
  return invokeTauri<NativeFolderScanResult>('scan_ios_documents_library');
}

export async function readLocalLyricBytes(absolutePath: string): Promise<Uint8Array | null> {
  const bytes = await invokeTauri<number[]>('read_local_lyric_bytes', {
    absolutePath,
  });
  if (!bytes || !Array.isArray(bytes)) return null;
  return new Uint8Array(bytes);
}

export async function toggleNativeDesktopLyrics(): Promise<boolean | null> {
  if (!isTauriDesktop()) return null;
  return invokeTauri<boolean>('toggle_desktop_lyrics');
}

export async function closeNativeDesktopLyrics(): Promise<void> {
  if (!isTauriDesktop()) return;
  await invokeTauri('close_desktop_lyrics');
}

export async function setNativeLyricsClickThrough(enabled: boolean): Promise<void> {
  if (!isTauriDesktop()) return;
  await invokeTauri('set_lyrics_click_through', {enabled});
}

export interface NativeLyricsSyncPayload {
  trackId: string;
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

export interface NativeLyricsClockPayload {
  trackId: string;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  updatedAt: number;
}

const LYRICS_SYNC_STORAGE_KEY = 'hexriff_native_lyrics_state';
const LYRICS_CLOCK_STORAGE_KEY = 'hexriff_native_lyrics_clock';
const LYRICS_CLOSED_STORAGE_KEY = 'hexriff_native_lyrics_closed_at';
const LYRICS_LOCKED_STORAGE_KEY = 'hexriff_native_lyrics_locked';

/**
 * Publishes track metadata & full lyric lines for the separate frameless Tauri desktop-lyrics window.
 * Also resets the lightweight clock channel to match the same trackId & timestamp so stale clock
 * snapshots from the previous track can never overwrite a freshly switched track.
 */
export function publishDesktopLyricsState(payload: NativeLyricsSyncPayload): void {
  try {
    window.localStorage.setItem(LYRICS_SYNC_STORAGE_KEY, JSON.stringify(payload));
    const syncedClock: NativeLyricsClockPayload = {
      trackId: payload.trackId,
      currentTime: payload.currentTime,
      duration: payload.duration,
      isPlaying: payload.isPlaying,
      updatedAt: payload.updatedAt,
    };
    window.localStorage.setItem(LYRICS_CLOCK_STORAGE_KEY, JSON.stringify(syncedClock));
  } catch {
    // ignore quota errors
  }
}

/**
 * Publishes lightweight (~90B) playback clock updates without re-serializing lyric lines.
 */
export function publishDesktopLyricsClock(clock: NativeLyricsClockPayload): void {
  try {
    window.localStorage.setItem(LYRICS_CLOCK_STORAGE_KEY, JSON.stringify(clock));
  } catch {
    // ignore quota errors
  }
}

export function readDesktopLyricsState(): NativeLyricsSyncPayload | null {
  try {
    const raw = window.localStorage.getItem(LYRICS_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const base = JSON.parse(raw) as NativeLyricsSyncPayload;
    const rawClock = window.localStorage.getItem(LYRICS_CLOCK_STORAGE_KEY);
    if (rawClock) {
      const clock = JSON.parse(rawClock) as NativeLyricsClockPayload;
      const sameTrack =
        typeof clock.trackId === 'string' && typeof base.trackId === 'string'
          ? clock.trackId === base.trackId
          : true;
      if (
        clock &&
        sameTrack &&
        typeof clock.updatedAt === 'number' &&
        clock.updatedAt > base.updatedAt
      ) {
        return {
          ...base,
          currentTime: clock.currentTime,
          duration: clock.duration,
          isPlaying: clock.isPlaying,
          updatedAt: clock.updatedAt,
        };
      }
    }
    return base;
  } catch {
    return null;
  }
}

export function subscribeDesktopLyricsState(
  onChange: (payload: NativeLyricsSyncPayload) => void,
  onClock?: (clock: NativeLyricsClockPayload) => void
): () => void {
  const handler = (e: StorageEvent) => {
    if (!e.newValue) return;
    if (e.key === LYRICS_SYNC_STORAGE_KEY) {
      try {
        onChange(JSON.parse(e.newValue) as NativeLyricsSyncPayload);
      } catch {
        // ignore malformed payload
      }
    } else if (e.key === LYRICS_CLOCK_STORAGE_KEY && onClock) {
      try {
        onClock(JSON.parse(e.newValue) as NativeLyricsClockPayload);
      } catch {
        // ignore malformed clock payload
      }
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
