import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { rmDir, tmpDir } from './helpers';
import { SESSION_COOKIE, makeSessionCookieValue } from '@/lib/server/auth';
import { resetRateLimits } from '@/lib/server/rate-limit';
import { POST as createProject } from '@/app/api/projects/route';
import { POST as createNode } from '@/app/api/projects/[projectId]/nodes/route';
import { GET as tree } from '@/app/api/projects/[projectId]/tree/route';
import { PATCH as patchNode } from '@/app/api/projects/[projectId]/nodes/[nodeId]/route';
import { GET as compare } from '@/app/api/projects/[projectId]/compare/route';
import { GET as listRevisions } from '@/app/api/projects/[projectId]/nodes/[nodeId]/revisions/route';

const ORIGIN = 'http://localhost:3100';
let dir: string;
beforeAll(() => { dir = tmpDir(); Object.assign(process.env, { WRITEPAD_DATA_DIR: dir, WRITEPAD_STORAGE: 'file' }); });
afterAll(() => rmDir(dir));
beforeEach(() => resetRateLimits());
const call = (h: any, method: string, url: string, user: string, body?: unknown, params: Record<string, string> = {}) =>
  h(new Request(`${ORIGIN}${url}`, { method, headers: { cookie: `${SESSION_COOKIE}=${makeSessionCookieValue(user)}`, origin: ORIGIN, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }), { params: Promise.resolve(params) });
const j = async (r: Response) => r.json() as Promise<any>;

async function song(user: string) {
  const p = (await j(await call(createProject, 'POST', '/api/projects', user, { name: 'Album', template: 'album' }))).data;
  const mk = async (path: string, content: string) => { const r = await j(await call(createNode, 'POST', `/api/projects/${p.id}/nodes`, user, { path, kind: 'doc', content }, { projectId: p.id })); if (!r.ok) throw new Error(JSON.stringify(r.error)); return r.data; };
  const v1 = await mk('Albums/Album 1/Songs/Harbor Song/Variation 1.md', 'Verse one\nthe sea is wide\n');
  const v2 = await mk('Albums/Album 1/Songs/Harbor Song/Variation 2.md', 'Verse one\nthe sea is deep\n');
  const other = await mk('Albums/Album 1/Songs/Other Song/Take.md', 'other song\n');
  return { pid: p.id as string, v1, v2, other };
}
const mark = (pid: string, id: string, user: string, final: boolean) => call(patchNode, 'PATCH', `/api/projects/${pid}/nodes/${id}`, user, { final }, { projectId: pid, nodeId: id });
const finals = async (pid: string, user: string) => ((await j(await call(tree, 'GET', `/api/projects/${pid}/tree`, user, undefined, { projectId: pid }))).data.nodes as any[]).filter((n) => n.final).map((n) => n.path);

describe('variations: final mark and comparison', () => {
  it('marks one variation final; marking another moves the mark; other folders are untouched', async () => {
    const { pid, v1, v2, other } = await song('v1');
    expect(await finals(pid, 'v1')).toEqual([]);
    expect((await mark(pid, v1.id, 'v1', true)).status).toBe(200);
    expect(await finals(pid, 'v1')).toEqual([v1.path]);
    await mark(pid, other.id, 'v1', true); // a different song has its own final
    await mark(pid, v2.id, 'v1', true);
    expect((await finals(pid, 'v1')).sort()).toEqual([v2.path, other.path].sort());
    await mark(pid, v2.id, 'v1', false);
    expect(await finals(pid, 'v1')).toEqual([other.path]);
  });

  it('snapshots the final text as a revision named Final, and never changes the document', async () => {
    const { pid, v1 } = await song('v2');
    const before = (await j(await call(patchNode, 'PATCH', `/api/projects/${pid}/nodes/${v1.id}`, 'v2', {}, { projectId: pid, nodeId: v1.id }))).data;
    await mark(pid, v1.id, 'v2', true);
    const revs = (await j(await call(listRevisions, 'GET', `/api/projects/${pid}/nodes/${v1.id}/revisions`, 'v2', undefined, { projectId: pid, nodeId: v1.id }))).data.revisions as any[];
    expect(revs.some((r) => r.label === 'Final')).toBe(true);
    const after = (await j(await call(patchNode, 'PATCH', `/api/projects/${pid}/nodes/${v1.id}`, 'v2', {}, { projectId: pid, nodeId: v1.id }))).data;
    expect(after.content).toBe(before.content);
    expect(after.version).toBe(before.version);
  });

  it('refuses to mark a folder final', async () => {
    const { pid } = await song('v3');
    const folder = ((await j(await call(tree, 'GET', `/api/projects/${pid}/tree`, 'v3', undefined, { projectId: pid }))).data.nodes as any[]).find((n) => n.kind === 'folder');
    expect((await mark(pid, folder.id, 'v3', true)).status).toBe(422);
  });

  it('compares two variations: the changed words are reported', async () => {
    const { pid, v1, v2 } = await song('v4');
    const r = await call(compare, 'GET', `/api/projects/${pid}/compare?a=${v1.id}&b=${v2.id}`, 'v4', undefined, { projectId: pid });
    expect(r.status).toBe(200);
    const d = (await j(r)).data;
    expect(d.a.path).toBe(v1.path); expect(d.b.path).toBe(v2.path);
    expect(d.hunks.length).toBeGreaterThan(0);
    expect(d.words.filter((w: any) => w.tag !== 'equal').map((w: any) => w.text.trim()).join(' ')).toMatch(/wide|deep/);
  });

  it('another user can neither mark nor compare your documents (404)', async () => {
    const { pid, v1, v2 } = await song('owner5');
    expect((await mark(pid, v1.id, 'thief5', true)).status).toBe(404);
    expect((await call(compare, 'GET', `/api/projects/${pid}/compare?a=${v1.id}&b=${v2.id}`, 'thief5', undefined, { projectId: pid })).status).toBe(404);
    expect(await finals(pid, 'owner5')).toEqual([]);
  });
});
