/**
 * The frames a style card plays from its sample lines: how long it runs, and the one frame its still
 * shows (the first line whole on screen).
 */
import type { Line } from './transcript';

/** A card plays to the end of its last line, then half a second more. */
const TAIL = 0.5;
/** The still waits this long after the first line's last word ends, so the word has landed. */
const LANDED = 0.15;

/** How many frames a card's sample plays: at least 1. */
export const cardDuration = (lines: Line[], fps: number): number => {
  if (!lines.length) return 1;
  const end = Math.max(...lines.map(l => l.end));
  return Math.max(1, Math.round((end + TAIL) * fps));
};

/** The frame a card's still shows: the first line's last word landed (or the line's end, when it has no words), never past the last frame. */
export const stillFrame = (lines: Line[], fps: number): number => {
  const first = lines[0];
  if (!first) return 0;
  const last = first.words[first.words.length - 1];
  const at = last ? last.end + LANDED : first.end;
  return Math.max(0, Math.min(Math.round(at * fps), cardDuration(lines, fps) - 1));
};
