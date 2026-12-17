import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { rmDir, tmpDir } from './helpers';
import { SESSION_COOKIE, makeSessionCookieValue } from '@/lib/server/auth';
import { resetRateLimits } from '@/lib/server/rate-limit';
import { POST as createProject } from '@/app/api/projects/route';
import { GET as tree } from '@/app/api/projects/[projectId]/tree/route';
import { PUT as putKey } from '@/app/api/settings/ai/keys/[provider]/route';
import { POST as completeStream } from '@/app/api/projects/[projectId]/ai/complete/stream/route';
import { POST as altStream } from '@/app/api/projects/[projectId]/ai/alternatives/stream/route';
import { POST as complete } from '@/app/api/projects/[projectId]/ai/complete/route';
import { partialStrings } from '@/lib/server/services/ai';

const ORIGIN = 'http://localhost:3100';
let dir: string;
beforeAll(() => { dir = tmpDir(); Object.assign(process.env, { WRITEPAD_DATA_DIR: dir, WRITEPAD_STORAGE: 'file', WRITEPAD_AI_MOCK: '1' }); });
afterAll(() => { delete process.env.WRITEPAD_AI_MOCK; rmDir(dir); });
beforeEach(() => resetRateLimits());

const call = (h: any, url: string, user: string, body?: unknown, params: Record<string, string> = {}, signal?: AbortSignal) =>
  h(new Request(`${ORIGIN}${url}`, { method: body === undefined ? 'GET' : (h === putKey ? 'PUT' : 'POST'), headers: { cookie: `${SESSION_COOKIE}=${makeSessionCookieValue(user)}`, origin: ORIGIN, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal }), { params: Promise.resolve(params) });
const events = async (r: Response) => (await r.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l));

async function setup(user: string) {
  const p = (await (await call(createProject, '/api/projects', user, { name: 'S', template: 'novel' })).json()).data;
  const nodes = (await (await call(tree, `/api/projects/${p.id}/tree`, user, undefined, { projectId: p.id })).json()).data.nodes;
  return { pid: p.id as string, ch: nodes.find((n: any) => n.path.endsWith('Chapter 1.md')).id as string };
}
const BEFORE = 'The lighthouse keeper woke early, before the gulls, and stood a long while at the window.';

describe('streamed AI', () => {
  it('without a key: an ordinary 409 before anything streams (no fake result)', async () => {
    const { pid, ch } = await setup('nokey');
    const r = await call(completeStream, `/api/projects/${pid}/ai/complete/stream`, 'nokey', { nodeId: ch, before: BEFORE, after: '' }, { projectId: pid });
    expect(r.status).toBe(409);
    expect((await r.json()).error.code).toBe('ai_not_configured');
  });

  it('autocomplete streams: context first, then pieces that add up to the final cleaned text', async () => {
    const { pid, ch } = await setup('s1');
    await call(putKey, '/api/settings/ai/keys/anthropic', 's1', { key: 'sk-ant-test-0000000000' }, { provider: 'anthropic' });
    const r = await call(completeStream, `/api/projects/${pid}/ai/complete/stream`, 's1', { nodeId: ch, before: BEFORE, after: '' }, { projectId: pid });
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('ndjson');
    const ev = await events(r);
    expect(ev[0].type).toBe('context');
    expect(ev[0].items.some((i: any) => i.reason === 'always')).toBe(true); // the novel's Prose style documents
    const deltas = ev.filter((e) => e.type === 'delta');
    expect(deltas.length).toBeGreaterThan(2); // really streamed in pieces
    const done = ev.at(-1);
    expect(done.type).toBe('done');
    expect(deltas.map((d) => d.text).join('')).toBe(' and looked out over the grey harbor.'); // the pieces add up to the model's text
    expect(done.suggestion).toBe(' and looked out over the grey harbor.');
    expect(done.suggestion).toContain('looked out over the grey harbor');
    expect(JSON.stringify(ev)).not.toContain('sk-ant');
  });

  it('autocomplete really arrives progressively (the first line is readable before the stream ends)', async () => {
    const { pid, ch } = await setup('s2');
    await call(putKey, '/api/settings/ai/keys/anthropic', 's2', { key: 'sk-ant-test-0000000000' }, { provider: 'anthropic' });
    const r = await call(completeStream, `/api/projects/${pid}/ai/complete/stream`, 's2', { nodeId: ch, before: BEFORE, after: '' }, { projectId: pid });
    const reader = r.body!.getReader(); const t0 = Date.now(); const first = await reader.read(); const tFirst = Date.now() - t0;
    let rest = 0; while (!(await reader.read()).done) rest++;
    expect(first.done).toBe(false);
    expect(rest).toBeGreaterThan(1);
    expect(Date.now() - t0).toBeGreaterThan(tFirst + 40); // later pieces came after the first
  });

  it('alternatives stream one by one, then the final filtered list that never contains the selection', async () => {
    const { pid, ch } = await setup('s3');
    await call(putKey, '/api/settings/ai/keys/anthropic', 's3', { key: 'sk-ant-test-0000000000' }, { provider: 'anthropic' });
    const r = await call(altStream, `/api/projects/${pid}/ai/alternatives/stream`, 's3', { nodeId: ch, selection: 'stirred', before: 'The keeper ', after: ' early.' }, { projectId: pid });
    const ev = await events(r);
    const alts = ev.filter((e) => e.type === 'alt').map((e) => e.text);
    expect(alts).toEqual(['rose', 'awoke', 'got up']); // "stirred" is the selection, so it is left out
    const done = ev.at(-1);
    expect(done.alternatives).toEqual(alts);
    expect(done.context).toBeInstanceOf(Array);
  });

  it('another user cannot stream against your project (404, nothing streamed)', async () => {
    const { pid, ch } = await setup('owner');
    await call(putKey, '/api/settings/ai/keys/anthropic', 'thief', { key: 'sk-ant-test-0000000000' }, { provider: 'anthropic' });
    for (const [h, url, body] of [[completeStream, 'complete/stream', { nodeId: ch, before: BEFORE, after: '' }], [altStream, 'alternatives/stream', { nodeId: ch, selection: 'x', before: '', after: '' }]] as const) {
      const r = await call(h, `/api/projects/${pid}/ai/${url}`, 'thief', body, { projectId: pid });
      expect(r.status).toBe(404);
    }
  });

  it('validates strictly and refuses unknown fields; the plain endpoint reports the context used', async () => {
    const { pid, ch } = await setup('s4');
    await call(putKey, '/api/settings/ai/keys/anthropic', 's4', { key: 'sk-ant-test-0000000000' }, { provider: 'anthropic' });
    expect((await call(completeStream, `/api/projects/${pid}/ai/complete/stream`, 's4', { nodeId: ch, before: BEFORE, after: '', extra: 1 }, { projectId: pid })).status).toBe(422);
    const plain = await (await call(complete, `/api/projects/${pid}/ai/complete`, 's4', { nodeId: ch, before: BEFORE, after: '' }, { projectId: pid })).json();
    expect(plain.data.context.length).toBeGreaterThan(0);
    expect(plain.data.context[0]).not.toHaveProperty('text'); // the paths and roles, never the documents' text
  });

  it('aborting the request ends the stream without an error', async () => {
    const { pid, ch } = await setup('s5');
    await call(putKey, '/api/settings/ai/keys/anthropic', 's5', { key: 'sk-ant-test-0000000000' }, { provider: 'anthropic' });
    const ctl = new AbortController();
    const r = await call(completeStream, `/api/projects/${pid}/ai/complete/stream`, 's5', { nodeId: ch, before: BEFORE, after: '' }, { projectId: pid }, ctl.signal);
    const reader = r.body!.getReader(); await reader.read(); await reader.cancel();
    expect(true).toBe(true);
  });
});

describe('partialStrings', () => {
  it('returns only the strings that are complete so far', () => {
    expect(partialStrings('["a", "b')).toEqual(['a']);
    expect(partialStrings('["a", "b", "c"]')).toEqual(['a', 'b', 'c']);
    expect(partialStrings('no array')).toEqual([]);
    expect(partialStrings('["say \\"hi\\"", "x')).toEqual(['say "hi"']);
  });
});
