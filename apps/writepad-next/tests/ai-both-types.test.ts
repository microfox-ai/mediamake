import { MockLanguageModelV2 } from 'ai/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FileStorage } from '@/lib/server/storage/file';
import { alternatives, autocomplete } from '@/lib/server/services/ai';
import { setProviderKey } from '@/lib/server/services/ai-settings';
import { createNode } from '@/lib/server/services/nodes';
import { createProject, getTree, updateProject } from '@/lib/server/services/projects';
import { as, rmDir, tmpDir } from './helpers';

/**
 * One workspace, two kinds of writing: every AI feature must work the same way for a novel and for an album, and only the
 * context and guidance the AI receives may differ. These tests use a recording stand-in for the provider (no network).
 */
let dir: string; let storage: FileStorage;
beforeAll(() => { dir = tmpDir(); storage = new FileStorage(dir); });
afterAll(() => rmDir(dir));
const KEY = 'sk-ant-api03-ABCDEFGHIJKLMNOP-9999';

function recorder(reply: string) {
  const seen: string[] = [];
  const factory = () => new MockLanguageModelV2({
    doGenerate: async (o) => { seen.push(JSON.stringify(o.prompt)); return { finishReason: 'stop', usage: { inputTokens: 5, outputTokens: 5, totalTokens: 10 }, content: [{ type: 'text', text: reply }], warnings: [] }; },
  }) as never;
  return { seen, factory };
}

async function setup(kind: 'novel' | 'album', user: string) {
  const ctx = as(storage, user); await setProviderKey(ctx, 'anthropic', KEY);
  const p = await createProject(ctx, { name: kind === 'novel' ? 'The Salt Road' : 'Harbor Lights', template: kind });
  if (kind === 'novel') {
    await createNode(ctx, p.id, { path: 'World/Characters/Mara.md', kind: 'doc', content: '# Mara\n\nMara keeps the lighthouse at Grey Harbor. She is stubborn and speaks in short sentences.' });
    await createNode(ctx, p.id, { path: 'Prose/Voice.md', kind: 'doc', content: 'Close third person, past tense. Dry humour.' });
  } else {
    await createNode(ctx, p.id, { path: 'Context/Rhyme/Scheme.md', kind: 'doc', content: 'Verses rhyme ABAB: harbor/night/arbor/light. Eight syllables a line.' });
    await createNode(ctx, p.id, { path: 'Context/Themes/Leaving.md', kind: 'doc', content: 'The song is about leaving a harbor town and a lighthouse that stays behind.' });
  }
  const nodes = (await getTree(ctx, p.id)).nodes;
  const doc = nodes.find((n) => (kind === 'novel' ? n.path.endsWith('Chapter 1.md') : n.path.endsWith('Variation 1.md')))!;
  return { ctx, p, doc };
}
const TEXT = { novel: 'Mara climbed the lighthouse stairs and', album: 'The harbor lights go out tonight\nAnd I am leaving by the' };

describe.each(['novel', 'album'] as const)('AI features in a %s project', (kind) => {
  it('autocomplete streams-ready, is guided by the project kind, and sees the right context documents', async () => {
    const { ctx, p, doc } = await setup(kind, `ac-${kind}`);
    const r = recorder(kind === 'novel' ? ' paused at the top, breathing hard.' : ' tide\nWhile the lighthouse stays behind');
    const out = await autocomplete({ ...ctx, aiFactory: r.factory }, p.id, doc.id, { before: TEXT[kind], after: '' });
    expect(out.suggestion.length).toBeGreaterThan(0);
    const sent = r.seen[0];
    expect(sent).toContain('project_guidance');
    if (kind === 'novel') { expect(sent).toContain('fiction prose'); expect(sent).toContain('Mara keeps the lighthouse'); expect(sent).toContain('Close third person'); expect(sent).not.toContain('syllable'); }
    else { expect(sent).toContain('song lyrics'); expect(sent).toContain('syllable'); expect(sent).toContain('rhyme scheme'); expect(sent).toContain('ABAB'); expect(sent).toContain('leaving a harbor town'); expect(sent).not.toContain('fiction prose'); }
    expect(sent).toContain(doc.path); expect(sent).not.toContain(KEY);
  });

  it('keeps the line breaks of a lyric, and never returns more than a short continuation', async () => {
    const { ctx, p, doc } = await setup(kind, `lb-${kind}`);
    const r = recorder(' tide\nWhile the lighthouse stays behind\nAnd the gulls call out my name\n\nSecond paragraph that must be dropped.');
    const out = await autocomplete({ ...ctx, aiFactory: r.factory }, p.id, doc.id, { before: TEXT[kind], after: '' });
    expect(out.suggestion).toContain('\n'); expect(out.suggestion).not.toContain('Second paragraph');
  });

  it('alternatives are guided the same way and only ever return replacement strings for the selection', async () => {
    const { ctx, p, doc } = await setup(kind, `alt-${kind}`);
    const r = recorder('["stairs","steps","spiral"]');
    const out = await alternatives({ ...ctx, aiFactory: r.factory }, p.id, doc.id, { selection: kind === 'novel' ? 'climbed' : 'leaving', before: TEXT[kind], after: ' on' });
    expect(out.alternatives).toEqual(['stairs', 'steps', 'spiral']);
    expect(r.seen[0]).toContain('project_guidance'); expect(r.seen[0]).toContain(kind === 'novel' ? 'fiction prose' : 'song lyrics');
  });

  it("the writer's own guidance replaces the template's, and the AI follows the new kind of writing", async () => {
    const { ctx, p, doc } = await setup(kind, `own-${kind}`);
    await updateProject(ctx, p.id, { settings: { ...p.settings, aiGuidance: 'Write like a pirate captain. Haiku only.' } });
    const r = recorder(' ahoy there.');
    await autocomplete({ ...ctx, aiFactory: r.factory }, p.id, doc.id, { before: TEXT[kind], after: '' });
    expect(r.seen[0]).toContain('pirate captain'); expect(r.seen[0]).not.toContain('fiction prose'); expect(r.seen[0]).not.toContain('song lyrics');
  });

  it('an older project saved before guidance existed still gets its template\'s guidance', async () => {
    const { ctx, p, doc } = await setup(kind, `old-${kind}`);
    const { aiGuidance: _drop, ...rest } = p.settings; void _drop;
    await updateProject(ctx, p.id, { settings: rest });
    const r = recorder(' ok.');
    await autocomplete({ ...ctx, aiFactory: r.factory }, p.id, doc.id, { before: TEXT[kind], after: '' });
    expect(r.seen[0]).toContain(kind === 'novel' ? 'fiction prose' : 'song lyrics');
  });
});
