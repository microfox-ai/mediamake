// Failure injection: the PRODUCTION build against a PRIVATE mongod (own port and data folder, never the machine's real
// database). Scenarios:
//   A  the database dies while the app runs, then comes back  -> app stays up, says "not ready", recovers, loses nothing
//   B  the app starts while the database is down, then it comes up -> app recovers without a restart
// Local use only. Needs `mongod` on PATH and `npm run build` first. Usage: node qa/chaos/db-outage.mjs
import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const MONGO_PORT = 27555, APP_PORT = 3401;
const hex = () => randomBytes(32).toString('hex');
const key = hex(), dbpath = mkdtempSync(path.join(tmpdir(), 'wp-chaos-'));
const results = []; let failed = 0;
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let mongod = null, app = null;
const startMongo = () => { mongod = spawn('mongod', ['--port', String(MONGO_PORT), '--dbpath', dbpath, '--bind_ip', '127.0.0.1'], { stdio: 'ignore', shell: false }); };
const stopMongo = () => new Promise((r) => { if (!mongod) return r(); const m = mongod; mongod = null; m.once('exit', r); m.kill(); setTimeout(r, 8000); });
const startApp = () => {
  const env = { ...process.env, NODE_ENV: 'production', PORT: String(APP_PORT), WRITEPAD_STORAGE: 'mongo', WRITEPAD_MONGODB_URI: `mongodb://127.0.0.1:${MONGO_PORT}`, WRITEPAD_MONGODB_DB: 'wp_chaos',
    WRITEPAD_SESSION_SECRET: hex(), WRITEPAD_ENCRYPTION_SECRET: hex(), WRITEPAD_SERVICE_KEY: key, WRITEPAD_PUBLIC_URL: `http://127.0.0.1:${APP_PORT}`, WRITEPAD_ALLOWED_ORIGINS: `http://127.0.0.1:${APP_PORT}` };
  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(APP_PORT)], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  app.logs = ''; app.exited = null;
  app.stdout.on('data', (d) => { app.logs += d; }); app.stderr.on('data', (d) => { app.logs += d; });
  app.on('exit', (c) => { app.exited = c; });
};
const stopApp = async () => { if (app && app.exited === null) { app.kill(); await sleep(500); } };
const H = { 'x-writepad-service-key': key, 'x-writepad-mediamake-client': 'chaos-user', 'content-type': 'application/json' };
const req = async (p, init = {}, ms = 20000) => {
  const t = Date.now();
  try { const r = await fetch(`http://127.0.0.1:${APP_PORT}${p}`, { ...init, headers: { ...H, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(ms) }); return { status: r.status, ms: Date.now() - t, text: await r.text() }; }
  catch (e) { return { status: 0, ms: Date.now() - t, text: String(e.name) }; }
};
const waitFor = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return Date.now() - t; await sleep(500); } return -1; };

try {
  try { execFileSync('mongod', ['--version'], { stdio: 'ignore' }); } catch { console.log('SKIP: mongod not on PATH'); process.exit(0); }

  console.log('--- Scenario A: database dies while the app is running');
  startMongo(); await sleep(3000); startApp();
  check('app comes up and is live', (await waitFor(async () => (await req('/api/health')).status === 200, 60000)) >= 0);
  check('ready while the database is up', (await waitFor(async () => (await req('/api/ready')).status === 200, 30000)) >= 0);
  const created = await req('/api/projects', { method: 'POST', body: JSON.stringify({ name: 'Survives the outage', template: 'blank' }) });
  const pid = JSON.parse(created.text).data?.id;
  check('a project is created before the outage', created.status === 200 && !!pid, `status ${created.status}`);

  await stopMongo(); await sleep(1500);
  const live = await req('/api/health'); check('liveness stays 200 during the outage (so it is not restarted for nothing)', live.status === 200);
  const ready = await req('/api/ready'); check('readiness is 503 within 5s during the outage', ready.status === 503 && ready.ms < 5000, `status ${ready.status}, ${ready.ms} ms`);
  check('readiness leaks no connection details', !/127\.0\.0\.1|27555|ECONNREFUSED|mongodb/i.test(ready.text));
  const list = await req('/api/projects', {}, 30000);
  check('an API call fails fast with a clean 5xx, not a hang or a crash', list.status >= 500 && list.status < 600 && list.ms < 15000, `status ${list.status}, ${list.ms} ms`);
  check('the 5xx body shows no stack trace or connection string', !/at .*\(.*:\d+|mongodb:\/\/|ECONNREFUSED/.test(list.text), list.text.slice(0, 120));
  check('the app process is still running', app.exited === null);

  startMongo();
  const back = await waitFor(async () => (await req('/api/ready')).status === 200, 60000);
  check('ready again after the database returns, with no restart', back >= 0, `${back} ms`);
  const read = await req(`/api/projects/${pid}`);
  check('the project made before the outage is intact', read.status === 200 && JSON.parse(read.text).data?.name === 'Survives the outage', `status ${read.status}`);
  const again = await req('/api/projects', { method: 'POST', body: JSON.stringify({ name: 'After', template: 'blank' }) });
  check('writes work again', again.status === 200);

  console.log('--- Scenario B: the app starts while the database is down');
  await stopApp(); await stopMongo(); await sleep(500);
  startApp();
  check('app is live even though the database is down at boot', (await waitFor(async () => (await req('/api/health')).status === 200, 60000)) >= 0);
  const r1 = await req('/api/ready'); check('not ready at boot without a database', r1.status === 503, `status ${r1.status}`);
  const l1 = await req('/api/projects', {}, 30000); check('API fails cleanly meanwhile', l1.status >= 500 && l1.status < 600, `status ${l1.status}`);
  check('process did not crash on the failed connection', app.exited === null, app.exited === null ? '' : `exit ${app.exited}; ${app.logs.slice(-300)}`);
  startMongo();
  const back2 = await waitFor(async () => (await req('/api/ready')).status === 200, 60000);
  check('recovers once the database appears, with no restart', back2 >= 0, back2 >= 0 ? `${back2} ms` : 'never became ready: the failed first connection is cached forever');
  const l2 = await req('/api/projects'); check('and serves real requests', l2.status === 200, `status ${l2.status}`);
} finally {
  await stopApp(); await stopMongo(); await sleep(800);
  try { rmSync(dbpath, { recursive: true, force: true }); } catch { /* still in use: leave it in the temp folder */ }
}
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
