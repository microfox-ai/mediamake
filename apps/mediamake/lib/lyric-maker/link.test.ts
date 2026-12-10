import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkedProject, linkedStyle, linkWith } from './link';

const none = { filters: {}, style: null, project: null };

test('every key the page does not own survives, in its order', () => {
  const search = '?utm_x=1&look=me%2Fdark&s=abc&at=12.5&path=%2Ftmp%2Fsongs&song=aim&engine=site';
  assert.equal(linkWith(search, none), 'utm_x=1&look=me%2Fdark&s=abc&at=12.5&path=%2Ftmp%2Fsongs&song=aim&engine=site');
  assert.equal(linkWith(search, { ...none, style: 'kinetic' }), 'utm_x=1&look=me%2Fdark&s=abc&at=12.5&path=%2Ftmp%2Fsongs&song=aim&engine=site&style=kinetic');
});

test('an owned key is replaced', () => {
  assert.equal(linkWith('style=kinetic&at=3&project=old', { filters: { q: 'chant' }, style: 'balloon-letters', project: 'ishida-aim' }), 'at=3&q=chant&style=balloon-letters&project=ishida-aim');
});

test('an owned key whose value is now empty is dropped', () => {
  assert.equal(linkWith('q=chant&style=kinetic&unit=word&star=type&mix=1&at=3', { filters: { q: '' }, style: '', project: null }), 'at=3');
});

test('a t.<group> key no longer set is dropped, one still set is kept', () => {
  assert.equal(linkWith('t.enter=pop&t.exit=fall&song=a', { filters: { traits: { exit: ['fall'] } }, style: null, project: null }), 'song=a&t.exit=fall');
  assert.equal(linkWith('', none), '');
});

test('a link\'s project is kept only as one plain folder name', () => {
  for (const ok of ['paper-rain', 'blue_sky.2', 'నీలి-ఆకాశం', 'a'.repeat(80)]) assert.equal(linkedProject(ok), ok);
  for (const bad of ['paper rain', 'rain;rm', 'a/b', '..', 'a..b', '.hidden', 'rain\nnext', 'rain\tnext', 'a'.repeat(81), '', null]) assert.equal(linkedProject(bad), null, String(bad));
});

test('a link\'s style is kept only as a style id', () => {
  assert.equal(linkedStyle('balloon-letters'), 'balloon-letters');
  for (const bad of ['Balloon', 'a b', 'a/b', 'a.b', '-lead', 'kinetic: then run this', '', null]) assert.equal(linkedStyle(bad), null, String(bad));
});
