#!/usr/bin/env node
/**
 * DEVELOPMENT STAND-IN FOR MEDIAMAKE. NOT MediaMake. Never deploy it.
 *
 * Real MediaMake needs its own Redis, database and keys, which a Writepad developer may not have. This tiny server
 * imitates ONLY the three things Writepad's integration depends on, so you can use Writepad the way it works inside
 * MediaMake (one site on http://localhost:3000, one login, Writepad under /writepad):
 *
 *   1. a login that sets a `session_token` cookie            (MediaMake: /login)
 *   2. GET /api/me -> { clientId, tier, isAdmin, name }      (MediaMake: apps/mediamake/app/api/me/route.ts)
 *   3. /writepad/* forwarded to the Writepad server           (MediaMake: the rewrite in apps/mediamake/next.config.ts)
 *
 * Sessions live in memory (restarting it signs everyone out). Anyone who can reach the port can sign in as anyone, so it
 * only listens on 127.0.0.1 and refuses to run in production.
 *
 *   node scripts/dev-mediamake-shell.mjs [--port 3000] [--writepad http://localhost:3100]
 */
import http from 'node:http';
import net from 'node:net';
import { randomBytes } from 'node:crypto';

if (process.env.NODE_ENV === 'production') { console.error('Refusing to run: this is a development stand-in, not MediaMake.'); process.exit(1); }
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', '3000'));
const WP = new URL(arg('writepad', 'http://localhost:3100'));
const sessions = new Map(); // token -> { clientId, name }

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cookies = (req) => Object.fromEntries((req.headers.cookie ?? '').split(';').map((p) => p.trim().split(/=(.*)/s).slice(0, 2)).filter((p) => p[0]));
const who = (req) => sessions.get(cookies(req).session_token);
// same rule as MediaMake's safeRedirect: a path on this site, never another site
const safe = (v, fb = '/app') => (v && v.startsWith('/') && !v.startsWith('//') && !v.includes('\\') ? v : fb);

const page = (title, body) => `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>:root{color-scheme:dark}body{margin:0;font:15px system-ui,sans-serif;background:#0d1117;color:#e6edf3}a{color:#58a6ff;text-decoration:none}
.banner{background:#9e6a03;color:#fff;font-size:12px;padding:4px 12px;text-align:center}
.shell{display:flex;min-height:calc(100vh - 25px)}nav{width:220px;border-right:1px solid #30363d;background:#161b22;padding:16px 12px}
nav h1{font-size:15px;margin:0 0 16px}nav a{display:block;padding:7px 10px;border-radius:6px;color:#c9d1d9}nav a:hover,nav a.on{background:#21262d}
nav small{display:block;margin:16px 10px 4px;color:#8b949e;text-transform:uppercase;font-size:10px;letter-spacing:.06em}main{flex:1;padding:32px 40px}
input,button{font:inherit;padding:8px 10px;border-radius:6px;border:1px solid #30363d;background:#0d1117;color:#e6edf3}button{background:#238636;border-color:#2ea043;cursor:pointer}
.card{max-width:420px;margin:12vh auto;padding:24px;border:1px solid #30363d;border-radius:10px;background:#161b22}.muted{color:#8b949e}</style>
<div class=banner>Development stand-in for MediaMake (scripts/dev-mediamake-shell.mjs). Not the real MediaMake.</div>${body}`;

const loginPage = (redirectTo, error) => page('Sign in', `<div class=card><h1 style="margin-top:0">MediaMake (stand-in)</h1><p class=muted>Pick any name. Each name is a separate account, so you can test two users in two browsers.</p>
<form method=post action="/login"><input type=hidden name=redirectTo value="${esc(redirectTo)}"><p><input name=name aria-label=Name placeholder="Your name" autofocus required style="width:100%;box-sizing:border-box"></p>
${error ? `<p style="color:#f85149">${esc(error)}</p>` : ''}<button type=submit>Sign in</button></form></div>`);

const appPage = (me) => page('MediaMake', `<div class=shell><nav><h1>MediaMake</h1><a class=on href="/app">Home</a><a href="/app">Explore</a><a href="/app">My Items</a>
<small>Spaces</small><a href="/app">Spaces</a><a href="/writepad" data-testid="nav-writepad"><strong>Writepad</strong></a><small>Account</small><a href="/logout">Sign out (${esc(me.name)})</a></nav>
<main><h2>Home</h2><p class=muted>This page stands in for MediaMake's app. The sidebar entry <strong>Writepad</strong> opens the feature at <code>/writepad</code>, served by the Writepad server through this site, with your session.</p>
<p><a href="/writepad"><button>Open Writepad</button></a></p></main></div>`);

const readBody = (req) => new Promise((res) => { let b = ''; req.on('data', (d) => { b += d; if (b.length > 1e5) req.destroy(); }); req.on('end', () => res(b)); });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname;
  if (p === '/writepad' || p.startsWith('/writepad/')) return proxy(req, res);
  if (p === '/' ) { res.writeHead(302, { location: '/app' }).end(); return; }
  if (p === '/login' && req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/html' }).end(loginPage(safe(url.searchParams.get('redirectTo')))); return; }
  if (p === '/login' && req.method === 'POST') {
    const f = new URLSearchParams(await readBody(req)); const name = (f.get('name') ?? '').trim().slice(0, 40);
    if (!name) { res.writeHead(200, { 'content-type': 'text/html' }).end(loginPage(safe(f.get('redirectTo')), 'Enter a name.')); return; }
    const token = randomBytes(32).toString('hex'); // same shape as MediaMake's: 64 hex characters
    sessions.set(token, { clientId: 'dev-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), name });
    // like MediaMake: host-only, httpOnly, SameSite=Lax, path /
    res.writeHead(302, { 'set-cookie': `session_token=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${7 * 86400}`, location: safe(f.get('redirectTo')) }).end(); return;
  }
  if (p === '/logout') { sessions.delete(cookies(req).session_token); res.writeHead(302, { 'set-cookie': 'session_token=; Path=/; Max-Age=0', location: '/login' }).end(); return; }
  if (p === '/api/me') {
    const me = who(req);
    if (!me) { res.writeHead(401, { 'content-type': 'application/json' }).end('{"error":"Sign in first"}'); return; }
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ clientId: me.clientId, isAdmin: false, tier: 'cohort', name: me.name })); return;
  }
  if (p === '/app' || p.startsWith('/app/')) {
    const me = who(req);
    if (!me) { res.writeHead(302, { location: `/login?redirectTo=${encodeURIComponent(p)}` }).end(); return; }
    res.writeHead(200, { 'content-type': 'text/html' }).end(appPage(me)); return;
  }
  res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found (stand-in server)');
});

/** Same effect as the rewrite in apps/mediamake/next.config.ts: the path is kept, the request goes to Writepad. */
function proxy(req, res) {
  const up = http.request({ host: WP.hostname, port: WP.port, method: req.method, path: req.url, headers: { ...req.headers, host: WP.host, 'x-forwarded-host': req.headers.host } }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res);
  });
  up.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/html' }); res.end(page('Writepad is not running', `<div class=card><h2 style="margin-top:0">Writepad is not running</h2><p class=muted>Start it in another terminal (see apps/writepad-next/docs/INTEGRATION.md), then reload.</p></div>`)); });
  req.pipe(up);
}
// the dev server's hot reload uses a websocket
server.on('upgrade', (req, socket, head) => {
  if (!req.url.startsWith('/writepad')) return socket.destroy();
  const up = net.connect(Number(WP.port), WP.hostname, () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n` + Object.entries({ ...req.headers, host: WP.host }).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n'); up.write(head); socket.pipe(up); up.pipe(socket);
  });
  up.on('error', () => socket.destroy()); socket.on('error', () => up.destroy());
});

server.listen(PORT, '127.0.0.1', () => console.log(`MediaMake stand-in on http://localhost:${PORT}  ->  Writepad at ${WP.origin}/writepad`));
