import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PICTURE_MAX_BYTES, markOf, pictureFileProblem, pictureSource, spaceMarks } from './picture';

const PROJECT = '6742a1b2c3d4e5f601234567';
const OTHER = '6742a1b2c3d4e5f601234568';
const BASE = 'https://cdn.example.com/';
const space = {
  projectId: PROJECT,
  storageBase: BASE,
  kitAssets: [
    { path: 'logo/logo.svg', url: `${BASE}mediamake/asha/brand-kits/${PROJECT}/logo/1-logo.svg` },
    { path: 'intros/intro.mp4', url: `${BASE}mediamake/asha/brand-kits/${PROJECT}/intros/1-intro.mp4` },
  ],
};

describe("a space's picture", () => {
  it('is an image of its brand kit, of its media, or one uploaded for it', () => {
    assert.equal(pictureSource(space.kitAssets[0].url, space), 'brand');
    assert.equal(pictureSource(`${BASE}mediamake/asha/projects/${PROJECT}/media/1-cover.jpg`, space), 'media');
    assert.equal(pictureSource(`${BASE}mediamake/meera/projects/${PROJECT}/picture/1-picture.png`, space), 'upload');
  });

  it('is never a video, another space’s file or a link from elsewhere', () => {
    assert.equal(pictureSource(space.kitAssets[1].url, space), null);
    assert.equal(pictureSource(`${BASE}mediamake/asha/projects/${PROJECT}/media/1-song.mp3`, space), null);
    assert.equal(pictureSource(`${BASE}mediamake/asha/projects/${OTHER}/media/1-cover.jpg`, space), null);
    assert.equal(pictureSource(`https://evil.example.com/mediamake/asha/projects/${PROJECT}/media/1-cover.jpg`, space), null);
    assert.equal(pictureSource(`javascript:alert(1)//projects/${PROJECT}/media/x.jpg`, space), null);
    assert.equal(pictureSource(`${BASE}mediamake/asha/projects/${PROJECT}/media/1-cover.jpg`, { ...space, storageBase: '' }), null);
    assert.equal(pictureSource(undefined, space), null);
    assert.equal(pictureSource('', space), null);
  });

  it('is uploaded as a PNG, JPG, WebP or GIF of 5 MB at most', () => {
    assert.equal(pictureFileProblem({ type: 'image/png', size: 1200 }), null);
    assert.equal(pictureFileProblem({ type: 'image/webp', size: PICTURE_MAX_BYTES }), null);
    assert.match(pictureFileProblem({ type: 'image/svg+xml', size: 1200 })!, /PNG/);
    assert.match(pictureFileProblem({ type: 'video/mp4', size: 1200 })!, /PNG/);
    assert.match(pictureFileProblem({ type: 'image/png', size: PICTURE_MAX_BYTES + 1 })!, /5 MB/);
    assert.match(pictureFileProblem({ type: 'image/png', size: 0 })!, /empty/);
  });

  it('shows before the brand kit’s favicon and logo', () => {
    assert.equal(markOf(spaceMarks({ logo: 'logo', favicon: 'fav' }, 'pic')), 'pic');
    assert.equal(markOf(spaceMarks({ logo: 'logo', favicon: 'fav' }, undefined)), 'fav');
    assert.equal(markOf(spaceMarks(undefined, 'pic')), 'pic');
    assert.equal(spaceMarks(undefined, undefined), undefined);
    assert.equal(markOf({ logo: 'logo' }), 'logo');
  });
});
