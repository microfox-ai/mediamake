'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { sampleCache } from '@/lib/typokinetics/sample-cache';
import type { Line } from '@/lib/typokinetics/transcript';
import type { ProjectSource } from '@/lib/remotion-editor/source';

/*
 * Which style cards draw their style live. Drawing costs, so at most STILLS cards in view show a
 * still and one card plays: the card under the pointer, or, on a touch screen or a narrow page, the
 * card nearest the middle of the list. The others show their name on their colour. A card that
 * leaves the view gives its frame back; a card that threw never asks again. A card whose sample
 * couldn't be read rests on its placeholder until it leaves the view, then tries again (3 times at most).
 */

export const STILLS = 8;

export type Slot = 'still' | 'player' | 'none';

type Card = { el: Element; near: boolean };

const cards = new Map<string, Card>();
const slots = new Map<string, Slot>();
const failures = new Map<string, string>();
/** Cards whose sample read failed, and how many times; those in `resting` wait to leave the view before they try again. */
const readFailures = new Map<string, number>();
const resting = new Set<string>();
/** At most this many reads of one sample a page load. */
const READS = 3;
/** How many lists of cards are on the page: with none, nothing is watched or handed out. */
let panes = 0;
const listeners = new Set<() => void>();
let pane: Element | null = null;
let observer: IntersectionObserver | null = null;
let hovered: string | null = null;
let hoverTimer: ReturnType<typeof setTimeout> | undefined;
let hoverNext: string | null = null;
let frame = 0;

const notify = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** A mouse over a wide page plays the card under it; otherwise the card nearest the middle plays. */
const POINTER = '(hover: hover) and (pointer: fine) and (min-width: 900px)';
const byPointer = () => typeof window !== 'undefined' && window.matchMedia(POINTER).matches;

const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

/** Hands the frames out again: the player first, then the stills, nearest the middle of the list first. */
const drawable = (id: string) => !failures.has(id) && !resting.has(id) && (readFailures.get(id) ?? 0) < READS;

const assign = () => {
  frame = 0;
  if (!panes) return;
  const box = (pane ?? document.documentElement).getBoundingClientRect();
  const middle = centre(box);
  const near = [...cards]
    .filter(([id, card]) => card.near && drawable(id))
    .map(([id, card]) => {
      const c = centre(card.el.getBoundingClientRect());
      return { id, distance: Math.hypot(c.x - middle.x, c.y - middle.y) };
    })
    .sort((a, b) => a.distance - b.distance)
    .map(card => card.id);
  const player = byPointer() ? (hovered && cards.has(hovered) && drawable(hovered) ? hovered : null) : (near[0] ?? null);
  const stills = new Set(near.filter(id => id !== player).slice(0, STILLS));
  let changed = false;
  for (const id of cards.keys()) {
    const slot: Slot = id === player ? 'player' : stills.has(id) ? 'still' : 'none';
    if (slots.get(id) !== slot) {
      slots.set(id, slot);
      changed = true;
    }
  }
  if (changed) notify();
};

/** At most once a frame, however often the list scrolls. */
const reassign = () => {
  if (!frame && panes && typeof window !== 'undefined') frame = requestAnimationFrame(assign);
};

const watch = () => {
  observer?.disconnect();
  observer = null;
  if (!panes || typeof IntersectionObserver === 'undefined') return;
  observer = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        const found = [...cards].find(([, card]) => card.el === entry.target);
        if (!found) continue;
        found[1].near = entry.isIntersecting;
        // out of view, a card whose read failed may try again when it comes back
        if (!entry.isIntersecting) resting.delete(found[0]);
      }
      reassign();
    },
    { root: pane, rootMargin: '100px 0px' },
  );
  for (const card of cards.values()) observer.observe(card.el);
};

/** The closest parent that scrolls: the list's pane. */
const scrollParent = (el: Element | null): Element | null => {
  for (let at = el?.parentElement; at; at = at.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(at).overflowY)) return at;
  }
  return null;
};

/** The list of cards: the pane it scrolls in decides what is in view and where its middle is. */
export function useLivePane(list: React.RefObject<Element | null>) {
  useEffect(() => {
    const el = scrollParent(list.current);
    panes++;
    pane = el;
    watch();
    const media = window.matchMedia(POINTER);
    el?.addEventListener('scroll', reassign, { passive: true });
    window.addEventListener('resize', reassign);
    media.addEventListener('change', reassign);
    return () => {
      el?.removeEventListener('scroll', reassign);
      window.removeEventListener('resize', reassign);
      media.removeEventListener('change', reassign);
      panes--;
      if (pane === el) pane = null;
      if (!panes) {
        // the last list left: nothing stays watched, waiting or hovered
        cancelAnimationFrame(frame);
        frame = 0;
        clearTimeout(hoverTimer);
        hoverNext = null;
        hovered = null;
      }
      watch();
    };
  }, [list]);
}

/** A card's frame: 'still', 'player' or 'none'. */
export function useLiveSlot(id: string, ref: React.RefObject<Element | null>): Slot {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    cards.set(id, { el, near: false });
    observer?.observe(el);
    return () => {
      observer?.unobserve(el);
      if (cards.get(id)?.el === el) {
        cards.delete(id);
        slots.delete(id);
        resting.delete(id);
        // a card taken away under a still pointer gets no pointerleave
        if (hovered === id) hovered = null;
        if (hoverNext === id) {
          clearTimeout(hoverTimer);
          hoverNext = null;
        }
      }
      reassign();
    };
  }, [id, ref]);
  return useSyncExternalStore(
    subscribe,
    () => slots.get(id) ?? 'none',
    () => 'none',
  );
}

/** The pointer came onto a card (or left it, with null): it plays once the pointer rests a moment. */
export const hoverCard = (id: string | null) => {
  clearTimeout(hoverTimer);
  hoverNext = id;
  if (id === null) {
    hovered = null;
    reassign();
    return;
  }
  hoverTimer = setTimeout(() => {
    hoverNext = null;
    hovered = id;
    reassign();
  }, 120);
};

/** The pointer left this card. */
export const leaveCard = (id: string) => {
  if (hovered === id || hovered === null) hoverCard(null);
};

/** A style that threw: it shows why, and draws no more on this page. */
export const failCard = (id: string, message: string) => {
  if (failures.has(id)) return;
  failures.set(id, message || 'It stopped with an error.');
  notify();
  reassign();
};

/** Why a card couldn't be drawn, or null. */
export const useCardFailure = (id: string): string | null =>
  useSyncExternalStore(
    subscribe,
    () => failures.get(id) ?? null,
    () => null,
  );

/* ---------- What is alive, for a check in the browser ---------- */

const alive = { stills: 0, players: 0 };

/** Counts a still or a player while it is on the page. */
export function useCountAlive(kind: 'stills' | 'players') {
  useEffect(() => {
    alive[kind]++;
    return () => {
      alive[kind]--;
    };
  }, [kind]);
}

/** How many stills and players are on the page right now. */
export const liveCounts = () => ({ ...alive });

/* ---------- Each style's sample lines ---------- */

const caches = new WeakMap<ProjectSource, ReturnType<typeof sampleCache>>();

/** A style's own sample lines (src/typokinetics/<id>/sample.json), read once a page load, checked; a failed read is read again on the next ask. */
export const sampleLines = (engine: ProjectSource, id: string): Promise<Line[]> => {
  let cache = caches.get(engine);
  if (!cache) {
    cache = sampleCache(async style => {
      const path = `src/typokinetics/${style}/sample.json`;
      return (await engine.readTexts([path]))[path] ?? undefined;
    });
    caches.set(engine, cache);
  }
  return cache.lines(id);
};

/** A sample that couldn't be read: the card goes back to its placeholder and gives its frame back, to try again once it has left the view and come back. */
const readFailed = (id: string) => {
  readFailures.set(id, (readFailures.get(id) ?? 0) + 1);
  resting.add(id);
  reassign();
};

/** A style's sample lines once `active` (null until then, and while they load). */
export function useSampleLines(engine: ProjectSource | null, id: string, active: boolean): Line[] | null {
  const [read, setRead] = useState<{ id: string; lines: Line[] } | null>(null);
  useEffect(() => {
    if (!active || !engine || read?.id === id) return;
    let live = true;
    sampleLines(engine, id).then(
      lines => live && setRead({ id, lines }),
      () => readFailed(id),
    );
    return () => {
      live = false;
    };
  }, [engine, id, active, read?.id]);
  return read?.id === id ? read.lines : null;
}
