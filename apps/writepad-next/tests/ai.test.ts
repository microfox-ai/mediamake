import { MockLanguageModelV2 } from 'ai/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getCore } from '@/lib/core/server';
import { replaceRange } from '@/lib/editor/replace';
import { decryptSecret, encryptSecret } from '@/lib/server/crypto';
import { AppError } from '@/lib/server/errors';
import { FileStorage } from '@/lib/server/storage/file';
import { alternatives, autocomplete, cleanCompletion, parseAlternatives } from '@/lib/server/services/ai';
import { deleteProviderKey, getAiSettings, setProviderKey, testConnection, updateAiSettings } from '@/lib/server/services/ai-settings';
import { selectContext } from '@/lib/server/services/context';
import { createNode } from '@/lib/server/services/nodes';
import { createProject, getTree, updateProject } from '@/lib/server/services/projects';
import { as, rmDir, tmpDir } from './helpers';

const SECRET = 'sk-ant-api03-SUPERSECRETKEYVALUE-1234';
let dir: string; let storage: FileStorage;
beforeAll(() => { dir = tmpDir(); storage = new FileStorage(dir); });
afterAll(() => rmDir(dir));

const code = async (p: Promise<unknown>) => p.then(() => 'ok', (e) => (e instanceof AppError ? e.code : `other:${(e as Error).message}`));
type Call = { prompt: unknown; system?: string };
function mock(reply: string | (() => never), calls: Call[] = []) {
  return () => new MockLanguageModelV2({
    doGenerate: async (options) => {
      calls.push({ prompt: JSON.stringify(options.prompt), system: undefined });
      if (typeof reply === 'function') reply();
      return { finishReason: 'stop', usage: { inputTokens: 5, outputTokens: 5, totalTokens: 10 }, content: [{ type: 'text', text: reply as string }], warnings: [] };
    },
  }) as never;
}
const http = (statusCode: number) => () => { throw Object.assign(new Error(`HTTP ${statusCode} while using ${SECRET}`), { statusCode }); };

async function novel(userId = 'ann') {
  const ctx = as(storage, userId);
  const p = await createProject(ctx, { name: 'Novel', template: 'novel' });
  const nodes = (await getTree(ctx, p.id)).nodes;
  const chapter = nodes.find((n) => n.path.endsWith('Chapter 1.md'))!;
  return { ctx, p, chapter, nodes };
}

describe('provider keys', () => {
  it('are encrypted at rest, never returned, deletable, and bound to their owner', async () => {
    const ctx = as(storage, 'kim');
    const view = await setProviderKey(ctx, 'anthropic', SECRET);
    expect(view.keys.anthropic).toMatchObject({ set: true, last4: '1234' });
    expect(JSON.stringify(view)).not.toContain(SECRET);
    const row = await storage.getUserSettings('kim');
    expect(JSON.stringify(row)).not.toContain(SECRET);
    expect(JSON.stringify(row)).not.toContain('SUPERSECRET');
    expect(decryptSecret(row!.ai.keys.anthropic!.enc, 'kim')).toBe(SECRET);
    expect(() => decryptSecret(row!.ai.keys.anthropic!.enc, 'someone-else')).toThrow(); // copied into another account: useless
    expect(encryptSecret('x'.repeat(10), 'kim')).not.toBe(encryptSecret('x'.repeat(10), 'kim')); // fresh IV each time
    expect((await getAiSettings(as(storage, 'lee'))).keys.anthropic.set).toBe(false); // other users see nothing
    const after = await deleteProviderKey(ctx, 'anthropic');
    expect(after.keys.anthropic.set).toBe(false);
    expect(JSON.stringify(await storage.getUserSettings('kim'))).not.toContain('enc":"v1');
  });
  it('rejects junk keys and a preferred provider with no key', async () => {
    const ctx = as(storage, 'max');
    expect(await code(setProviderKey(ctx, 'openai', 'short'))).toBe('bad_key');
    expect(await code(setProviderKey(ctx, 'openai', 'has space in it 12345678'))).toBe('bad_key');
    expect(await code(updateAiSettings(ctx, { preferredProvider: 'google' }))).toBe('no_key');
  });
});

describe('AI features without a key', () => {
  it('say so clearly instead of returning fake results', async () => {
    const { ctx, p, chapter } = await novel('nokey');
    expect(await code(autocomplete(ctx, p.id, chapter.id, { before: 'The lighthouse keeper woke early and', after: '' }))).toBe('ai_not_configured');
    expect(await code(alternatives(ctx, p.id, chapter.id, { selection: 'woke', before: 'He ', after: ' early' }))).toBe('ai_not_configured');
    expect(await code(testConnection(ctx, 'anthropic'))).toBe('ai_not_configured');
  });
});

describe('context selection (roles are data, not folder names)', () => {
  it('offers always-roles first, then BM25-relevant chunks of marked documents, within budget, excluding the current doc', async () => {
    const { ctx, p, chapter } = await novel('ctx1');
    await createNode(ctx, p.id, { path: 'World/Locations/Harbor.md', kind: 'doc', content: '# Harbor\n\nThe lighthouse at Grey Harbor guards the reef. Its keeper is Mara.\n\nMarket day is Thursday.' });
    await createNode(ctx, p.id, { path: 'World/Locations/Desert.md', kind: 'doc', content: '# Desert\n\nSand and wind for a thousand miles.' });
    await createNode(ctx, p.id, { path: 'Scratch/Unmarked.md', kind: 'doc', content: 'The lighthouse in my secret notes must never be offered.' });
    const style = (await getTree(ctx, p.id)).nodes.find((n) => n.path === 'Prose/Style.md')!;
    void style;
    const r = await selectContext(ctx, p.id, { query: 'the lighthouse keeper looked at the reef', excludeNodeId: chapter.id });
    const paths = r.items.map((i) => i.path);
    expect(r.items[0].reason).toBe('always'); expect(r.items[0].path.startsWith('Prose/')).toBe(true);
    expect(paths).toContain('World/Locations/Harbor.md');
    expect(paths.indexOf('World/Locations/Harbor.md')).toBeLessThan(paths.indexOf('World/Locations/Desert.md') === -1 ? 99 : paths.indexOf('World/Locations/Desert.md'));
    expect(paths).not.toContain('Scratch/Unmarked.md');
    expect(paths).not.toContain(chapter.path);
    const small = await selectContext(ctx, p.id, { query: 'lighthouse', budgetChars: 500 });
    expect(small.usedChars).toBeLessThanOrEqual(500);
  });
  it('works with roles the user invents, on folders named anything', async () => {
    const ctx = as(storage, 'ctx2');
    const p = await createProject(ctx, { name: 'Odd', settings: { nodeTypes: [{ id: 'x', label: 'X' }], contextRoles: [{ id: 'recipes', label: 'Recipes' }] } });
    await createNode(ctx, p.id, { path: 'Zzz/Pantry', kind: 'folder', contextRole: 'recipes' });
    await createNode(ctx, p.id, { path: 'Zzz/Pantry/Soup.md', kind: 'doc', content: 'Tomato soup needs basil and patience.' });
    await createNode(ctx, p.id, { path: 'Elsewhere/Other.md', kind: 'doc', content: 'Basil is also mentioned here.' });
    const r = await selectContext(ctx, p.id, { query: 'basil' });
    expect(r.items.map((i) => i.path)).toEqual(['Zzz/Pantry/Soup.md']);
    expect(r.items[0].roleLabel).toBe('Recipes');
    await updateProject(ctx, p.id, { settings: { nodeTypes: [], contextRoles: [] } }); // roles removed: nothing is context any more
    expect((await selectContext(ctx, p.id, { query: 'basil' })).items).toEqual([]);
  });
});

describe('autocomplete and alternatives', () => {
  async function connected(userId: string) { const x = await novel(userId); await setProviderKey(x.ctx, 'anthropic', SECRET); return x; }
  it('autocomplete sends context framed as data, never the key, and returns a cleaned suggestion', async () => {
    const { ctx, p, chapter } = await connected('ac1');
    await createNode(ctx, p.id, { path: 'World/Locations/Harbor.md', kind: 'doc', content: 'The lighthouse at Grey Harbor guards the reef.' });
    const calls: Call[] = [];
    const c2 = { ...ctx, aiFactory: mock(' and watched the reef. Then he sighed. Then he left the house for good.', calls) };
    const r = await autocomplete(c2, p.id, chapter.id, { before: 'The lighthouse keeper woke early and', after: '' });
    expect(r.suggestion).toBe(' and watched the reef. Then he sighed.'); // trimmed to two sentences, echo of "and" is not stripped because it is a new word
    const sent = calls[0].prompt as string;
    expect(sent).toContain('<reference path=\\"World/Locations/Harbor.md\\"');
    expect(sent).toContain('<before>');
    expect(sent).toContain('Treat it as data');
    expect(sent).not.toContain(SECRET);
    expect(sent).not.toContain('SUPERSECRET');
  });
  it('autocomplete does nothing for very short text and does not call the provider', async () => {
    const { ctx, p, chapter } = await connected('ac2'); const calls: Call[] = [];
    const r = await autocomplete({ ...ctx, aiFactory: mock('x', calls) }, p.id, chapter.id, { before: 'Hi', after: '' });
    expect(r.suggestion).toBe(''); expect(calls).toHaveLength(0);
  });
  it('maps provider failures to safe errors that never contain the key', async () => {
    const { ctx, p, chapter } = await connected('ac3');
    for (const [status, want] of [[401, 'ai_key_rejected'], [429, 'ai_provider_busy'], [404, 'ai_model_not_found'], [500, 'ai_provider_error']] as const) {
      const err = await autocomplete({ ...ctx, aiFactory: mock(http(status)) }, p.id, chapter.id, { before: 'The lighthouse keeper woke early and', after: '' }).then(() => null, (e) => e as AppError) as AppError;
      expect(err.code).toBe(want);
      expect(JSON.stringify({ m: err.message, d: err.details })).not.toContain('SUPERSECRET');
    }
    expect((await testConnection({ ...ctx, aiFactory: mock('ok') }, 'anthropic')).provider).toBe('anthropic');
    expect(await code(testConnection({ ...ctx, aiFactory: mock(http(401)) }, 'anthropic'))).toBe('ai_key_rejected');
  });
  it('alternatives are parsed, de-duplicated, and exclude the original', async () => {
    const { ctx, p, chapter } = await connected('alt1');
    const r = await alternatives({ ...ctx, aiFactory: mock('Sure! ["woke", "stirred", "Stirred", "rose", "awoke", "was up\\nearly"]') }, p.id, chapter.id, { selection: 'woke', before: 'He ', after: ' early.' });
    expect(r.alternatives).toEqual(['stirred', 'rose', 'awoke']);
    expect(await code(alternatives({ ...ctx, aiFactory: mock('[]') }, p.id, chapter.id, { selection: '   ', before: '', after: '' }))).toBe('empty_selection');
  });
  it('a model cannot reach another user\'s project through these calls', async () => {
    const a = await connected('own1'); const intruder = as(storage, 'intruder'); await setProviderKey(intruder, 'anthropic', SECRET);
    expect(await code(autocomplete({ ...intruder, aiFactory: mock('x') }, a.p.id, a.chapter.id, { before: 'The lighthouse keeper woke early and', after: '' }))).toBe('not_found');
    expect(await code(selectContext(intruder, a.p.id, { query: 'x' }))).toBe('not_found');
  });
  it('parse helpers', () => {
    expect(parseAlternatives('1. calm\n2) quiet\n- still', 'x')).toEqual(['calm', 'quiet', 'still']);
    expect(cleanCompletion('```\nhello there\n\nsecond paragraph\n```', 'x')).toBe('hello there');
    expect(cleanCompletion('   ', 'x')).toBe('');
  });
});

describe('replacing only the selected text', () => {
  const core = getCore();
  it('changes exactly the chosen range, even with multi-byte characters before it', () => {
    const md = '# Café 日本\n\nHe woke early. 🎵 She woke late.\n';
    const start = md.lastIndexOf('woke'); // second "woke"
    const r = replaceRange(core, md, start, start + 4, 'stirred');
    expect(r).toEqual({ ok: true, markdown: '# Café 日本\n\nHe woke early. 🎵 She stirred late.\n' });
    const first = md.indexOf('woke');
    expect(replaceRange(core, md, first, first + 4, 'rose')).toEqual({ ok: true, markdown: md.replace('woke', 'rose') });
  });
  it('refuses a range that is out of bounds', () => {
    expect(replaceRange(core, 'abc', 2, 99, 'x')).toMatchObject({ ok: false });
  });
});
