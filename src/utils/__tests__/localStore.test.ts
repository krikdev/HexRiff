import {beforeEach, describe, expect, it} from 'vitest';
import {DEFAULT_CUSTOM_EQ} from '../audioEffects';
import {COLOR_THEME_STORAGE_KEY} from '../colorThemes';
import {loadPreferences, sanitizePreferences} from '../localStore';

describe('localStore preferences sanitization', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('returns safe defaults when saved preferences are null or empty', () => {
    const prefs = sanitizePreferences(null);
    expect(prefs).toEqual({
      theme: 'dark',
      colorTheme: 'orange',
      playMode: 'repeat-all',
      volume: 0.85,
      lastTrackId: null,
      lastTrackPosition: 0,
      soundEffect: 'flat',
      customEq: DEFAULT_CUSTOM_EQ,
      showSpectrum: true,
      showBilingualLyrics: true,
    });
  });

  it('clamps out-of-range numeric values and rejects NaN / corrupted fields', () => {
    window.localStorage.setItem(COLOR_THEME_STORAGE_KEY, 'cyan');
    const prefs = sanitizePreferences({
      theme: 'light',
      colorTheme: 'bogus' as never,
      playMode: 'shuffle',
      volume: Number.NaN,
      lastTrackId: 'Rock/01.flac',
      lastTrackPosition: -12,
      soundEffect: 'invalid' as never,
      customEq: {
        gains: [20, -25, 3, 0, 5, 12],
        reverbWet: 2.5,
      },
      showSpectrum: false,
      showBilingualLyrics: false,
    });

    expect(prefs.theme).toBe('light');
    expect(prefs.colorTheme).toBe('cyan'); // falls back to stored color theme
    expect(prefs.playMode).toBe('shuffle');
    expect(prefs.volume).toBe(0.85); // NaN guarded
    expect(prefs.lastTrackId).toBe('Rock/01.flac');
    expect(prefs.lastTrackPosition).toBe(0);
    expect(prefs.soundEffect).toBe('flat');
    expect(prefs.customEq.gains).toEqual([12, -12, 3, 0, 5, 12]);
    expect(prefs.customEq.reverbWet).toBe(0.55);
    expect(prefs.showSpectrum).toBe(false);
    expect(prefs.showBilingualLyrics).toBe(false);
  });

  it('falls back to DEFAULT_CUSTOM_EQ when gains array has NaN or wrong length', () => {
    const prefs = sanitizePreferences({
      volume: 1.8,
      customEq: {
        gains: [1, Number.NaN, 0, 0, 0, 0],
        reverbWet: Number.NaN,
      },
    });
    expect(prefs.volume).toBe(1);
    expect(prefs.customEq).toEqual(DEFAULT_CUSTOM_EQ);
  });

  it('gracefully loads defaults even when IndexedDB is unavailable', async () => {
    const prefs = await loadPreferences();
    expect(prefs.theme).toBe('dark');
    expect(prefs.volume).toBe(0.85);
  });
});
