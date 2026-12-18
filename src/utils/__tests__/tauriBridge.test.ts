import {beforeEach, describe, expect, it} from 'vitest';
import {
  NativeLyricsSyncPayload,
  publishDesktopLyricsClock,
  publishDesktopLyricsState,
  readDesktopLyricsState,
} from '../tauriBridge';

function makePayload(overrides: Partial<NativeLyricsSyncPayload> = {}): NativeLyricsSyncPayload {
  return {
    trackId: 'album/song-a.flac',
    trackTitle: 'Song A',
    artist: 'Artist A',
    lines: [{time: 0, texts: ['Line 1']}],
    isSynced: true,
    currentTime: 0,
    duration: 180,
    isPlaying: true,
    lyricOffsetSec: 0,
    showBilingual: true,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('tauriBridge desktop lyrics sync', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('merges newer clock updates for the same trackId', () => {
    publishDesktopLyricsState(makePayload({trackId: 't1', currentTime: 5, updatedAt: 1000}));
    publishDesktopLyricsClock({
      trackId: 't1',
      currentTime: 18.5,
      duration: 180,
      isPlaying: true,
      updatedAt: 1500,
    });

    const state = readDesktopLyricsState();
    expect(state?.trackId).toBe('t1');
    expect(state?.currentTime).toBe(18.5);
    expect(state?.updatedAt).toBe(1500);
  });

  it('rejects clock updates belonging to a different trackId even with a newer timestamp', () => {
    publishDesktopLyricsState(makePayload({trackId: 't2', currentTime: 0, updatedAt: 2000}));
    publishDesktopLyricsClock({
      trackId: 't1',
      currentTime: 120,
      duration: 200,
      isPlaying: true,
      updatedAt: 2500,
    });

    const state = readDesktopLyricsState();
    expect(state?.trackId).toBe('t2');
    expect(state?.currentTime).toBe(0);
    expect(state?.updatedAt).toBe(2000);
  });

  it('resets clock channel when switching tracks so previous progress never leaks', () => {
    publishDesktopLyricsState(makePayload({trackId: 't1', currentTime: 10, updatedAt: 1000}));
    publishDesktopLyricsClock({
      trackId: 't1',
      currentTime: 95,
      duration: 180,
      isPlaying: true,
      updatedAt: 1900,
    });

    // Switch to t2 at t=2000
    publishDesktopLyricsState(makePayload({trackId: 't2', currentTime: 0, updatedAt: 2000}));
    const state = readDesktopLyricsState();
    expect(state?.trackId).toBe('t2');
    expect(state?.currentTime).toBe(0);
    expect(state?.updatedAt).toBe(2000);
  });

  it('ignores stale clock timestamps older than the published state', () => {
    publishDesktopLyricsState(makePayload({trackId: 't1', currentTime: 40, updatedAt: 3000}));
    publishDesktopLyricsClock({
      trackId: 't1',
      currentTime: 12,
      duration: 180,
      isPlaying: false,
      updatedAt: 2500,
    });

    const state = readDesktopLyricsState();
    expect(state?.currentTime).toBe(40);
    expect(state?.isPlaying).toBe(true);
  });
});
