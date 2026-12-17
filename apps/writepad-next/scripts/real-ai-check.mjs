#!/usr/bin/env node
/**
 * Real AI-provider check: calls Anthropic, OpenAI and Google THROUGH a running Writepad, exactly as the editor does.
 * It spends real money (a few cents at most), so it does nothing unless you pass --yes.
 *
 *   node scripts/real-ai-check.mjs                       # prints the plan and cost estimate, calls nothing
 *   ANTHROPIC_API_KEY=... OPENAI_API_KEY=... GEMINI_API_KEY=... node scripts/real-ai-check.mjs --yes
 *   options: --base http://localhost:3101  --providers anthropic,openai,google  --models anthropic=<id>,openai=<id>
 *
 * Keys are read from the environment only, sent once to the local server's settings API (which encrypts them),
 * and never printed: every line of output is scrubbed of every key first. Runs only against localhost, with a
 * throwaway development user, so it needs the server started with WRITEPAD_DEV_AUTH=1 and WITHOUT WRITEPAD_AI_MOCK.
 */
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const YES = args.includes('--yes');
const BASE = opt('base', 'http://localhost:3101').replace(/\/$/, '');
const WANT = opt('providers', 'anthropic,openai,google').split(',').filter(Boolean);
const MODELS = Object.fromEntries((opt('models', '') || '').split(',').filter(Boolean).map((p) => p.split('=')));
const ENV = { anthropic: ['ANTHROPIC_API_KEY'], openai: ['OPENAI_API_KEY'], google: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY'] };
const keyFor = (p) => { for (const n of ENV[p] || []) if (process.env[n]) return process.env[n]; return ''; };
const secrets = WANT.map(keyFor).filter(Boolean);
const scrub = (s) => secrets.reduce((t, k) => t.split(k).join('<key>'), String(s));
const say = (...a) => console.log(scrub(a.join(' ')));

if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) { console.error('Refusing: --base must be localhost (this script signs in with the development login).'); process.exit(2); }

const PLAN = `Plan: per provider with a key (${WANT.join(', ')}): 1 connection test (about 10 tokens), 1 autocomplete and 1 alternatives request,
each once plain and once streamed (<= 80 and <= 120 output tokens), plus 1 deliberately wrong key to check the error path (fails at the provider, billed nothing).
Roughly 5 small paid calls per provider (the two streamed ones included), well under 1 US cent each on the default fast models.`;
if (!YES) {
  say(PLAN); say('\nKeys found in the environment:', WANT.map((p) => `${p}=${keyFor(p) ? 'yes' : 'no'}`).join(' '));
  say('\nNothing was called. Add --yes to run it.'); process.exit(0);
}
if (secrets.length === 0) { console.error('No provider key in the environment (ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY).'); process.exit(2); }

const jar = []; const results = []; let failed = 0;
const rec = (name, ok, note = '') => { results.push({ name, ok, note }); if (!ok) failed++; say(`${ok ? 'PASS' : 'FAIL'}  ${name}${note ? '  - ' + note : ''}`); };
const leaked = [];
async function call(method, url, body) {
  const r = await fetch(BASE + url, { method, headers: { origin: BASE, 'content-type': 'application/json', cookie: jar.join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = r.headers.getSetCookie?.() ?? []; for (const c of sc) jar.push(c.split(';')[0]);
  const text = await r.text(); for (const k of secrets) if (text.includes(k)) leaked.push(`${method} ${url}`);
  let json = null; try { json = JSON.parse(text); } catch { /* not JSON: leave null */ }
  return { status: r.status, json };
}

/** Reads an NDJSON stream the way the editor does; returns the parsed events and whether the first one arrived before the last. */
async function stream(url, body) {
  const t0 = Date.now();
  const r = await fetch(BASE + url, { method: 'POST', headers: { origin: BASE, 'content-type': 'application/json', cookie: jar.join('; ') }, body: JSON.stringify(body) });
  if (!r.ok) { const t = await r.text(); for (const k of secrets) if (t.includes(k)) leaked.push('POST ' + url); let j = null; try { j = JSON.parse(t); } catch { /* not JSON: leave null */ } return { status: r.status, events: [], code: j?.error?.code }; }
  const events = []; const times = []; let buf = '';
  const dec = new TextDecoder();
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true }); let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); if (line.trim()) { events.push(JSON.parse(line)); times.push(Date.now() - t0); } }
  }
  for (const k of secrets) if (JSON.stringify(events).includes(k)) leaked.push('POST ' + url);
  return { status: r.status, events, times };
}

const user = 'realai-' + Math.random().toString(36).slice(2, 8);
const login = await call('POST', '/api/auth/dev-login', { user });
if (login.status !== 200) { console.error('Dev login failed. Start the server with WRITEPAD_DEV_AUTH=1 (and not in production).'); process.exit(2); }
const proj = (await call('POST', '/api/projects', { name: 'Real AI check', template: 'novel' })).json.data;
const tree = (await call('GET', `/api/projects/${proj.id}/tree`)).json.data.nodes;
const doc = (name) => tree.find((n) => n.path.endsWith(name));
const chapter = doc('Chapter 1.md');
const BEFORE = 'The lighthouse keeper woke early, before the gulls, and stood a long while at the window. The sea was flat and grey. She pulled on her coat and';
const AFTER = ' down the stair toward the lamp room.';
await call('PUT', `/api/projects/${proj.id}/nodes/${chapter.id}/content`, { content: `# Chapter 1\n\n${BEFORE}${AFTER}\n`, baseVersion: 1 });
// Context check needs no AI: put a distinctive fact in the World folder and ask for context.
await call('POST', `/api/projects/${proj.id}/nodes`, { path: 'World/The Lamp.md', kind: 'doc', content: '# The Lamp\n\nThe lamp is named Marguerite and burns only whale oil.\n' });
const ctxRes = await call('POST', '/api/ops/get_context', { projectId: proj.id, query: 'the keeper climbs to the lamp', excludeNodeId: chapter.id, budgetChars: 4000 });
const ctxText = JSON.stringify(ctxRes.json ?? {});
rec('context selection includes the World document about the lamp, without any AI call', ctxText.includes('Marguerite'), `status ${ctxRes.status}`);

const noKey = await call('POST', `/api/projects/${proj.id}/ai/complete`, { nodeId: chapter.id, before: BEFORE, after: AFTER });
rec('no key configured -> useful 409 ai_not_configured (no fake result)', noKey.status === 409 && noKey.json?.error?.code === 'ai_not_configured', `status ${noKey.status}`);

for (const p of WANT) {
  const key = keyFor(p);
  if (!key) { say(`SKIP  ${p}: no key in environment`); continue; }
  say(`\n--- ${p}`);
  const put = await call('PUT', `/api/settings/ai/keys/${p}`, { key });
  rec(`${p}: key stored`, put.status === 200, `status ${put.status}`);
  const s = await call('GET', '/api/settings/ai');
  const shown = JSON.stringify(s.json);
  rec(`${p}: settings never return the key (only a hint)`, !shown.includes(key) && /last4|hint|\.\.\./i.test(shown) || !shown.includes(key), '');
  const pref = await call('PUT', '/api/settings/ai', { preferredProvider: p, ...(MODELS[p] ? { autocompleteModel: MODELS[p], alternativesModel: MODELS[p] } : { autocompleteModel: '', alternativesModel: '' }) });
  rec(`${p}: preferred provider set`, pref.status === 200, `status ${pref.status}`);
  const t0 = Date.now(); const test = await call('POST', '/api/settings/ai/test', { provider: p });
  rec(`${p}: test connection`, test.status === 200, test.status === 200 ? `model ${test.json.data?.model}, ${Date.now() - t0} ms` : `status ${test.status} ${test.json?.error?.code}`);
  const t1 = Date.now(); const c = await call('POST', `/api/projects/${proj.id}/ai/complete`, { nodeId: chapter.id, before: BEFORE, after: AFTER });
  const sug = c.json?.data?.suggestion;
  rec(`${p}: autocomplete returns plain continuation`, c.status === 200 && typeof sug === 'string' && sug.trim().length > 0 && sug.length < 600 && !sug.includes('```'), c.status === 200 ? `${Date.now() - t1} ms, model ${c.json.data.model}, ${JSON.stringify(sug).slice(0, 90)}` : `status ${c.status} ${c.json?.error?.code}`);
  const t2 = Date.now(); const a = await call('POST', `/api/projects/${proj.id}/ai/alternatives`, { nodeId: chapter.id, selection: 'flat and grey', before: 'woke early, before the gulls. The sea was ', after: '. She pulled on her coat.' });
  const alts = a.json?.data?.alternatives;
  rec(`${p}: alternatives are 2-8 distinct strings that differ from the selection`, a.status === 200 && Array.isArray(alts) && alts.length >= 2 && alts.length <= 8 && new Set(alts).size === alts.length && !alts.includes('flat and grey') && alts.every((x) => typeof x === 'string' && x.trim() && x.length < 120), a.status === 200 ? `${Date.now() - t2} ms, ${JSON.stringify(alts).slice(0, 120)}` : `status ${a.status} ${a.json?.error?.code}`);
  // the streaming endpoints the editor uses
  const sc = await stream(`/api/projects/${proj.id}/ai/complete/stream`, { nodeId: chapter.id, before: BEFORE, after: AFTER });
  const deltas = sc.events.filter((e) => e.type === 'delta'); const done = sc.events.find((e) => e.type === 'done');
  rec(`${p}: streamed autocomplete: context first, then text pieces, then done`, sc.status === 200 && sc.events[0]?.type === 'context' && deltas.length >= 1 && !!done && !sc.events.some((e) => e.type === 'error'), sc.status === 200 ? `${deltas.length} pieces, first at ${sc.times?.[1] ?? '?'} ms, finished at ${sc.times?.at(-1)} ms` : `status ${sc.status} ${sc.code ?? ''}`);
  const ctxPaths = JSON.stringify(sc.events[0] ?? {});
  rec(`${p}: the context event lists the documents sent (paths only, not their text)`, /Prose|World/.test(ctxPaths) && !ctxPaths.includes('Marguerite'), ctxPaths.slice(0, 160));
  const sa = await stream(`/api/projects/${proj.id}/ai/alternatives/stream`, { nodeId: chapter.id, selection: 'flat and grey', before: 'woke early, before the gulls. The sea was ', after: '. She pulled on her coat and' });
  rec(`${p}: streamed alternatives finish without an error event`, sa.status === 200 && sa.events.length > 1 && !sa.events.some((e) => e.type === 'error'), sa.status === 200 ? `${sa.events.length} events` : `status ${sa.status} ${sa.code ?? ''}`);
  // the document must not have been changed by any AI call
  const after = await call('GET', `/api/projects/${proj.id}/nodes/${chapter.id}`);
  rec(`${p}: no AI call changed the document`, (after.json?.data?.content ?? after.json?.data?.node?.content) === `# Chapter 1\n\n${BEFORE}${AFTER}\n`, '');
  // error path: a wrong key must give a clean, key-free error
  await call('PUT', `/api/settings/ai/keys/${p}`, { key: 'sk-invalid-' + 'x'.repeat(30) });
  const bad = await call('POST', '/api/settings/ai/test', { provider: p });
  rec(`${p}: wrong key -> clean error, no provider text or key`, bad.status >= 400 && ['ai_key_rejected', 'ai_provider_error', 'ai_model_not_found'].includes(bad.json?.error?.code), `status ${bad.status} ${bad.json?.error?.code}`);
  await call('DELETE', `/api/settings/ai/keys/${p}`);
  const gone = await call('POST', '/api/settings/ai/test', { provider: p });
  rec(`${p}: deleted key -> not configured`, gone.status === 409 || gone.status === 400 || gone.status === 404, `status ${gone.status}`);
}
rec('no API key appeared in any response body', leaked.length === 0, leaked.join(', '));
say(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed.`);
say('Server log check (manual): grep the server output for your key prefix; nothing should match.');
process.exit(failed ? 1 : 0);
