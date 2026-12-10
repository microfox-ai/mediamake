import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardDuration, stillFrame } from './card-frames';
import type { Line } from './transcript';

const line = (id: string, start: number, end: number, words: [string, number, number][]): Line => ({
  id,
  text: words.map(([text]) => text).join(' '),
  start,
  end,
  words: words.map(([text, s, e]) => ({ text, start: s, end: e })),
});

const lines: Line[] = [
  line('s-0', 0, 2.34, [
    ['Lanterns', 0, 0.42],
    ['climb', 0.48, 0.9],
    ['wall', 1.92, 2.34],
  ]),
  line('s-1', 2.8, 5.14, [
    ['every', 2.8, 3.22],
    ['spark', 4.72, 5.14],
  ]),
];

test('cardDuration: the last line ends, then half a second more, in frames', () => {
  assert.equal(cardDuration(lines, 30), Math.round((5.14 + 0.5) * 30));
});

test('cardDuration: no lines is one frame', () => {
  assert.equal(cardDuration([], 30), 1);
});

test('stillFrame: the first line whole, its last word landed (its end plus 0.15 s)', () => {
  assert.equal(stillFrame(lines, 30), Math.round((2.34 + 0.15) * 30));
});

test("stillFrame: a line with no words is whole at the line's end", () => {
  assert.equal(stillFrame([line('s-0', 0, 1.5, [])], 30), 45);
});

test('stillFrame: never past the last frame', () => {
  const short = [line('s-0', 0, 0.2, [['hi', 0, 0.2]])];
  // 0.7 s → 21 frames, so the last is 20; the still would be at 0.35 s → frame 11
  assert.equal(stillFrame(short, 30), 11);
  assert.equal(stillFrame([line('s-0', 0, 1, [['hi', 0, 9]])], 30), cardDuration([line('s-0', 0, 1, [])], 30) - 1);
});

test('stillFrame: no lines is frame 0', () => {
  assert.equal(stillFrame([], 30), 0);
});
