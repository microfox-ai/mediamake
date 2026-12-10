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

test("isMediaFailure: a message naming the song's own link, or the player's sound or video load errors", () => {
  const PICTURE = 'https://storage.invalid/spaces/abc/a1a1?X-Amz-Signature=cafe';
  assert.equal(isMediaFailure(`Something about ${SIGNED}`, [SIGNED, null]), true);
  assert.equal(isMediaFailure(`Error loading image with src: ${PICTURE}`, [SIGNED, PICTURE]), true);
  assert.equal(isMediaFailure(`Cannot decode ${SIGNED}.`, [SIGNED]), true);
  assert.equal(isMediaFailure('Cannot decode audio from https://other.invalid/a.mp3', [SIGNED]), true);
  assert.equal(isMediaFailure('Cannot render audio "https://other.invalid/a.mp3": The audio could not be decoded by the browser.', [SIGNED]), true);
  assert.equal(isMediaFailure('Cannot render video "https://other.invalid/a.mp4": Network error while fetching the video (possibly CORS)', [SIGNED]), true);
});

test("isMediaFailure: a style's own failure stays the style's, its own broken picture included", () => {
  const PICTURE = 'https://storage.invalid/spaces/abc/a1a1?X-Amz-Signature=cafe';
  assert.equal(isMediaFailure('Cannot render the scene', [SIGNED, PICTURE]), false);
  assert.equal(isMediaFailure('Cannot decode the options', [SIGNED, PICTURE]), false);
  assert.equal(isMediaFailure('Error loading image with src: https://other.invalid/style-texture.png', [SIGNED, PICTURE]), false);
  assert.equal(isMediaFailure('Network error fetching https://other.invalid/texture.png.', [SIGNED, PICTURE]), false);
  assert.equal(isMediaFailure('Unknown container format https://other.invalid/a.png.', [SIGNED, PICTURE]), false);
  assert.equal(isMediaFailure("Cannot read properties of undefined (reading 'size')", [SIGNED, PICTURE]), false);
  assert.equal(isMediaFailure('', [null]), false);
});
