import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMediaFailure, withoutLinks } from './media-error';

/* A player error while a Library song plays: its signed links never shown. Invented addresses only. */

const SIGNED = 'https://storage.invalid/spaces/abc/0f0f?X-Amz-Signature=deadbeef&X-Amz-Expires=3600';

test('withoutLinks takes every https address out of a message', () => {
  assert.equal(withoutLinks(`Cannot render audio "${SIGNED}": Network error while fetching the audio`), 'Cannot render audio "(a link)": Network error while fetching the audio');
  assert.equal(withoutLinks(`Network error fetching ${SIGNED}. See http://example.invalid/x`), 'Network error fetching (a link). See (a link)');
  assert.equal(withoutLinks('size is not a number'), 'size is not a number');
});

test("isMediaFailure: a message naming the song's own link, or the media package's load errors; never a style's own error", () => {
  assert.equal(isMediaFailure(`Something about ${SIGNED}`, [SIGNED, null]), true);
  assert.equal(isMediaFailure('Cannot render audio "https://other.invalid/a.mp3": The audio could not be decoded by the browser.', [SIGNED]), true);
  assert.equal(isMediaFailure('Network error fetching https://other.invalid/a.mp3.', []), true);
  assert.equal(isMediaFailure('Cannot decode https://other.invalid/a.mp3.', []), true);
  assert.equal(isMediaFailure('Unknown container format https://other.invalid/a.png.', []), true);
  assert.equal(isMediaFailure('Error loading image with src: https://other.invalid/a.png', []), true);
  assert.equal(isMediaFailure("Cannot read properties of undefined (reading 'size')", [SIGNED]), false);
  assert.equal(isMediaFailure('', [null]), false);
});
