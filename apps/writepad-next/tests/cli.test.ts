import { readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { rmDir, tmpDir } from './helpers';
import { resetRateLimits } from '@/lib/server/rate-limit';
import { makeCtx } from '@/lib/server/ctx';
import { createToken } from '@/lib/server/services/tokens';
import { GET as opsList } from '@/app/api/ops/route';
import { POST as opsRun } from '@/app/api/ops/[name]/route';
import { main } from '../cli/main.mjs';

const BASE = 'http://writepad.test';
let dir: string; let cfgDir: string;
beforeAll(() => { dir = tmpDir(); cfgDir = tmpDir(); process.env.WRITEPAD_DATA_DIR = dir; process.env.WRITEPAD_STORAGE = 'file'; });
afterAll(() => { rmDir(dir); rmDir(cfgDir); });
beforeEach(() => resetRateLimits());

/** The CLI's fetch, wired straight into the real route handlers. */
const fakeFetch = async (url: string, init: RequestInit) => {
  const u = new URL(url);
  const req = new Request(url, init);
  if (u.pathname === '/api/ops') return opsList(req, { params: Promise.resolve({}) });
  const m = /^\/api\/ops\/([a-z_]+)$/.exec(u.pathname);
  if (m) return opsRun(req, { params: Promise.resolve({ name: m[1] }) });
  return new Response('not found', { status: 404 });
};

async function cli(token: string | null, args: string[], opts: { stdin?: string; files?: Record<string, string> } = {}) {
  let out = ''; let err = '';
  const env: Record<string, string> = { WRITEPAD_CONFIG_DIR: cfgDir, ...(token ? { WRITEPAD_URL: BASE, WRITEPAD_TOKEN: token } : {}) };
  const code = await main(args, env, {
    fetch: fakeFetch, out: (s: string) => { out += s; }, err: (s: string) => { err += s; },
    readStdin: async () => opts.stdin ?? '', readFile: (f: string) => { if (opts.files && f in opts.files) return opts.files[f]; throw new Error(`no file ${f}`); },
  });
  return { code: code as number, out, err, json: () => JSON.parse(out), errJson: () => JSON.parse(err) };
}
const newToken = async (user: string) => (await createToken(makeCtx({ id: user, via: 'session' }), 'cli test')).token;

describe('writepad CLI', () => {
  it('prints help, and a usage error for unknown commands and flags', async () => {
    const h = await cli(null, ['help']);
    expect(h.code).toBe(0); expect(h.out).toContain('writepad cat');
    expect((await cli(null, [])).code).toBe(2);
    const bad = await cli('wp_' + 'a'.repeat(40), ['frobnicate']);
    expect(bad.code).toBe(2); expect(bad.errJson().error.code).toBe('usage');
    expect((await cli('wp_' + 'a'.repeat(40), ['tree', '--nope'])).code).toBe(2);
  });

  it('says how to set up when there is no token, and reports a rejected token', async () => {
    const r = await cli(null, ['projects']);
    expect(r.code).toBe(2); expect(r.errJson().error.message).toContain('writepad login');
    const wrong = await cli('wp_' + 'z'.repeat(40), ['projects']);
    expect(wrong.code).toBe(1); expect(wrong.errJson().error.code).toBe('unauthorized');
  });

  it('login checks the token, then saves it privately', async () => {
    const t = await newToken('cli-login');
    const bad = await cli(null, ['login', '--url', BASE, '--token', 'not-a-token']);
    expect(bad.code).toBe(2);
    const wrong = await main(['login', '--url', BASE, '--token', 'wp_' + 'q'.repeat(40)], { WRITEPAD_CONFIG_DIR: cfgDir }, { fetch: fakeFetch, out: () => {}, err: () => {} });
    expect(wrong).toBe(1);
    expect(() => readFileSync(path.join(cfgDir, 'config.json'))).toThrow(); // nothing saved for a bad token
    const okLogin = await main(['login', '--url', BASE + '/', '--token', t], { WRITEPAD_CONFIG_DIR: cfgDir }, { fetch: fakeFetch, out: () => {}, err: () => {} });
    expect(okLogin).toBe(0);
    const saved = JSON.parse(readFileSync(path.join(cfgDir, 'config.json'), 'utf8'));
    expect(saved).toEqual({ url: BASE, token: t });
    if (process.platform !== 'win32') expect(statSync(path.join(cfgDir, 'config.json')).mode & 0o077).toBe(0);
    // later runs use the saved login with no environment variables
    let out = '';
    expect(await main(['projects'], { WRITEPAD_CONFIG_DIR: cfgDir }, { fetch: fakeFetch, out: (s: string) => { out += s; }, err: () => {} })).toBe(0);
    expect(JSON.parse(out)).toEqual([]);
    writeFileSync(path.join(cfgDir, 'config.json'), '{}'); // leave nothing usable behind for other tests
  });

  it('lets an agent create, browse, read, write and search a project', async () => {
    const t = await newToken('cli-agent');
    const created = (await cli(t, ['project-create', 'Songbook', '--template', 'album'])).json();
    expect(created.template).toBe('album');
    expect((await cli(t, ['projects'])).json().map((p: any) => p.name)).toContain('Songbook');

    const tree = (await cli(t, ['tree', 'Songbook'])).json(); // project by name
    expect(tree.nodes.length).toBeGreaterThan(1);
    expect((await cli(t, ['mkdir', created.id, 'Demos/2026'])).json().kind).toBe('folder');
    const nu = (await cli(t, ['new', 'Songbook', 'Demos/2026/Harbor.md', '--text', '# Harbor\n\nLights at the pier.\n'])).json();
    expect(nu.version).toBe(1);
    expect((await cli(t, ['ls', 'Songbook', 'Demos'])).json().map((n: any) => n.path)).toEqual(['Demos/2026']);
    expect((await cli(t, ['ls', 'Songbook', 'Demos', '-r'])).json().map((n: any) => n.path).sort()).toEqual(['Demos/2026', 'Demos/2026/Harbor.md']);

    const cat = await cli(t, ['cat', 'Songbook', 'Demos/2026/Harbor.md']);
    expect(cat.out).toBe('# Harbor\n\nLights at the pier.\n'); // the exact text, nothing added
    const meta = (await cli(t, ['cat', 'Songbook', 'Demos/2026/Harbor.md', '--json'])).json();
    expect(meta.version).toBe(1);

    // write: needs --base, takes text from a file or stdin, and is refused when stale
    expect((await cli(t, ['write', 'Songbook', 'Demos/2026/Harbor.md', '--text', 'x'])).code).toBe(2);
    expect((await cli(t, ['write', 'Songbook', 'Demos/2026/Harbor.md', '--base', '1'])).code).toBe(2);
    const w = await cli(t, ['write', 'Songbook', 'Demos/2026/Harbor.md', '--base', '1', '--stdin', '--note', 'verse 2'], { stdin: '# Harbor\n\nLights at the pier.\n\nVerse two.\n' });
    expect(w.code).toBe(0); expect(w.json().version).toBe(2);
    const w2 = await cli(t, ['write', 'Songbook', 'Demos/2026/Harbor.md', '--base', '2', '--file', 'draft.md'], { files: { 'draft.md': '# Harbor\n\nFrom a file.\n' } });
    expect(w2.json().version).toBe(3);
    const stale = await cli(t, ['write', 'Songbook', 'Demos/2026/Harbor.md', '--base', '1', '--text', 'lost update']);
    expect(stale.code).toBe(3);
    expect(stale.errJson().error.code).toBe('version_conflict');
    expect((await cli(t, ['cat', 'Songbook', 'Demos/2026/Harbor.md'])).out).toBe('# Harbor\n\nFrom a file.\n');

    expect((await cli(t, ['search', 'Songbook', 'from', 'a', 'file'])).json().map((h: any) => h.path)).toContain('Demos/2026/Harbor.md');
    const c = (await cli(t, ['context', 'Songbook', 'harbor lights', '--budget', '2000'])).json();
    expect(c.budgetChars).toBe(2000);
  });

  it('shows history, snapshots, diffs, restores and variations', async () => {
    const t = await newToken('cli-history');
    const p = (await cli(t, ['project-create', 'History', '--template', 'blank'])).json();
    await cli(t, ['new', p.id, 'Chapter.md', '--text', 'one\n']);
    await cli(t, ['write', p.id, 'Chapter.md', '--base', '1', '--text', 'one\ntwo\n']);
    const revs = (await cli(t, ['revisions', p.id, 'Chapter.md'])).json();
    expect(revs.length).toBeGreaterThanOrEqual(2);
    expect(revs[0].author.kind).toBe('agent');
    const first = revs[revs.length - 1];
    expect((await cli(t, ['revision', p.id, 'Chapter.md', first.id])).out).toBe('one\n');
    const snap = (await cli(t, ['snapshot', p.id, 'Chapter.md', '--label', 'Final'])).json();
    expect(snap.label).toBe('Final');
    expect((await cli(t, ['diff', p.id, 'Chapter.md', first.id])).json().hunks.length).toBeGreaterThan(0);
    const restored = (await cli(t, ['restore', p.id, 'Chapter.md', first.id, '--base', '2'])).json();
    expect(restored.version).toBe(3);
    expect((await cli(t, ['cat', p.id, 'Chapter.md'])).out).toBe('one\n');
    expect((await cli(t, ['revisions', p.id, 'Chapter.md'])).json().length).toBeGreaterThan(revs.length); // restoring removed nothing
    expect((await cli(t, ['variation', p.id, 'Chapter.md'])).json().path).toBe('Chapter (copy).md');
    // choosing the final variation and comparing two
    expect((await cli(t, ['final', p.id, 'Chapter (copy).md'])).json().final).toBe(true);
    expect((await cli(t, ['final', p.id, 'Chapter.md'])).json().final).toBe(true); // the mark moves
    const tree = (await cli(t, ['tree', p.id])).json();
    expect((tree.nodes as any[]).filter((n) => n.final).map((n) => n.path)).toEqual(['Chapter.md']);
    expect((await cli(t, ['compare', p.id, 'Chapter.md', 'Chapter (copy).md'])).json().a.path).toBe('Chapter.md');
    expect((await cli(t, ['final', p.id, 'Chapter.md', '--unset'])).json().final).toBe(false);
    expect((await cli(t, ['mv', p.id, 'Chapter (copy).md', 'Alt/Chapter B.md'])).json().path).toBe('Alt/Chapter B.md');
  });

  it('is limited to its own user and explains errors', async () => {
    const a = await newToken('cli-a'); const b = await newToken('cli-b');
    const p = (await cli(a, ['project-create', 'Mine', '--template', 'blank'])).json();
    const other = await cli(b, ['tree', p.id]);
    expect(other.code).toBe(1); expect(other.errJson().error.code).toBe('not_found');
    expect((await cli(b, ['tree', 'Mine'])).errJson().error.code).toBe('not_found'); // names only resolve among your own projects
    expect((await cli(a, ['cat', 'Mine', 'missing.md'])).errJson().error.code).toBe('not_found');
    expect((await cli(a, ['new', 'Mine', '../escape.md', '--text', ''])).code).toBe(1);
    await cli(a, ['project-create', 'Twin', '--template', 'blank']); await cli(a, ['project-create', 'twin', '--template', 'blank']);
    expect((await cli(a, ['tree', 'Twin'])).errJson().error.code).toBe('ambiguous_project');
  });

  it('can run any operation and list them all', async () => {
    const t = await newToken('cli-generic');
    const ops = (await cli(t, ['ops'])).json();
    expect(ops.map((o: any) => o.name)).toContain('update_document');
    const made = (await cli(t, ['call', 'create_project', '--input', '{"name":"Generic","template":"blank"}'])).json();
    expect(made.name).toBe('Generic');
    expect((await cli(t, ['call', 'create_project', '--input', '{not json'])).code).toBe(2);
    expect((await cli(t, ['call', 'delete_project'])).code).toBe(1); // no such operation exists
  });
});
