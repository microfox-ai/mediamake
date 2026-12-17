import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { rmDir, tmpDir } from './helpers';
import { SESSION_COOKIE, makeSessionCookieValue } from '@/lib/server/auth';
import { resetRateLimits } from '@/lib/server/rate-limit';
import { makeCtx } from '@/lib/server/ctx';
import { createToken } from '@/lib/server/services/tokens';
import { OPERATIONS } from '@/lib/server/operations';
import { POST as mcpRoute, GET as mcpGet } from '@/app/api/mcp/route';
import { GET as opsList } from '@/app/api/ops/route';
import { POST as opsRun } from '@/app/api/ops/[name]/route';

const ORIGIN = 'http://localhost:3100';
let dir: string;
beforeAll(() => { dir = tmpDir(); process.env.WRITEPAD_DATA_DIR = dir; process.env.WRITEPAD_STORAGE = 'file'; });
afterAll(() => rmDir(dir));
beforeEach(() => resetRateLimits());

type H = (r: Request, c: { params: Promise<Record<string, unknown>> }) => Promise<Response>;
const send = (h: H, method: string, url: string, o: { token?: string; cookie?: string; body?: unknown; params?: Record<string, string>; headers?: Record<string, string> } = {}) =>
  h(new Request(`${ORIGIN}${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...(o.cookie ? { cookie: o.cookie } : {}), ...o.headers },
    body: o.body === undefined ? undefined : typeof o.body === 'string' ? o.body : JSON.stringify(o.body),
  }), { params: Promise.resolve(o.params ?? {}) });

const tokenFor = async (user: string) => (await createToken(makeCtx({ id: user, via: 'session' }), 'test')).token;

let seq = 0;
/** One MCP request; returns the JSON-RPC response. */
async function rpc(token: string | undefined, method: string, params?: unknown, extra: { headers?: Record<string, string>; id?: number | null } = {}) {
  const id = extra.id === null ? undefined : (extra.id ?? ++seq);
  const r = await send(mcpRoute, 'POST', '/api/mcp', { token, body: { jsonrpc: '2.0', id, method, params }, headers: extra.headers });
  return { status: r.status, body: r.status === 200 ? await r.json() : await r.text().then((t) => (t ? JSON.parse(t) : null)) };
}
/** A tool call; returns {isError, data} where data is the parsed JSON the tool returned. */
async function tool(token: string, name: string, args: unknown = {}) {
  const { status, body } = await rpc(token, 'tools/call', { name, arguments: args });
  expect(status).toBe(200);
  if (body.error) return { rpcError: body.error as { code: number; message: string }, isError: true, data: null as any };
  return { isError: body.result.isError as boolean, data: JSON.parse(body.result.content[0].text) as any, rpcError: null };
}

describe('MCP endpoint', () => {
  it('needs a personal access token: no auth, cookie sessions and bad tokens are refused', async () => {
    expect((await rpc(undefined, 'ping')).status).toBe(401);
    const cookie = `${SESSION_COOKIE}=${makeSessionCookieValue('alice')}`;
    const viaCookie = await send(mcpRoute, 'POST', '/api/mcp', { cookie, headers: { origin: ORIGIN }, body: { jsonrpc: '2.0', id: 1, method: 'ping' } });
    expect(viaCookie.status).toBe(401);
    expect((await rpc('wp_' + 'x'.repeat(40), 'ping')).status).toBe(401);
    expect((await send(mcpGet, 'GET', '/api/mcp', { token: await tokenFor('alice') })).status).toBe(405);
  });

  it('speaks the protocol: initialize, ping, tool list, notifications, unknown methods', async () => {
    const t = await tokenFor('alice');
    const init = (await rpc(t, 'initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'x', version: '1' } })).body;
    expect(init.result.protocolVersion).toBe('2025-03-26');
    expect(init.result.serverInfo.name).toBe('writepad');
    expect((await rpc(t, 'initialize', { protocolVersion: '1999-01-01' })).body.result.protocolVersion).toBe('2025-06-18');
    expect((await rpc(t, 'ping')).body.result).toEqual({});
    const noReply = await rpc(t, 'notifications/initialized', undefined, { id: null });
    expect(noReply.status).toBe(202);
    expect((await rpc(t, 'nope/nothing')).body.error.code).toBe(-32601);
    const list = (await rpc(t, 'tools/list')).body.result.tools as { name: string; description: string; inputSchema: any; annotations: any }[];
    const names = list.map((x) => x.name);
    for (const required of ['list_projects', 'create_project', 'get_tree', 'list_nodes', 'create_folder', 'create_document', 'read_document', 'update_document', 'search', 'get_context', 'list_revisions', 'create_revision', 'compare_revisions', 'restore_revision', 'create_variation']) expect(names).toContain(required);
    for (const x of list) { expect(x.inputSchema.type).toBe('object'); expect(x.description.length).toBeGreaterThan(10); }
    expect(list.find((x) => x.name === 'read_document')!.annotations.readOnlyHint).toBe(true);
    expect(list.find((x) => x.name === 'update_document')!.annotations.readOnlyHint).toBe(false);
  });

  it('offers no way to delete, manage tokens or keys, or call an AI provider', () => {
    for (const o of OPERATIONS) expect(o.name).not.toMatch(/delete|remove|token|key|secret|ai_|autocomplete|alternatives|settings/);
  });

  it('runs a whole agent workflow through the shared services', async () => {
    const t = await tokenFor('alice');
    const project = (await tool(t, 'create_project', { name: 'Agent Novel', template: 'novel' })).data;
    expect((await tool(t, 'list_projects')).data.projects.map((p: any) => p.id)).toContain(project.id);
    const tree = (await tool(t, 'get_tree', { projectId: project.id })).data;
    expect(tree.nodes.length).toBeGreaterThan(3);
    expect(tree.project.settings.contextRoles.length).toBeGreaterThan(0);

    await tool(t, 'create_folder', { projectId: project.id, path: 'Notes/Deep/Deeper' });
    const doc = (await tool(t, 'create_document', { projectId: project.id, path: 'Notes/Deep/Idea.md', content: '# Idea\n\nA keeper of a harbor light.\n' })).data;
    expect(doc.version).toBe(1);

    const root = (await tool(t, 'list_nodes', { projectId: project.id })).data.nodes.map((n: any) => n.path);
    expect(root).toContain('Notes');
    expect(root).not.toContain('Notes/Deep');
    expect((await tool(t, 'list_nodes', { projectId: project.id, folder: 'Notes' })).data.nodes.map((n: any) => n.path)).toEqual(['Notes/Deep']);
    expect((await tool(t, 'list_nodes', { projectId: project.id, folder: 'Notes', recursive: true })).data.nodes.map((n: any) => n.path).sort()).toEqual(['Notes/Deep', 'Notes/Deep/Deeper', 'Notes/Deep/Idea.md']);
    expect((await tool(t, 'list_nodes', { projectId: project.id, folder: 'Missing' })).isError).toBe(true);

    // read by path (case-insensitive like the rest of the app) and by id give the same document
    const byPath = (await tool(t, 'read_document', { projectId: project.id, path: 'notes/deep/idea.md' })).data;
    const byId = (await tool(t, 'read_document', { projectId: project.id, nodeId: doc.id })).data;
    expect(byPath.content).toBe('# Idea\n\nA keeper of a harbor light.\n');
    expect(byId.hash).toBe(byPath.hash);

    // update needs the version, records an agent author, and does not overwrite newer work
    const upd = (await tool(t, 'update_document', { projectId: project.id, path: 'Notes/Deep/Idea.md', content: '# Idea\n\nA keeper of a harbor light.\n\nShe never sleeps.\n', baseVersion: 1, note: 'added line' })).data;
    expect(upd.version).toBe(2); expect(upd.changed).toBe(true);
    const noBase = await tool(t, 'update_document', { projectId: project.id, path: 'Notes/Deep/Idea.md', content: 'x' });
    expect(noBase.isError).toBe(true); expect(noBase.data.error.code).toBe('invalid_input');
    const stale = await tool(t, 'update_document', { projectId: project.id, path: 'Notes/Deep/Idea.md', content: '# Idea\n\nCompletely different.\n', baseVersion: 1 });
    expect(stale.isError).toBe(true);
    expect(stale.data.error.code).toBe('version_conflict');
    expect(stale.data.error.details.currentContent).toContain('She never sleeps');
    expect((await tool(t, 'read_document', { projectId: project.id, path: 'Notes/Deep/Idea.md' })).data.content).toContain('She never sleeps'); // nothing overwritten

    expect((await tool(t, 'search', { projectId: project.id, query: 'harbor' })).data.hits.map((h: any) => h.path)).toContain('Notes/Deep/Idea.md');
    const ctxRes = (await tool(t, 'get_context', { projectId: project.id, query: 'the keeper climbs', excludeNodeId: doc.id })).data;
    expect(ctxRes.budgetChars).toBeGreaterThan(0);
    expect(ctxRes.items.every((i: any) => i.path !== 'Notes/Deep/Idea.md')).toBe(true);

    // revisions: list, name, read, compare, restore (restore adds a revision)
    const revs = (await tool(t, 'list_revisions', { projectId: project.id, path: 'Notes/Deep/Idea.md' })).data.revisions;
    expect(revs.length).toBeGreaterThanOrEqual(2);
    expect(revs[0].author).toEqual({ kind: 'agent', name: 'mcp' });
    const first = revs[revs.length - 1];
    const named = (await tool(t, 'create_revision', { projectId: project.id, path: 'Notes/Deep/Idea.md', label: 'Draft 2' })).data;
    expect(named.label).toBe('Draft 2');
    expect(named.content).toBeUndefined();
    expect((await tool(t, 'read_revision', { projectId: project.id, path: 'Notes/Deep/Idea.md', revisionId: first.id })).data.content).toBe('# Idea\n\nA keeper of a harbor light.\n');
    const cmp = (await tool(t, 'compare_revisions', { projectId: project.id, path: 'Notes/Deep/Idea.md', from: first.id })).data;
    expect(cmp.hunks.length).toBeGreaterThan(0);
    const cur = (await tool(t, 'read_document', { projectId: project.id, path: 'Notes/Deep/Idea.md' })).data;
    const restored = (await tool(t, 'restore_revision', { projectId: project.id, path: 'Notes/Deep/Idea.md', revisionId: first.id, baseVersion: cur.version })).data;
    expect(restored.version).toBe(cur.version + 1);
    const after = (await tool(t, 'list_revisions', { projectId: project.id, path: 'Notes/Deep/Idea.md' })).data.revisions;
    expect(after.length).toBeGreaterThan(revs.length);

    // variations and moves
    const variation = (await tool(t, 'create_variation', { projectId: project.id, path: 'Notes/Deep/Idea.md' })).data;
    expect(variation.path).toBe('Notes/Deep/Idea (copy).md');
    const moved = (await tool(t, 'move_node', { projectId: project.id, from: 'Notes/Deep/Idea (copy).md', to: 'Notes/Variation A.md' })).data;
    expect(moved.path).toBe('Notes/Variation A.md');
    expect(JSON.stringify(moved)).not.toMatch(/ownerId|pathKey/);
  });

  it('rejects bad input strictly: unknown fields, both or neither reference, unsafe paths', async () => {
    const t = await tokenFor('erin');
    const p = (await tool(t, 'create_project', { name: 'P', template: 'blank' })).data;
    const doc = (await tool(t, 'read_document', { projectId: p.id, path: (await tool(t, 'get_tree', { projectId: p.id })).data.nodes.find((n: any) => n.kind === 'doc').path })).data;
    expect((await tool(t, 'create_project', { name: 'x', isAdmin: true })).data.error.code).toBe('invalid_input');
    expect((await tool(t, 'read_document', { projectId: p.id, nodeId: doc.id, path: doc.path })).isError).toBe(true);
    expect((await tool(t, 'read_document', { projectId: p.id })).isError).toBe(true);
    for (const bad of ['../escape.md', '/abs.md', 'C:\\x.md', 'a/CON.md', 'photo\u202Egnp.exe', 'a\u0000b.md', 'COM1', 'x/../y.md'])
      expect((await tool(t, 'create_document', { projectId: p.id, path: bad, content: '' })).isError, JSON.stringify(bad)).toBe(true);
    expect((await tool(t, 'create_document', { projectId: p.id, path: 'ok.md', content: 'a\u0000b' })).isError).toBe(true);
    expect((await tool(t, 'create_document', { projectId: p.id, path: 'big.md', content: 'x'.repeat(2_100_000) })).isError).toBe(true);
    const unknownTool = await rpc(t, 'tools/call', { name: 'delete_project', arguments: {} });
    expect(unknownTool.body.error.code).toBe(-32602);
    expect((await rpc(t, 'tools/call', { name: 'list_projects', arguments: [] })).body.error.code).toBe(-32602);
  });

  it('keeps every operation owner-scoped: another user gets "not found" for everything', async () => {
    const alice = await tokenFor('alice2'); const bob = await tokenFor('bob2');
    const p = (await tool(alice, 'create_project', { name: 'Private', template: 'novel' })).data;
    const nodes = (await tool(alice, 'get_tree', { projectId: p.id })).data.nodes as any[];
    const doc = nodes.find((n) => n.kind === 'doc');
    const rev = (await tool(alice, 'list_revisions', { projectId: p.id, nodeId: doc.id })).data.revisions[0];
    const samples: Record<string, unknown> = {
      get_tree: { projectId: p.id }, list_nodes: { projectId: p.id },
      create_folder: { projectId: p.id, path: 'Hacked' }, create_document: { projectId: p.id, path: 'Hacked.md' },
      read_document: { projectId: p.id, nodeId: doc.id }, update_document: { projectId: p.id, nodeId: doc.id, content: 'pwned', baseVersion: 1 },
      move_node: { projectId: p.id, from: doc.path, to: 'moved.md' }, create_variation: { projectId: p.id, nodeId: doc.id },
      search: { projectId: p.id, query: 'a' }, replace_text: { projectId: p.id, find: 'a', replace: 'b', apply: true }, get_context: { projectId: p.id, query: 'a' },
      list_revisions: { projectId: p.id, nodeId: doc.id }, read_revision: { projectId: p.id, nodeId: doc.id, revisionId: rev.id },
      create_revision: { projectId: p.id, nodeId: doc.id, label: 'x' }, compare_revisions: { projectId: p.id, nodeId: doc.id, from: rev.id },
      restore_revision: { projectId: p.id, nodeId: doc.id, revisionId: rev.id, baseVersion: 1 },
      mark_final: { projectId: p.id, nodeId: doc.id }, compare_documents: { projectId: p.id, a: { nodeId: doc.id }, b: { nodeId: doc.id } },
    };
    for (const o of OPERATIONS.filter((x) => 'projectId' in (x.input as any).shape)) {
      expect(samples, `a cross-user sample exists for ${o.name}`).toHaveProperty(o.name);
      const r = await tool(bob, o.name, samples[o.name]);
      expect(r.isError, o.name).toBe(true);
      expect(r.data.error.code, o.name).toBe('not_found');
    }
    expect((await tool(bob, 'list_projects')).data.projects).toEqual([]);
    const intact = (await tool(alice, 'read_document', { projectId: p.id, nodeId: doc.id })).data;
    expect(intact.content).not.toBe('pwned');
    expect((await tool(alice, 'get_tree', { projectId: p.id })).data.nodes.map((n: any) => n.path)).not.toContain('Hacked.md');
  });

  it('refuses unknown origins, oversize bodies and over-long input', async () => {
    const t = await tokenFor('frank');
    expect((await rpc(t, 'ping', undefined, { headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await rpc(t, 'ping', undefined, { headers: { origin: ORIGIN } })).status).toBe(200);
    const big = await send(mcpRoute, 'POST', '/api/mcp', { token: t, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', params: { pad: 'x'.repeat(2_700_000) } }) });
    expect(big.status).toBe(413);
    expect((await send(mcpRoute, 'POST', '/api/mcp', { token: t, body: '[{"jsonrpc":"2.0","id":1,"method":"ping"}]' })).status).toBe(422); // batches are not part of the protocol revision we speak
    expect((await send(mcpRoute, 'POST', '/api/mcp', { token: t, body: '{not json' })).status).toBe(400);
    expect((await send(mcpRoute, 'POST', '/api/mcp', { token: t, body: { jsonrpc: '2.0', id: 1, method: 'ping', extra: 1 } })).status).toBe(422);
  });

  it('rate limits tool calls per user', async () => {
    const t = await tokenFor('gina'); let last = 200;
    for (let i = 0; i < 300; i++) { last = (await rpc(t, 'ping')).status; if (last === 429) break; }
    expect(last).toBe(429);
  });
});

describe('HTTP operations endpoint (what the CLI uses)', () => {
  it('lists the same operations MCP serves and runs them through the same code', async () => {
    const t = await tokenFor('hank');
    const listed = (await (await send(opsList, 'GET', '/api/ops', { token: t })).json()).data.operations as { name: string }[];
    const mcp = (await rpc(t, 'tools/list')).body.result.tools as { name: string }[];
    expect(listed.map((o) => o.name)).toEqual(mcp.map((o) => o.name));
    const run = (name: string, body: unknown, token = t) => send(opsRun, 'POST', `/api/ops/${name}`, { token, body, params: { name } });
    const made = await (await run('create_project', { name: 'CLI book', template: 'blank' })).json();
    expect(made.ok).toBe(true);
    const doc = (await (await run('get_tree', { projectId: made.data.id })).json()).data.nodes.find((n: any) => n.kind === 'doc');
    const upd = await (await run('update_document', { projectId: made.data.id, nodeId: doc.id, content: 'cli\n', baseVersion: 1 })).json();
    expect(upd.data.version).toBe(2);
    const revs = (await (await run('list_revisions', { projectId: made.data.id, nodeId: doc.id })).json()).data.revisions;
    expect(revs[0].author).toEqual({ kind: 'agent', name: 'cli' });
    // errors keep the normal envelope and status codes
    expect((await run('get_tree', { projectId: 'prj_nope' })).status).toBe(404);
    expect((await run('get_tree', { projectId: made.data.id, extra: 1 })).status).toBe(422);
    expect((await run('delete_project', {})).status).toBe(404);
    const bob = await tokenFor('ivan');
    expect((await run('get_tree', { projectId: made.data.id }, bob)).status).toBe(404);
    expect((await send(opsRun, 'POST', '/api/ops/get_tree', { body: {}, params: { name: 'get_tree' } })).status).toBe(401);
  });
});
