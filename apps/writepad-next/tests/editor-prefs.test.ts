// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, FONTS, HUES, PAGE_SWATCHES, PALETTE, PREFS_INIT_SCRIPT, PREFS_KEY, SIZE, SIZE_PRESETS, THEME_BG, TONE_INK, applyPrefs, contrast, parsePrefs, prefsToVars, toneOfPage, type EditorPrefs } from '@/lib/client/editor-prefs';

const html = () => document.documentElement;
const reset = () => { html().removeAttribute('style'); delete html().dataset.editorFont; delete html().dataset.pageTone; localStorage.clear(); };
beforeEach(reset);
const snapshot = () => ({ style: html().getAttribute('style'), font: html().dataset.editorFont, tone: html().dataset.pageTone });

describe('editor preferences', () => {
  it('fall back to the default for each field that is missing, unknown or out of range', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS); expect(parsePrefs('x')).toEqual(DEFAULT_PREFS); expect(parsePrefs([])).toEqual(DEFAULT_PREFS);
    expect(parsePrefs({ font: 'wingdings', size: 'big', width: 7, page: '<x>', ink: {} })).toEqual(DEFAULT_PREFS);
    expect(parsePrefs({ page: 'red', ink: '#12345' })).toMatchObject({ page: 'theme', ink: 'auto' });
    expect(parsePrefs({ size: 2 }).size).toBe(SIZE.min); expect(parsePrefs({ size: 999 }).size).toBe(SIZE.max); expect(parsePrefs({ size: 20.4 }).size).toBe(20);
    expect(parsePrefs({ font: 'lora', spacing: 'airy', width: 'wide', page: '#F2E8D0', ink: '#1D4A33' })).toMatchObject({ font: 'lora', spacing: 'airy', width: 'wide', page: '#f2e8d0', ink: '#1d4a33' });
  });
  it('inherited object keys are not valid choices', () => {
    expect(parsePrefs({ font: 'constructor', spacing: 'toString', width: '__proto__' })).toEqual(DEFAULT_PREFS);
  });
  it('has a real choice of fonts, every id unique, and every size preset is allowed', () => {
    expect(FONTS.length).toBeGreaterThanOrEqual(25); expect(new Set(FONTS.map((f) => f.id)).size).toBe(FONTS.length);
    for (const g of ['Serif', 'Sans-serif', 'Handwriting & typewriter', 'Monospace', 'Office']) expect(FONTS.some((f) => f.group === g)).toBe(true);
    for (const n of SIZE_PRESETS) expect(n >= SIZE.min && n <= SIZE.max).toBe(true);
  });
  it('one font choice drives BOTH the Preview and the Markdown font; the default leaves both to the stylesheet', () => {
    const v = prefsToVars({ ...DEFAULT_PREFS, font: 'georgia' });
    expect(v['--editor-font']).toBe(v['--md-font']); expect(v['--editor-font']).toContain('Georgia');
    const d = prefsToVars(DEFAULT_PREFS); expect(d['--editor-font']).toBeNull(); expect(d['--md-font']).toBeNull();
  });
  it('size also sets the Markdown size; spacing and width become variables', () => {
    const v = prefsToVars({ ...DEFAULT_PREFS, size: 20, spacing: 'airy', width: 'full' });
    expect(v['--editor-size']).toBe('20px'); expect(v['--md-size']).toBe('15.6px'); expect(v['--editor-lh']).toBe('2.15'); expect(v['--editor-width']).toBe('none');
  });
  it('a page colour sets the background and its tone; a text colour sets the ink; defaults remove both', () => {
    const v = prefsToVars({ ...DEFAULT_PREFS, page: '#f2e8d0', ink: '#1d4a33' }); expect(v['--editor-bg']).toBe('#f2e8d0'); expect(v['--editor-ink']).toBe('#1d4a33');
    const d = prefsToVars(DEFAULT_PREFS); expect(d['--editor-bg']).toBeNull(); expect(d['--editor-ink']).toBeNull();
    expect(toneOfPage('#0f1623')).toBe('dark'); expect(toneOfPage('#fbf7ee')).toBe('light'); expect(toneOfPage('#222222')).toBe('dark'); expect(toneOfPage('#ffffff')).toBe('light');
  });
  it('the palettes are Word-like: ten hues in five shades, plus greys, and light and dark page choices', () => {
    expect(HUES).toHaveLength(10); expect(PALETTE).toHaveLength(5); for (const row of PALETTE) { expect(row).toHaveLength(10); for (const c of row) expect(c).toMatch(/^#[0-9a-f]{6}$/); }
    expect(PAGE_SWATCHES.some((c) => toneOfPage(c) === 'dark') && PAGE_SWATCHES.some((c) => toneOfPage(c) === 'light')).toBe(true);
  });
  it('the automatic text colour is readable on every page choice, light or dark (WCAG AA, 4.5:1)', () => {
    for (const c of PAGE_SWATCHES) expect(contrast(TONE_INK[toneOfPage(c)], c), `automatic text on ${c}`).toBeGreaterThanOrEqual(4.5);
    for (const tone of ['light', 'dark'] as const) expect(contrast(TONE_INK[tone], THEME_BG[tone])).toBeGreaterThanOrEqual(10);
  });
  it('the before-first-paint script gives exactly what applying the same preferences does', () => {
    const samples: EditorPrefs[] = [DEFAULT_PREFS, { font: 'playfair', size: 22, spacing: 'tight', width: 'full', page: '#222222', ink: '#a6a6a6' }, { ...DEFAULT_PREFS, font: 'couriernew', ink: '#c00000', size: 14 }, { ...DEFAULT_PREFS, page: '#fbf7ee' }, { ...DEFAULT_PREFS, page: '#0f1623' }];
    for (const p of samples) {
      reset(); applyPrefs(p); const direct = snapshot();
      reset(); localStorage.setItem(PREFS_KEY, JSON.stringify(p)); new Function(PREFS_INIT_SCRIPT)(); expect(snapshot()).toEqual(direct);
    }
  });
  it('the script survives damaged storage', () => {
    for (const raw of ['{', 'null', '"x"', '{"size":"NaN"}', '{"font":"nope"}', '{"page":"url(x)","ink":"red"}']) { reset(); localStorage.setItem(PREFS_KEY, raw); expect(() => new Function(PREFS_INIT_SCRIPT)()).not.toThrow(); expect(html().style.getPropertyValue('--editor-bg')).toBe(''); }
  });
});
