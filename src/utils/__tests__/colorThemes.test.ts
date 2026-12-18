import {beforeEach, describe, expect, it} from 'vitest';
import {
  applyColorThemeToDocument,
  COLOR_THEME_GROUPS,
  COLOR_THEME_STORAGE_KEY,
  COLOR_THEMES,
  getColorThemeOption,
  isValidColorTheme,
  readStoredColorTheme,
} from '../colorThemes';

describe('colorThemes registry and storage helpers', () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-color-theme');
  });

  it('registers 19 unique themes covering all 6 style groups with valid hex accents', () => {
    expect(COLOR_THEMES).toHaveLength(19);
    expect(COLOR_THEME_GROUPS).toHaveLength(6);

    const ids = new Set<string>();
    const usedGroups = new Set<string>();
    const hexRe = /^#[0-9A-Fa-f]{6}$/;

    for (const theme of COLOR_THEMES) {
      expect(ids.has(theme.id)).toBe(false);
      ids.add(theme.id);
      usedGroups.add(theme.group);
      expect(theme.lightAccent).toMatch(hexRe);
      expect(theme.darkAccent).toMatch(hexRe);
    }

    for (const group of COLOR_THEME_GROUPS) {
      expect(usedGroups.has(group.id)).toBe(true);
    }
  });

  it('validates theme IDs and falls back to orange for unknown values', () => {
    expect(isValidColorTheme('orange')).toBe(true);
    expect(isValidColorTheme('cyber')).toBe(true);
    expect(isValidColorTheme('invalid-theme')).toBe(false);
    expect(isValidColorTheme(null)).toBe(false);
    expect(getColorThemeOption('nonexistent' as never).id).toBe('orange');
  });

  it('applies theme to documentElement and persists/reads from localStorage', () => {
    expect(readStoredColorTheme()).toBe('orange');

    applyColorThemeToDocument('violet');
    expect(document.documentElement.getAttribute('data-color-theme')).toBe('violet');
    expect(window.localStorage.getItem(COLOR_THEME_STORAGE_KEY)).toBe('violet');
    expect(readStoredColorTheme()).toBe('violet');

    window.localStorage.setItem(COLOR_THEME_STORAGE_KEY, 'corrupted');
    expect(readStoredColorTheme()).toBe('orange');
  });
});
