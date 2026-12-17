// Load scenarios against a locally running production build (see serve.mjs). Never point this at a real service.
// Usage: node qa/load/load.mjs <baseline|stress|spike|soak> [port] [--seconds=N] [--users=N]
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import path from 'node:path';

const [scenario = 'baseline', portArg] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const flag = (n, d) => Number((process.argv.find((a) => a.startsWith(`--${n}=`)) ?? '').split('=')[1] ?? d) || d;
const port = portArg ?? '3300';
const conn = JSON.parse(readFileSync(path.join(tmpdir(), 'wp-qa', `serve-${port}.json`), 'utf8'));
const BASE = `http://127.0.0.1:${port}`;
if (!/^(127\.0\.0\.1|localhost)$/.test(new URL(BASE).hostname)) throw new Error('refusing to load-test a non-local host');
const { MongoClient } = createRequire(import.meta.url)('mongodb');
const H = (u) => ({ 'x-writepad-service-key': conn.serviceKey, 'x-writepad-mediamake-client': u, 'content-type': 'application/json' });
const sha = (s) => createHash('sha256').update(s).digest('hex');
async function call(u, m, p, body) {
  const t = performance.now();
  try { const r = await fetch(BASE + p, { method: m, headers: H(u), body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30000) }); const tx = await r.text(); let j = null; try { j = JSON.parse(tx); } catch { /* not JSON: leave null */ } return { s: r.status, ms: performance.now() - t, j }; }
  catch { return { s: 0, ms: performance.now() - t, j: null }; }
}
const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const rss = () => { try { const pid = execSync('netstat -ano').toString().split('\n').find((l) => l.includes(`:${port} `) && l.includes('LISTENING')).trim().split(/\s+/).pop(); return Math.round(+execSync(`tasklist /FI "PID eq ${pid}" /FO CSV /NH`).toString().split('","')[4].replace(/[^0-9]/g, '') / 1024); } catch { return -1; } };

const mc = await MongoClient.connect(conn.mongo); const db = mc.db(conn.db);
const RUN = Date.now().toString(36); // ids are unique per run so the runner can be repeated on one database
const users = [];
async function provision(n) {
  while (users.length < n) {
    const u = `qa-user-${RUN}-${users.length}`;
    const p = (await call(u, 'POST', '/api/projects', { name: 'QA', template: 'blank' })).j.data;
    const owner = (await db.collection('wp_projects').findOne({ _id: p.id })).ownerId;
    const now = new Date().toISOString(); const docs = []; const ver = {};
    for (let i = 0; i < 20; i++) { const body = `Chapter ${i} lamp harbor. `.repeat(80); const id = `doc_q${RUN}_${users.length}_${i}`; ver[id] = 1; docs.push({ _id: id, projectId: p.id, ownerId: owner, path: `d${i}.md`, pathKey: `d${i}.md`, kind: 'doc', type: null, contextRole: null, content: body, hash: sha(body), version: 1, createdAt: now, updatedAt: now }); }
    await db.collection('wp_nodes').insertMany(docs); users.push({ u, p: p.id, docs: Object.keys(ver), ver });
  }
}
const mix = async (x) => {
  const r = Math.random(); const d = x.docs[(Math.random() * x.docs.length) | 0];
  if (r < 0.3) return ['tree', await call(x.u, 'GET', `/api/projects/${x.p}/tree`)];
  if (r < 0.55) return ['read', await call(x.u, 'GET', `/api/projects/${x.p}/nodes/${d}`)];
  if (r < 0.8) { const res = await call(x.u, 'PUT', `/api/projects/${x.p}/nodes/${d}/content`, { content: `edit ${Math.random()}`, baseVersion: x.ver[d], kind: 'autosave' }); if (res.s === 200) x.ver[d] = res.j.data.node.version; return ['save', res]; }
  if (r < 0.9) return ['search', await call(x.u, 'GET', `/api/projects/${x.p}/search?q=lamp`)];
  return ['revs', await call(x.u, 'GET', `/api/projects/${x.p}/nodes/${d}/revisions`)];
};
async function level(C, seconds, label) {
  await provision(C); const lat = []; const c = { r429: 0, e5: 0, net: 0, e4: 0 }; const per = {}; const m0 = rss(); const t0 = performance.now(); const end = t0 + seconds * 1000;
  await Promise.all(users.slice(0, C).map(async (x) => { while (performance.now() < end) { const [n, r] = await mix(x); if (r.s === 429) c.r429++; else if (r.s >= 500) c.e5++; else if (r.s === 0) c.net++; else if (r.s >= 400 && !(n === 'save' && r.s === 409)) c.e4++; else { lat.push(r.ms); (per[n] ??= []).push(r.ms); } } }));
  const wall = performance.now() - t0; const row = { label, users: C, seconds, ok: lat.length, rps: +(lat.length / (wall / 1000)).toFixed(0), p50: +pct(lat, 50).toFixed(0), p95: +pct(lat, 95).toFixed(0), p99: +pct(lat, 99).toFixed(0), ...c, errorRate: +(((c.e5 + c.net) / Math.max(1, lat.length + c.e5 + c.net)) * 100).toFixed(3), rssMB: `${m0}->${rss()}`, p95By: Object.fromEntries(Object.entries(per).map(([k, v]) => [k, +pct(v, 95).toFixed(0)])) };
  console.log(JSON.stringify(row)); return row;
}
const rows = [];
const secs = flag('seconds', scenario === 'soak' ? 600 : 20);
if (scenario === 'baseline') for (const C of [1, 10, 25, 50]) rows.push(await level(C, secs, 'baseline'));
else if (scenario === 'stress') { for (const C of [50, 100, 200, 400, 800]) { const r = await level(C, secs, 'stress'); rows.push(r); if (r.errorRate > 5 || r.p95 > 10000) break; } }
else if (scenario === 'spike') { rows.push(await level(10, 10, 'spike-before')); rows.push(await level(300, 15, 'spike')); rows.push(await level(10, 15, 'spike-recovery')); }
else if (scenario === 'soak') { const C = flag('users', 50); const n = Math.ceil(secs / 60); for (let i = 0; i < n; i++) rows.push(await level(C, Math.min(60, secs - i * 60), `soak-min-${i + 1}`)); }
else throw new Error('unknown scenario');
writeFileSync(path.join(tmpdir(), 'wp-qa', `load-${scenario}-${Date.now()}.json`), JSON.stringify(rows, null, 2));
await mc.close();
