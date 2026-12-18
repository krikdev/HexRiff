import {useSyncExternalStore} from 'react';

type Listener = () => void;

let currentPlaybackTime = 0;
const listeners = new Set<Listener>();

/**
 * Isolated external store for high-frequency (~4Hz) audio playback time updates.
 * Allows PlayerBar & LyricsPanel to subscribe without re-rendering App, FolderTreeNav, TrackListView, or QueuePanel.
 */
export const playbackTimeStore = {
  getTime(): number {
    return currentPlaybackTime;
  },
  setTime(nextSeconds: number): void {
    const safe = Number.isFinite(nextSeconds) && nextSeconds >= 0 ? nextSeconds : 0;
    if (safe === currentPlaybackTime) return;
    currentPlaybackTime = safe;
    listeners.forEach((listener) => listener());
  },
  subscribe(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function usePlaybackTime(): number {
  return useSyncExternalStore(
    playbackTimeStore.subscribe,
    playbackTimeStore.getTime,
    playbackTimeStore.getTime
  );
}
