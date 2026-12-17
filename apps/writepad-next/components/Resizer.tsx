'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

/** A panel width the person can drag, remembered on this device. */
export function usePanelWidth(key: string, initial: number, min: number, max: number) {
  const [w, setW] = useState(initial);
  useEffect(() => { try { const v = Number(localStorage.getItem(key)); if (v >= min && v <= max) setW(v); } catch { /* ignore */ } }, [key, min, max]);
  const set = useCallback((v: number, persist = true) => {
    const c = Math.round(Math.min(max, Math.max(min, v))); setW(c);
    if (persist) try { localStorage.setItem(key, String(c)); } catch { /* ignore */ }
  }, [key, min, max]);
  return [w, set, initial] as const;
}

/**
 * The thin divider between two panels: drag it, or focus it and use the arrow keys; double-click puts it back.
 * `side` says which panel it resizes: "left" grows when dragged right, "right" grows when dragged left.
 */
export function Resizer({ side, width, set, min, max, initial, label }: { side: 'left' | 'right'; width: number; set: (v: number, persist?: boolean) => void; min: number; max: number; initial: number; label: string }) {
  const [active, setActive] = useState(false);
  const start = useRef<{ x: number; w: number } | null>(null);
  const sign = side === 'left' ? 1 : -1;
  return (
    <div role="separator" aria-orientation="vertical" aria-label={label} aria-valuenow={width} aria-valuemin={min} aria-valuemax={max} tabIndex={0} data-active={active} data-testid={`resizer-${side}`}
      className="wp-resizer max-lg:hidden"
      onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); start.current = { x: e.clientX, w: width }; setActive(true); document.body.style.userSelect = 'none'; }}
      onPointerMove={(e) => { if (start.current) set(start.current.w + sign * (e.clientX - start.current.x), false); }}
      onPointerUp={(e) => { if (!start.current) return; set(start.current.w + sign * (e.clientX - start.current.x)); start.current = null; setActive(false); document.body.style.userSelect = ''; }}
      onKeyDown={(e) => { const d = e.shiftKey ? 48 : 16; if (e.key === 'ArrowLeft') { e.preventDefault(); set(width - sign * d); } else if (e.key === 'ArrowRight') { e.preventDefault(); set(width + sign * d); } else if (e.key === 'Home') { e.preventDefault(); set(min); } else if (e.key === 'End') { e.preventDefault(); set(max); } }}
      onDoubleClick={() => set(initial)} title="Drag to resize, double-click to reset" />
  );
}
