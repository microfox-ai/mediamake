'use client';
import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_PREFS, PREFS_KEY, applyPrefs, parsePrefs, type EditorPrefs } from './editor-prefs';

const read = (): EditorPrefs => { try { return parsePrefs(JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null')); } catch { return DEFAULT_PREFS; } };

/** The writing-area preferences, kept on this device and in step across tabs and across the components that show them. */
export function useEditorPrefs() {
  const [prefs, setPrefs] = useState<EditorPrefs>(DEFAULT_PREFS);
  useEffect(() => {
    const sync = () => setPrefs(read());
    sync();
    const onStorage = (e: StorageEvent) => { if (e.key === PREFS_KEY || e.key === null) { sync(); applyPrefs(read()); } };
    window.addEventListener('storage', onStorage); window.addEventListener('wp-prefs-change', sync);
    return () => { window.removeEventListener('storage', onStorage); window.removeEventListener('wp-prefs-change', sync); };
  }, []);
  const update = useCallback((patch: Partial<EditorPrefs>) => {
    const next = parsePrefs({ ...read(), ...patch });
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(next)); } catch { /* private mode: lasts until the tab closes */ }
    applyPrefs(next); setPrefs(next); window.dispatchEvent(new Event('wp-prefs-change'));
  }, []);
  const reset = useCallback(() => update(DEFAULT_PREFS), [update]);
  return { prefs, update, reset };
}
