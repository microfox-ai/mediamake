'use client';

import { useEffect, useRef, useState } from 'react';

/*
 * Small things the plain previews (layouts, font specimens) share: a text's real width in a loaded
 * font, a looping clock, whether a card is in view, and whether the person asked for less motion.
 */

export type MeasuredFont = { stack: string; weight: number; italic?: boolean };

let context: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();

/** A text's width in a font at a size, in pixels (measured once at 100 px; a width grows in step with the size). */
export const textWidth = (text: string, size: number, font: MeasuredFont): number => {
  const key = `${font.italic ? 'i' : 'n'}|${font.weight}|${font.stack}|${text}`;
  let at100 = widths.get(key);
  if (at100 === undefined) {
    if (context === undefined) context = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    if (!context) return text.length * size * 0.55;
    context.font = `${font.italic ? 'italic ' : ''}${font.weight} 100px ${font.stack}`;
    at100 = context.measureText(text).width;
    if (widths.size > 5000) widths.clear();
    widths.set(key, at100);
  }
  return (at100 * size) / 100;
};

/** Seconds into a loop of `duration`, stepping 20 times a second while `running`; `rest` when it is not. */
export function usePlayhead(duration: number, running: boolean, rest: number): number {
  const [t, setT] = useState(rest);
  useEffect(() => {
    if (!running || duration <= 0) {
      setT(rest);
      return;
    }
    let frame = 0;
    let last = -1;
    const began = performance.now();
    const tick = (now: number) => {
      const step = Math.floor((((now - began) / 1000) % duration) * 20) / 20;
      if (step !== last) {
        last = step;
        setT(step);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [duration, running, rest]);
  return t;
}

/** Whether the element is on screen (true where the browser can't say). */
export function useInView<E extends Element>(): [React.RefObject<E | null>, boolean] {
  const ref = useRef<E>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(entries => setInView(entries.some(entry => entry.isIntersecting)), { rootMargin: '60px 0px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, inView];
}

/** Whether the person asked their system for less motion: then a preview plays only under the pointer. */
export function useLessMotion(): boolean {
  const [less, setLess] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setLess(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return less;
}
