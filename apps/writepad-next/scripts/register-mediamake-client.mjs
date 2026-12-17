#!/usr/bin/env node
// One-time setup for "Sign in with MediaMake": registers Writepad as an OAuth client of MediaMake
// (RFC 7591, MediaMake's own /oauth/register) and prints the client id to put in
// MEDIAMAKE_OAUTH_CLIENT_ID. Run it once per deployment address.
//
// It does NOT send anything unless you pass --yes: without it, it only shows what it would send.
//   node scripts/register-mediamake-client.mjs --public-url https://writepad.example [--mediamake-url https://...] [--yes]
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { 'public-url': { type: 'string' }, 'mediamake-url': { type: 'string' }, yes: { type: 'boolean' } } });
const pub = (values['public-url'] ?? process.env.WRITEPAD_PUBLIC_URL ?? '').replace(/\/+$/, '');
const mm = (values['mediamake-url'] ?? process.env.MEDIAMAKE_URL ?? 'https://mediamake.microfox.app').replace(/\/+$/, '');
if (!pub) { console.error('Give --public-url (where Writepad will be reachable, e.g. https://writepad.example)'); process.exit(2); }

const body = { client_name: 'Writepad', redirect_uris: [`${pub}/api/auth/mediamake/callback`], token_endpoint_auth_method: 'none' };
console.log(`This registers a public OAuth client at ${mm}/oauth/register:`);
console.log(JSON.stringify(body, null, 2));
if (!values.yes) { console.log('\nNothing was sent. Run again with --yes to register.'); process.exit(0); }

const res = await fetch(`${mm}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const out = await res.json().catch(() => ({}));
if (!res.ok || !out.client_id) { console.error(`Registration failed (HTTP ${res.status}):`, JSON.stringify(out)); process.exit(1); }
console.log(`\nRegistered. Set these where Writepad runs:\n  WRITEPAD_AUTH=mediamake\n  MEDIAMAKE_URL=${mm}\n  MEDIAMAKE_OAUTH_CLIENT_ID=${out.client_id}\n  WRITEPAD_PUBLIC_URL=${pub}`);
