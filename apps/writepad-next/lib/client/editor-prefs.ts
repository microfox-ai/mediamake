/**
 * How the writing area looks to ONE person: font, size, spacing, width and colours, for Preview and Markdown alike.
 * These are view preferences kept on this device. They are never written into a document, so every file stays plain,
 * portable Markdown whatever the page looks like.
 */
export const PREFS_KEY = 'wp-editor-prefs';

export type Spacing = 'tight' | 'normal' | 'airy';
export type Width = 'narrow' | 'medium' | 'wide' | 'full';
export type Tone = 'light' | 'dark';

export const SIZE = { min: 10, max: 40, def: 18 };
export const SIZE_PRESETS = [10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 36, 40];

export interface FontChoice { id: string; label: string; css: string; group: 'Default' | 'MediaMake' | 'Serif' | 'Sans-serif' | 'Handwriting & typewriter' | 'Monospace' | 'Office' }
const web = (v: string, fallback: string) => `var(${v}), ${fallback}`;
const SERIF = 'Georgia, "Times New Roman", serif'; const SANS = '"Segoe UI", Arial, sans-serif'; const MONO = 'ui-monospace, "Cascadia Code", Consolas, monospace';
/**
 * One list for both editors. "Default" is the writing serif in Preview and the code font in Markdown; any other choice
 * is used by both, so changing the font always changes the page you are looking at. Web fonts load only when used.
 */
export const FONTS: FontChoice[] = [
  { id: 'default', label: 'Default', css: 'var(--font-default)', group: 'Default' },
  { id: 'mediamake', label: 'MediaMake', css: 'var(--font-brand), var(--font-sans)', group: 'MediaMake' },
  { id: 'lora', label: 'Lora', css: web('--wf-lora', SERIF), group: 'Serif' },
  { id: 'merriweather', label: 'Merriweather', css: web('--wf-merriweather', SERIF), group: 'Serif' },
  { id: 'playfair', label: 'Playfair Display', css: web('--wf-playfair', SERIF), group: 'Serif' },
  { id: 'sourceserif', label: 'Source Serif', css: web('--wf-sourceserif', SERIF), group: 'Serif' },
  { id: 'crimson', label: 'Crimson Pro', css: web('--wf-crimson', SERIF), group: 'Serif' },
  { id: 'garamond', label: 'EB Garamond', css: web('--wf-garamond', SERIF), group: 'Serif' },
  { id: 'baskerville', label: 'Libre Baskerville', css: web('--wf-baskerville', SERIF), group: 'Serif' },
  { id: 'inter', label: 'Inter', css: web('--wf-inter', SANS), group: 'Sans-serif' },
  { id: 'opensans', label: 'Open Sans', css: web('--wf-opensans', SANS), group: 'Sans-serif' },
  { id: 'roboto', label: 'Roboto', css: web('--wf-roboto', SANS), group: 'Sans-serif' },
  { id: 'poppins', label: 'Poppins', css: web('--wf-poppins', SANS), group: 'Sans-serif' },
  { id: 'nunito', label: 'Nunito', css: web('--wf-nunito', SANS), group: 'Sans-serif' },
  { id: 'caveat', label: 'Caveat (handwriting)', css: web('--wf-caveat', '"Segoe Script", "Comic Sans MS", cursive'), group: 'Handwriting & typewriter' },
  { id: 'specialelite', label: 'Special Elite (typewriter)', css: web('--wf-specialelite', '"Courier New", monospace'), group: 'Handwriting & typewriter' },
  { id: 'jetbrains', label: 'JetBrains Mono', css: web('--wf-jetbrains', MONO), group: 'Monospace' },
  { id: 'geistmono', label: 'Geist Mono', css: web('--font-geist-mono', MONO), group: 'Monospace' },
  { id: 'arial', label: 'Arial', css: 'Arial, Helvetica, sans-serif', group: 'Office' },
  { id: 'calibri', label: 'Calibri', css: 'Calibri, Carlito, "Segoe UI", sans-serif', group: 'Office' },
  { id: 'cambria', label: 'Cambria', css: 'Cambria, Georgia, serif', group: 'Office' },
  { id: 'candara', label: 'Candara', css: 'Candara, Optima, "Segoe UI", sans-serif', group: 'Office' },
  { id: 'centurygothic', label: 'Century Gothic', css: '"Century Gothic", "Avenir Next", Futura, sans-serif', group: 'Office' },
  { id: 'comicsans', label: 'Comic Sans MS', css: '"Comic Sans MS", "Comic Neue", cursive', group: 'Office' },
  { id: 'couriernew', label: 'Courier New', css: '"Courier New", Courier, monospace', group: 'Office' },
  { id: 'georgia', label: 'Georgia', css: 'Georgia, serif', group: 'Office' },
  { id: 'palatino', label: 'Palatino Linotype', css: '"Palatino Linotype", Palatino, "Book Antiqua", serif', group: 'Office' },
  { id: 'segoeui', label: 'Segoe UI', css: '"Segoe UI", system-ui, sans-serif', group: 'Office' },
  { id: 'tahoma', label: 'Tahoma', css: 'Tahoma, Geneva, sans-serif', group: 'Office' },
  { id: 'times', label: 'Times New Roman', css: '"Times New Roman", Times, serif', group: 'Office' },
  { id: 'trebuchet', label: 'Trebuchet MS', css: '"Trebuchet MS", Helvetica, sans-serif', group: 'Office' },
  { id: 'verdana', label: 'Verdana', css: 'Verdana, Geneva, sans-serif', group: 'Office' },
];
export const FONT_GROUPS = ['Default', 'MediaMake', 'Serif', 'Sans-serif', 'Handwriting & typewriter', 'Monospace', 'Office'] as const;
export const fontOf = (id: string) => FONTS.find((f) => f.id === id) ?? FONTS[0];

export const SPACINGS: { id: Spacing; label: string; value: string }[] = [
  { id: 'tight', label: 'Tight', value: '1.5' }, { id: 'normal', label: 'Comfortable', value: '1.8' }, { id: 'airy', label: 'Airy', value: '2.15' },
];
export const WIDTHS: { id: Width; label: string; value: string }[] = [
  { id: 'narrow', label: 'Narrow', value: '34rem' }, { id: 'medium', label: 'Medium', value: '42rem' }, { id: 'wide', label: 'Wide', value: '54rem' }, { id: 'full', label: 'Full', value: 'none' },
];

/** What "Match theme" and "Automatic" mean: the theme's own page and text colours. */
export const THEME_BG: Record<Tone, string> = { light: '#fdfcf9', dark: '#272524' };
export const TONE_INK: Record<Tone, string> = { light: '#2a2620', dark: '#ece7de' };

/** Word-style palettes: a row of ten hues, each in five shades from dark to light, plus greys. Any other colour can be typed or picked. */
export const HUES = ['#c00000', '#ed7d31', '#ffc000', '#70ad47', '#00b0a0', '#2e75b6', '#4472c4', '#7030a0', '#c2185b', '#7f6000'];
const mix = (hex: string, t: number) => { const n = parseInt(hex.slice(1), 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(t < 0 ? v * (1 + t) : v + (255 - v) * t)); return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join(''); };
export const SHADES = [-0.5, -0.25, 0, 0.4, 0.75];
export const TEXT_GREYS = ['#000000', '#262626', '#404040', '#595959', '#7f7f7f', '#a6a6a6', '#d9d9d9', '#ffffff'];
export const PALETTE: string[][] = SHADES.map((s) => HUES.map((h) => mix(h, s)));
/** Page colours: gentle backgrounds first (paper, sepia, mist, mint, blush), then dark ones. */
export const PAGE_SWATCHES = ['#fbf7ee', '#f2e8d0', '#eaf0f5', '#e8f3ea', '#f8eaee', '#fffbe6', '#ffffff', '#222222', '#1a1a1a', '#0f1623', '#1b2a22', '#2a1f2d'];
export const PAGE_NAMES: Record<string, string> = { '#fbf7ee': 'Paper', '#f2e8d0': 'Sepia', '#eaf0f5': 'Mist', '#e8f3ea': 'Mint', '#f8eaee': 'Blush', '#fffbe6': 'Butter', '#ffffff': 'White', '#222222': 'Graphite', '#1a1a1a': 'Charcoal', '#0f1623': 'Midnight', '#1b2a22': 'Forest night', '#2a1f2d': 'Plum night' };

export interface EditorPrefs { font: string; size: number; spacing: Spacing; width: Width; /** 'theme' or #rrggbb */ page: string; /** 'auto' or #rrggbb */ ink: string }
export const DEFAULT_PREFS: EditorPrefs = { font: 'default', size: SIZE.def, spacing: 'normal', width: 'medium', page: 'theme', ink: 'auto' };

const HEX = /^#[0-9a-fA-F]{6}$/;
const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed as readonly string[]).includes(v as string) ? (v as T) : fallback;

/** Anything unknown, missing or out of range falls back to the default for that one field. */
export function parsePrefs(raw: unknown): EditorPrefs {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const size = Math.round(Number(o.size));
  return {
    font: pick(o.font, FONTS.map((f) => f.id), DEFAULT_PREFS.font),
    size: Number.isFinite(size) ? Math.min(SIZE.max, Math.max(SIZE.min, size)) : SIZE.def,
    spacing: pick(o.spacing, SPACINGS.map((s) => s.id), DEFAULT_PREFS.spacing),
    width: pick(o.width, WIDTHS.map((w) => w.id), DEFAULT_PREFS.width),
    page: typeof o.page === 'string' && HEX.test(o.page) ? o.page.toLowerCase() : 'theme',
    ink: typeof o.ink === 'string' && HEX.test(o.ink) ? o.ink.toLowerCase() : 'auto',
  };
}

/** Relative luminance of a #rrggbb colour (0 black, 1 white). */
export function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
/** WCAG contrast ratio of two #rrggbb colours (4.5 is the AA minimum for body text, 3 for large text). */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
/** A page is "dark" when white text reads better on it than black text: that decides which of the theme's text colours it gets. */
export const toneOfPage = (hex: string): Tone => (luminance(hex) < 0.18 ? 'dark' : 'light');

/** The CSS custom properties for a set of preferences. `null` means "remove it" (use the theme's own). */
export function prefsToVars(p: EditorPrefs): Record<string, string | null> {
  const f = fontOf(p.font);
  return {
    '--editor-font': p.font === 'default' ? null : f.css,
    '--md-font': p.font === 'default' ? null : f.css,
    '--editor-size': `${p.size}px`,
    '--md-size': `${Math.round(p.size * 0.78 * 10) / 10}px`,
    '--editor-lh': SPACINGS.find((s) => s.id === p.spacing)!.value,
    '--editor-width': WIDTHS.find((w) => w.id === p.width)!.value,
    '--editor-bg': p.page === 'theme' ? null : p.page,
    '--editor-ink': p.ink === 'auto' ? null : p.ink,
  };
}

/** What goes on <html>: the page's tone (so the page gets the matching theme text and code colours), and the font id when not the default. */
export function prefsToAttrs(p: EditorPrefs): { editorFont: string | null; pageTone: Tone | null } {
  return { editorFont: p.font === 'default' ? null : p.font, pageTone: p.page === 'theme' ? null : toneOfPage(p.page) };
}

export function applyPrefs(p: EditorPrefs, el: HTMLElement = document.documentElement) {
  for (const [k, v] of Object.entries(prefsToVars(p))) { if (v === null) el.style.removeProperty(k); else el.style.setProperty(k, v); }
  const a = prefsToAttrs(p);
  if (a.editorFont) el.dataset.editorFont = a.editorFont; else delete el.dataset.editorFont;
  if (a.pageTone) el.dataset.pageTone = a.pageTone; else delete el.dataset.pageTone;
}

/**
 * Runs in <head> before the first paint so the page never flashes in the default look. ES5 text that must give the same
 * result as parsePrefs + applyPrefs (tests/editor-prefs.test.ts runs both and compares).
 */
export const PREFS_INIT_SCRIPT = (() => {
  const t = JSON.stringify({
    k: PREFS_KEY, size: SIZE,
    font: Object.fromEntries(FONTS.map((f) => [f.id, f.css])),
    sp: Object.fromEntries(SPACINGS.map((s) => [s.id, s.value])), w: Object.fromEntries(WIDTHS.map((x) => [x.id, x.value])),
  });
  return `(function(){try{var T=${t};var o=JSON.parse(localStorage.getItem(T.k)||'null');if(!o||typeof o!=='object')o={};var r=document.documentElement,s=r.style;
function pk(v,m,d){return Object.prototype.hasOwnProperty.call(m,v)?v:d}
function hex(v){return typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v)?v.toLowerCase():null}
function lum(h){var n=parseInt(h.slice(1),16),c=[(n>>16)&255,(n>>8)&255,n&255].map(function(v){var q=v/255;return q<=0.03928?q/12.92:Math.pow((q+0.055)/1.055,2.4)});return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]}
var font=pk(o.font,T.font,'default'),sp=pk(o.spacing,T.sp,'normal'),w=pk(o.width,T.w,'medium'),pg=hex(o.page),ik=hex(o.ink);
var z=Math.round(Number(o.size));z=isFinite(z)?Math.min(T.size.max,Math.max(T.size.min,z)):T.size.def;
function set(k,v){if(v===null)s.removeProperty(k);else s.setProperty(k,v)}
set('--editor-font',font==='default'?null:T.font[font]);set('--md-font',font==='default'?null:T.font[font]);set('--editor-size',z+'px');set('--md-size',(Math.round(z*0.78*10)/10)+'px');set('--editor-lh',T.sp[sp]);set('--editor-width',T.w[w]);
set('--editor-bg',pg);set('--editor-ink',ik);
if(font!=='default')r.dataset.editorFont=font;else delete r.dataset.editorFont;
if(pg)r.dataset.pageTone=lum(pg)<0.18?'dark':'light';else delete r.dataset.pageTone}catch(e){}})()`;
})();
