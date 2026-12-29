import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { applyBrandKitPatch, assetKindOf, brandMarks, BrandKitError, configMimeOf, inConfigFolder, isKitAsset, planKitUpload, primaryLogo, secretsIn, summarizeBrandKit, textRoleOf, type BrandKit } from './index';

const url = (path: string) => `https://cdn.test/kit/${path}`;
const asset = (path: string) => ({ path, url: url(path) });

/** A kit like Omkara Swar's: a backup wordmark sorts before the real logo. */
const kit = (): BrandKit =>
  applyBrandKitPatch(null, {
    name: 'Omkara Swar',
    assets: [
      asset('logo/backup/omkara-wordmark-rozha.svg'),
      asset('logo/omkara-logo.svg'),
      asset('logo/omkara-mark.png'),
      asset('logo/animated/omkara-logo.webm'),
      asset('youtube/profile-picture.png'),
    ],
  });

describe('main logo', () => {
  it('without a choice, picks a still logo that is not a spare version', () => {
    assert.equal(primaryLogo(kit()), url('logo/omkara-logo.svg'));
  });

  it('a chosen logo (by path or URL) is the one shown, on the project list too', () => {
    const byPath = applyBrandKitPatch(kit(), { logo: './logo/omkara-mark.png' });
    assert.equal(byPath.logo, 'logo/omkara-mark.png');
    assert.equal(primaryLogo(byPath), url('logo/omkara-mark.png'));
    assert.equal(summarizeBrandKit(byPath)?.logo, url('logo/omkara-mark.png'));

    const byUrl = applyBrandKitPatch(kit(), { logo: url('youtube/profile-picture.png') });
    assert.equal(byUrl.logo, 'youtube/profile-picture.png');
  });

  it('refuses a logo that is not an image in the kit', () => {
    assert.throws(() => applyBrandKitPatch(kit(), { logo: 'logo/missing.svg' }), BrandKitError);
    assert.throws(() => applyBrandKitPatch(kit(), { logo: 'logo/animated/omkara-logo.webm' }), BrandKitError);
  });

  it('may name a file uploaded in the same save', () => {
    const saved = applyBrandKitPatch(null, { assets: [asset('logo/new.svg')], logo: 'logo/new.svg' });
    assert.equal(saved.logo, 'logo/new.svg');
  });

  it('stays through other edits; null or removing its file goes back to the automatic pick', () => {
    const chosen = applyBrandKitPatch(kit(), { logo: 'logo/omkara-mark.png' });
    assert.equal(applyBrandKitPatch(chosen, { name: 'Omkara' }).logo, 'logo/omkara-mark.png');
    assert.equal(applyBrandKitPatch(chosen, { logo: null }).logo, undefined);
    const removed = applyBrandKitPatch(chosen, { removeAssets: ['logo/omkara-mark.png'] });
    assert.equal(removed.logo, undefined);
    assert.equal(primaryLogo(removed), url('logo/omkara-logo.svg'));
  });
});

describe('planKitUpload', () => {
  const file = (path: string, body = '') => ({ path, size: body.length || 10, readText: async () => body });

  it("reads brand.json's logo when that image is going up", async () => {
    const plan = await planKitUpload([
      file('brand.json', JSON.stringify({ name: 'Get into Zone', logo: 'logo/get-into-zone-fist.png' })),
      file('logo/get-into-zone-fist.png'),
    ]);
    assert.equal(plan.patch.logo, 'logo/get-into-zone-fist.png');
  });

  it("leaves brand.json's logo out (with a note) when its image isn't in the upload", async () => {
    const plan = await planKitUpload([file('brand.json', JSON.stringify({ logo: 'graphics/fist.png' })), file('graphics/fist.png'), file('logo/a.svg')]);
    assert.equal(plan.patch.logo, undefined);
    assert.ok(plan.skipped.some(s => s.path === 'graphics/fist.png' && /brand\.json's logo/.test(s.reason)));
  });
});

describe('the config/ folder', () => {
  const file = (path: string, body = '') => ({ path, size: body.length || 10, readText: async () => body });

  it('takes every file, whatever its type, at any depth under it', () => {
    for (const path of ['config/voices.json', 'config/colors.css', 'config/scripts/writing-guide.md', 'config/notes.txt', 'Config/tone.yaml', './config/prompt.xyz']) {
      assert.equal(isKitAsset(path), true, path);
      assert.equal(assetKindOf(path), 'config', path);
    }
  });

  it('is the top-level folder only, and never a hidden file', () => {
    for (const path of ['colors.css', 'voice/voices.json', 'logo/config/a.json', 'config', 'config/.env', 'config/.secret/key.json']) {
      assert.equal(inConfigFolder(path), false, path);
    }
    assert.equal(isKitAsset('colors.css'), false);
    assert.equal(isKitAsset('config/.env'), false);
  });

  it('keeps a file as a file: a field name in config/ fills no field', async () => {
    assert.equal(textRoleOf('config/colors.json'), null);
    assert.equal(textRoleOf('colors.json'), 'colors');
    const plan = await planKitUpload([
      file('colors.json', JSON.stringify({ night: '#050918' })),
      file('config/colors.json', JSON.stringify({ other: '#ffffff' })),
      file('config/voices.json', JSON.stringify({ show_voice: { name: 'mike' } })),
      file('config/colors.css', ':root { --night: #050918; }'),
      file('config/scripts/writing-guide.md', '# How a script is written'),
      file('colors.css', ':root {}'),
    ]);
    assert.deepEqual(plan.patch.colors, { night: '#050918' });
    assert.deepEqual(
      plan.upload.map(f => f.path),
      ['config/colors.json', 'config/voices.json', 'config/colors.css', 'config/scripts/writing-guide.md'],
    );
    assert.deepEqual(plan.skipped, [{ path: 'colors.css', reason: 'not an image, video, audio or font file, and not in config/' }]);
  });

  it('leaves out a config file that holds what looks like a key, and says what was found, never the value', async () => {
    const key = `sk_${'a1b2c3d4'.repeat(6)}`;
    const plan = await planKitUpload([
      file('config/voices.json', JSON.stringify({ show_voice: { elevenlabs_voice_id: 'WyscUDDs9ZWbMjTYd7By' } })),
      file('config/keys.json', JSON.stringify({ elevenlabs: key })),
      file('config/login.yaml', "password: 'hunter22'"),
    ]);
    assert.deepEqual(plan.upload.map(f => f.path), ['config/voices.json']);
    assert.equal(plan.skipped.length, 2);
    for (const s of plan.skipped) {
      assert.match(s.reason, /^holds 1 (thing that looks like a key or a token|password or key field): /);
      assert.ok(!s.reason.includes(key) && !s.reason.includes('hunter22'));
    }
    assert.equal(secretsIn('A voice id like WyscUDDs9ZWbMjTYd7By and a hex colour #050918 are not keys.'), null);
  });

  it('stores a page or a script as plain text, and never lets a config picture stand for the brand', () => {
    assert.equal(configMimeOf('config/preview.html'), 'text/plain');
    assert.equal(configMimeOf('config/mark.svg'), 'text/plain');
    assert.equal(configMimeOf('config/voices.json'), 'application/json');
    assert.equal(configMimeOf('config/colors.css'), 'text/css');
    assert.equal(configMimeOf('config/guide.md'), 'text/markdown');

    const saved = applyBrandKitPatch(null, {
      assets: [
        { path: 'config/reference.png', url: url('config/reference.png'), kind: 'logo', mimeType: 'text/html' },
        { path: 'config/preview.html', url: url('config/preview.html'), mimeType: 'text/html' },
        { path: 'logo/a.png', url: url('logo/a.png'), kind: 'config' },
      ],
    });
    const byPath = Object.fromEntries(saved.assets.map(a => [a.path, a]));
    assert.equal(byPath['config/reference.png'].kind, 'config');
    assert.equal(byPath['config/preview.html'].mimeType, 'text/plain');
    assert.equal(byPath['logo/a.png'].kind, 'logo');
    assert.equal(primaryLogo(saved), url('logo/a.png'));
    assert.equal(primaryLogo(applyBrandKitPatch(null, { assets: [asset('config/reference.png')] })), undefined);
  });
});

describe("a space's logo, favicon and banner", () => {
  it('are read from the kit as it was uploaded', () => {
    const full = applyBrandKitPatch(kit(), {
      assets: [asset('favicon/favicon.ico'), asset('favicon/icon-192.png'), asset('favicon/favicon.svg'), asset('youtube/banner.png'), asset('youtube/backup/banner-old.png'), asset('youtube/watermark.png')],
    });
    assert.deepEqual(brandMarks(full), { logo: url('logo/omkara-logo.svg'), favicon: url('favicon/favicon.svg'), banner: url('youtube/banner.png') });
    assert.equal(summarizeBrandKit(full)?.favicon, url('favicon/favicon.svg'));
    assert.equal(summarizeBrandKit(full)?.banner, url('youtube/banner.png'));
  });

  it('leave out what the kit does not have, and follow a new upload', () => {
    assert.deepEqual(brandMarks(kit()), { logo: url('logo/omkara-logo.svg') });
    assert.equal(brandMarks(null), undefined);
    assert.equal(brandMarks(applyBrandKitPatch(null, { assets: [asset('intros/intro-1.mp4')] })), undefined);
    const later = applyBrandKitPatch(kit(), { assets: [asset('favicon/icon-192.png')] });
    assert.equal(brandMarks(later)?.favicon, url('favicon/icon-192.png'));
  });
});
