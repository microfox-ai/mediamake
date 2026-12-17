'use client';
import { useCallback, useEffect, useState } from 'react';

/** The three choices a person can make. "system" follows the device and changes with it. */
export type ThemePref = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
import { THEME_KEY } from './theme-init';
export { THEME_KEY };
export const THEMES: { id: ThemePref; label: string }[] = [{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }, { id: 'system', label: 'System' }];

/** Anything that is not a known choice (an old value, a typo, a tampered one) means "system". */
export const parseTheme = (raw: unknown): ThemePref => (raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system');
export const resolveTheme = (pref: ThemePref, systemDark: boolean): ResolvedTheme => (pref === 'system' ? (systemDark ? 'dark' : 'light') : pref);

export { THEME_INIT_SCRIPT } from './theme-init';

export function readStoredTheme(): ThemePref {
  try { return parseTheme(localStorage.getItem(THEME_KEY)); } catch { return 'system'; }
}
const systemDark = () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;

export function applyTheme(pref: ThemePref): ResolvedTheme {
  const r = resolveTheme(pref, systemDark());
  const el = document.documentElement;
  el.dataset.theme = r; el.dataset.themePref = pref; el.style.colorScheme = r;
  return r;
}

/** The current choice, what it resolves to now, and a setter that remembers it. Stays in step across tabs and with the device. */
export function useTheme() {
  const [pref, setPrefState] = useState<ThemePref>('system');
  // the page's own data-theme (set before first paint) is the truth for the first render, so editors never flash the wrong theme
  const [resolved, setResolved] = useState<ResolvedTheme>(() => (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'));
  useEffect(() => {
    const sync = () => { const p = readStoredTheme(); setPrefState(p); setResolved(applyTheme(p)); };
    sync();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onStorage = (e: StorageEvent) => { if (e.key === THEME_KEY || e.key === null) sync(); };
    mq.addEventListener('change', sync); window.addEventListener('storage', onStorage); window.addEventListener('wp-theme-change', sync);
    return () => { mq.removeEventListener('change', sync); window.removeEventListener('storage', onStorage); window.removeEventListener('wp-theme-change', sync); };
  }, []);
  const setPref = useCallback((p: ThemePref) => {
    try { localStorage.setItem(THEME_KEY, p); } catch { /* private mode: the choice lasts until the tab closes */ }
    setPrefState(p); setResolved(applyTheme(p)); window.dispatchEvent(new Event('wp-theme-change'));
  }, []);
  return { pref, resolved, setPref };
}
