/**
 * The pure half of the Typokinetics page's player: the song's sections as spans of time, the section at a
 * time, the loop over the section in focus, the next and previous section for `[` and `]`, a step of
 * a frame or a second, and the part strip's geometry (a time as a place on it, and one band a style
 * showing when it draws). Times are seconds; frames are at the frame's fps.
 */
import type { StyleRef, TypeScore } from './types';

/** A stretch of the song: its section's label as the song names it, its base name (chorus-2 → chorus), and its times. */
export type Span = { label: string; base: string; from: number; to: number };
/** A stretch of time, from `from` up to (not at) `to`. */
export type Window = { from: number; to: number };
/** The frames a loop plays: from `start` up to (not at) `end`. */
export type Loop = { start: number; end: number };
/** One style's band on the strip: the windows in which it draws. */
export type Band = { id: string; windows: Window[] };

type SectionLike = { label: string; from: number; to: number };
type LineLike = { start: number; end: number; metadata?: Record<string, unknown> };

/** A loop is never shorter than this, so a very short section still loops (seconds). */
const SHORTEST_LOOP = 0.5;
/** `[` this soon after a section starts goes to the one before it, as a music player does (seconds). */
const JUST_STARTED = 0.5;
const EPSILON = 1e-6;

export const framesOf = (seconds: number, fps: number): number => Math.round(seconds * fps);
export const secondsOf = (frame: number, fps: number): number => frame / fps;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * The song's sections in song order, cut to the song: the manifest's own, else runs of lines that name
 * one (`metadata.section`), each from its first line's start to the next run's (the last to the song's
 * end). `base` is the shelf's baseLabel.
 */
export const sectionSpans = (sections: SectionLike[], lines: LineLike[], base: (label: string) => string, duration: number): Span[] => {
  const cut = (spans: Span[]) =>
    spans.filter(s => s.from < duration).map(s => ({ ...s, to: Math.min(s.to, duration) }));
  if (sections.length) {
    return cut([...sections].sort((a, b) => a.from - b.from).map(s => ({ label: s.label, base: base(s.label), from: s.from, to: s.to })));
  }
  const runs: Span[] = [];
  for (const line of [...lines].sort((a, b) => a.start - b.start)) {
    const own = line.metadata?.section;
    if (typeof own !== 'string' || own.trim() === '') continue;
    const last = runs[runs.length - 1];
    if (last && last.base === base(own)) continue;
    if (last) last.to = line.start;
    runs.push({ label: own.trim(), base: base(own), from: line.start, to: duration });
  }
  return cut(runs);
};

/** The section at `t`: from its start up to, not at, its end. Null outside them. */
export const sectionAt = (spans: Span[], t: number): Span | null => spans.find(s => s.from <= t && t < s.to) ?? null;

/**
 * The stretch the section in focus loops: of the sections with that base name, the one the playhead is
 * in, else the first. For the default (the whole song), the section the playhead is in. Null when none.
 */
export const focusSpan = (spans: Span[], focus: string, t: number): Span | null => {
  if (focus === 'default') return sectionAt(spans, t);
  const named = spans.filter(s => s.base === focus);
  return named.find(s => s.from <= t && t < s.to) ?? named[0] ?? null;
};

/** A stretch's frames, cut to the song; never shorter than half a second (or the whole song, when it is shorter). */
export const loopWindow = (span: Pick<Window, 'from' | 'to'>, fps: number, durationInFrames: number): Loop => {
  const shortest = Math.min(durationInFrames, Math.ceil(SHORTEST_LOOP * fps));
  let start = clamp(framesOf(span.from, fps), 0, durationInFrames);
  let end = clamp(framesOf(span.to, fps), 0, durationInFrames);
  if (end - start < shortest) {
    end = Math.min(durationInFrames, start + shortest);
    start = Math.max(0, end - shortest);
  }
  return { start, end };
};

/** Where a looping playhead goes: back to the loop's start once it is outside the loop; null while inside, or with no loop. */
export const loopTarget = (frame: number, loop: Loop | null): number | null =>
  loop && (frame < loop.start || frame >= loop.end) ? loop.start : null;

/** `]`: the next section's start; on the last section (or with none) the playhead stays. */
export const nextStart = (spans: Span[], t: number): number => spans.find(s => s.from > t + EPSILON)?.from ?? t;

/**
 * `[`: the start of the section the playhead is in, or of the one before when it has only just started
 * (the song's start counts as one); at the very start it stays.
 */
export const prevStart = (spans: Span[], t: number): number => {
  const stops = [0, ...spans.map(s => s.from)].filter(at => at <= t - JUST_STARTED);
  return stops.length ? Math.max(...stops) : 0;
};

/** A step of `by` frames either way, never off the song (its last frame is the length less one). */
export const stepFrame = (frame: number, by: number, durationInFrames: number): number =>
  clamp(frame + by, 0, Math.max(0, durationInFrames - 1));

/** A time as a place on the strip, 0 to 1. */
export const positionOf = (t: number, duration: number): number => (duration > 0 ? clamp(t / duration, 0, 1) : 0);

/** A place on the strip, 0 to 1, as a time on the song. */
export const timeAt = (position: number, duration: number): number => clamp(position, 0, 1) * duration;

/**
 * One band a style, in the order the parts first name it: the windows its parts draw in (`windows[i]`
 * is `parts[i]`'s, from the shelf's partWindows), cut to the song, merged where they touch.
 */
export const bandsOf = (parts: { id: string }[], windows: Window[][], duration: number): Band[] => {
  const byId = new Map<string, Window[]>();
  parts.forEach((part, i) => {
    const own = byId.get(part.id) ?? [];
    for (const w of windows[i] ?? []) {
      const from = Math.max(0, w.from);
      const to = Math.min(duration, w.to);
      if (to > from) own.push({ from, to });
    }
    byId.set(part.id, own);
  });
  const bands: Band[] = [];
  for (const [id, own] of byId) {
    const merged: Window[] = [];
    for (const w of own.sort((a, b) => a.from - b.from)) {
      const last = merged[merged.length - 1];
      if (last && w.from <= last.to + EPSILON) last.to = Math.max(last.to, w.to);
      else merged.push({ ...w });
    }
    if (merged.length) bands.push({ id, windows: merged });
  }
  return bands;
};

/** The style drawing at `t`; null where none does. */
export const styleAt = (bands: Band[], t: number): string | null =>
  bands.find(b => b.windows.some(w => w.from <= t && t < w.to))?.id ?? null;

/** Sample lines play one style: the focused section's (the default's when it has none), as the whole score. */
export const sampleScore = (score: TypeScore, focus: string): TypeScore => ({ default: (score[focus] ?? score.default) as StyleRef });

/* ---------- Space ---------- */

/** What holds the focus when a key is pressed: its tag, role and input type, whether it is editable, and whether the keyboard put it there (:focus-visible). */
export type Focused = { tag: string; role: string | null; type?: string | null; editable: boolean; keyboard: boolean } | null;

/** Input types a person types into (the search field among them). */
const NOT_TYPED = new Set(['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'color', 'file', 'image']);
const CONTROL_TAGS = new Set(['BUTTON', 'A', 'SUMMARY', 'INPUT']);
const CONTROL_ROLES = new Set(['button', 'link', 'checkbox', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'radio']);

/**
 * Whether the page's Space plays and pauses: never while typing or while a menu or dialog is open; on
 * the strip always; on a control (a style card, a button, a tab…) only when a pointer put the focus
 * there, so a control reached with the keyboard keeps its own Space; with nothing focused, always.
 */
export const spaceActs = (focused: Focused, overlayOpen: boolean): boolean => {
  if (overlayOpen) return false;
  if (!focused || focused.tag === 'BODY' || focused.tag === 'HTML') return true;
  if (focused.editable || focused.tag === 'TEXTAREA' || focused.tag === 'SELECT') return false;
  if (focused.tag === 'INPUT' && !NOT_TYPED.has((focused.type ?? 'text').toLowerCase())) return false;
  if (focused.role === 'slider') return true;
  if (CONTROL_TAGS.has(focused.tag) || (focused.role && CONTROL_ROLES.has(focused.role))) return !focused.keyboard;
  return true;
};

/* ---------- Where a pick plays from ---------- */

/** The whole song's first pick starts this long before the first sung line (seconds). */
const LEAD_IN = 0.5;

/**
 * Where a style pick plays from, and what it loops. With the whole song in focus: the first pick after a
 * song lands starts at the link's ?at=, else half a second before the first sung line; a later pick keeps
 * the playhead where it is (`from` null); neither loops. With a section in focus: its start (the link's
 * ?at= when given, in the section there), looped; a section the song lacks plays on from `now`.
 */
export const cueStart = (i: { focus: string; first: boolean; linkAt: number | null; lines: { start: number }[]; spans: Span[]; now: number }): { from: number | null; loop: Span | null } => {
  if (i.focus === 'default') {
    if (!i.first) return { from: null, loop: null };
    if (i.linkAt !== null) return { from: i.linkAt, loop: null };
    const first = i.lines.length ? Math.min(...i.lines.map(l => l.start)) : 0;
    return { from: Math.max(0, first - LEAD_IN), loop: null };
  }
  if (i.linkAt !== null) return { from: i.linkAt, loop: sectionAt(i.spans, i.linkAt) };
  const span = focusSpan(i.spans, i.focus, i.now);
  return { from: span?.from ?? i.now, loop: span };
};

/* ---------- The focus after a pick ---------- */

/** The base names of the song's sections: the manifest's, and those its lines name themselves. */
export const songLabels = (sections: SectionLike[], lines: LineLike[], base: (label: string) => string): Set<string> => {
  const labels = new Set(sections.map(s => base(s.label)));
  for (const line of lines) {
    const own = line.metadata?.section;
    if (typeof own === 'string' && own.trim() !== '') labels.add(base(own));
  }
  return labels;
};

/** One row of the score under the player: a section's base label and how many lines it holds. */
export type SectionRow = { label: string; lines: number };

/**
 * The song's sections as the score's rows: each base label once, in song order (where it is first
 * heard), with its lines counted as the shelf assigns them (a line's own section word, else the
 * manifest section it starts in). None for a song with no sections.
 */
export const sectionRows = (sections: SectionLike[], lines: LineLike[], base: (label: string) => string): SectionRow[] => {
  const first = new Map<string, number>();
  const counts = new Map<string, number>();
  const seen = (label: string, at: number) => first.set(label, Math.min(first.get(label) ?? Infinity, at));
  for (const s of sections) seen(base(s.label), s.from);
  for (const line of lines) {
    const own = line.metadata?.section;
    const label =
      typeof own === 'string' && own.trim() !== ''
        ? base(own)
        : (() => {
            const found = sections.find(s => s.from <= line.start && line.start < s.to);
            return found ? base(found.label) : null;
          })();
    if (label === null) continue;
    seen(label, line.start);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...first]
    .sort((a, b) => a[1] - b[1])
    .map(([label]) => ({ label, lines: counts.get(label) ?? 0 }));
};

/** The focus once a new song lands: a section it has stays, any other goes back to the whole song. */
export const keepFocus = (focus: string, labels: Set<string>): string => (focus === 'default' || labels.has(focus) ? focus : 'default');

/* ---------- The bands' colours ---------- */

/** The theme's chart colours, ordered so that neighbours differ in light and in dark. */
const CHART_ORDER = [1, 2, 4, 3, 5];

/** Each style's colour slot, in the order the styles first draw. */
export const colourSlots = (bands: Band[]): Map<string, number> =>
  new Map(
    [...bands]
      .sort((a, b) => (a.windows[0]?.from ?? Infinity) - (b.windows[0]?.from ?? Infinity))
      .map((band, i) => [band.id, i]),
  );

/** A slot's colour, from the theme's chart colours; after five they come round again. */
export const bandColour = (slot: number): string => `var(--chart-${CHART_ORDER[slot % CHART_ORDER.length]})`;

/* ---------- How focus arrived ---------- */

/** What the tracker needs of an element: whether another is it or inside it. */
type Contains = { contains(other: unknown): boolean };

/**
 * How the focused element got its focus, as the page saw it (the browser's :focus-visible turns on with
 * the first key pressed, so it can't be asked at key time). A pointerdown notes what it pressed; the
 * focus that follows on that element (or the control it is inside) is the pointer's; any other focus
 * (Tab, a script, arrows in a list) is the keyboard's; focusout drops the note. A press on the element
 * that already has the focus makes it the pointer's.
 */
export const focusOrigin = <E extends Contains>() => {
  let pressed: unknown = null;
  let focused: { el: E; pointer: boolean } | null = null;
  const holds = (el: E, other: unknown) => other !== null && el.contains(other);
  return {
    pointerDown(target: unknown) {
      pressed = target;
      if (focused && holds(focused.el, target)) focused.pointer = true;
    },
    focusIn(el: E) {
      focused = { el, pointer: holds(el, pressed) };
      pressed = null;
    },
    focusOut(el: E) {
      if (focused?.el === el) focused = null;
    },
    /** Whether the keyboard (not a pointer) put the focus on `el`. */
    byKeyboard(el: E): boolean {
      return focused?.el === el ? !focused.pointer : true;
    },
  };
};

/* ---------- What counts as an open menu ---------- */

/** A layer on the page that may take the keys: its role, whether it sits in a popup (a Radix popper), whether it holds the focus. */
export type Layer = { role: string | null; popper: boolean; holdsFocus: boolean };

/**
 * Whether a menu, a dialog, a list in a popup (a select's) or a popup that took the focus is open: the
 * keys are theirs then. A tooltip (a popup with no menu that never takes the focus) never is, nor a
 * search list that is always on the page.
 */
export const overlayOpen = (layers: Layer[]): boolean =>
  layers.some(l =>
    l.role === 'menu' || l.role === 'dialog' || l.role === 'alertdialog' ? true : l.role === 'listbox' ? l.popper : l.popper && l.holdsFocus,
  );
