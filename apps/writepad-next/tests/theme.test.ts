// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_INIT_SCRIPT, THEME_KEY, applyTheme, parseTheme, readStoredTheme, resolveTheme } from '@/lib/client/theme';

/** jsdom has no matchMedia: a controllable stand-in for the device setting. */
function device(dark: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('dark') ? dark : !dark, media: q, addEventListener() {}, removeEventListener() {} }));
}
const html = () => document.documentElement;
const runInit = () => new Function(THEME_INIT_SCRIPT)();

beforeEach(() => { localStorage.clear(); delete html().dataset.theme; delete html().dataset.themePref; delete html().dataset.editorFont; html().style.colorScheme = ''; });
afterEach(() => vi.unstubAllGlobals());

describe('theme choice', () => {
  it('knows exactly three choices and treats anything else as System', () => {
    expect(['light', 'dark', 'system'].map(parseTheme)).toEqual(['light', 'dark', 'system']);
    for (const bad of [null, undefined, '', 'Dark', 'blue', 42, '<script>', 'light ']) expect(parseTheme(bad)).toBe('system');
  });
  it('System follows the device; Light and Dark ignore it', () => {
    expect(resolveTheme('system', true)).toBe('dark'); expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light'); expect(resolveTheme('dark', false)).toBe('dark');
  });
  it('reads the remembered choice, and falls back to System when storage is empty, damaged or unavailable', () => {
    expect(readStoredTheme()).toBe('system');
    localStorage.setItem(THEME_KEY, 'dark'); expect(readStoredTheme()).toBe('dark');
    localStorage.setItem(THEME_KEY, 'neon'); expect(readStoredTheme()).toBe('system');
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked'); } }); expect(readStoredTheme()).toBe('system');
  });
});

describe('applying a theme', () => {
  it('sets data-theme and the browser colour scheme on <html>', () => {
    device(false); expect(applyTheme('dark')).toBe('dark');
    expect(html().dataset.theme).toBe('dark'); expect(html().dataset.themePref).toBe('dark'); expect(html().style.colorScheme).toBe('dark');
    expect(applyTheme('light')).toBe('light'); expect(html().dataset.theme).toBe('light'); expect(html().style.colorScheme).toBe('light');
  });
  it('System resolves from the device at the moment it is applied', () => {
    device(true); expect(applyTheme('system')).toBe('dark'); expect(html().dataset.themePref).toBe('system');
    device(false); expect(applyTheme('system')).toBe('light');
  });
});

describe('the before-first-paint script (must agree with the code above)', () => {
  const cases: [string | null, boolean, 'light' | 'dark', string][] = [
    ['light', true, 'light', 'light'], ['dark', false, 'dark', 'dark'], ['system', true, 'dark', 'system'], ['system', false, 'light', 'system'],
    [null, true, 'dark', 'system'], [null, false, 'light', 'system'], ['garbage', true, 'dark', 'system'],
  ];
  it.each(cases)('stored %s, device dark=%s -> %s', (stored, dark, expected, pref) => {
    device(dark); if (stored !== null) localStorage.setItem(THEME_KEY, stored);
    runInit();
    expect(html().dataset.theme).toBe(expected); expect(html().dataset.themePref).toBe(pref); expect(html().style.colorScheme).toBe(expected);
    // identical to what the app does once it has loaded
    expect(applyTheme(parseTheme(stored))).toBe(expected);
  });
  it('never throws when storage is blocked: it falls back to dark', () => {
    device(false); vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked'); } });
    expect(() => runInit()).not.toThrow(); expect(html().dataset.theme).toBe('dark');
  });
});
