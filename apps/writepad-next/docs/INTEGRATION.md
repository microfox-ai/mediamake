# Writepad inside MediaMake: one site, one login

Writepad is a feature of MediaMake, not a second product with its own login. A signed-in MediaMake member opens
**Writepad** in the sidebar and lands on `/writepad` of the same site, with the session they already have.

## How it works (the "session bridge")

```
Browser ── https://<mediamake>/writepad/... ──► MediaMake (rewrite) ──► Writepad server (own Next app, basePath /writepad)
          cookie session_token (host-only)                                   │
                                                                             └─► GET <mediamake>/api/me   (the cookie, nothing else)
                                                                                  └─► { clientId, tier, name } → owner id for every query
```

- **One login.** MediaMake's `session_token` cookie is host-only, so it reaches Writepad only because Writepad is served
  from the same host. Writepad has no login page in this mode; a signed-out visitor is sent to MediaMake's
  `/login?redirectTo=/writepad/...` and comes back after signing in.
- **No copy of MediaMake's auth.** Writepad does not read MediaMake's Redis. It asks MediaMake's own `GET /api/me`
  who the cookie belongs to (`lib/server/mediamake-session.ts`). It forwards only the `session_token` cookie, never
  follows redirects, times out after 5 s, caches an answer for 30 s (a "no" for 5 s) under a hash of the token, and treats any
  failure as "signed out". The cookie value must look like a token (`[A-Za-z0-9._~-]{16,256}`) or it is never sent.
- **Authorization is unchanged.** The MediaMake `clientId` becomes the owner id `mm_<hash>`; every project, document, key and token
  is stored and queried under that id, so another member's id behaves as "not found" (tests: `tests/integrated.test.ts`).
  Writes made with the cookie still need a same-origin `Origin` header (CSRF), so `WRITEPAD_ALLOWED_ORIGINS` lists MediaMake's origin.
- **Agents are unchanged.** MCP (`/writepad/api/mcp`), the CLI and `/api/ops/*` use Writepad personal access tokens (`wp_...`), created on
  the Settings page, so a script never needs a browser cookie.
- **MediaMake's own code is barely touched** (opt-in, off unless the variables below are set):
  `apps/mediamake/next.config.ts` (a rewrite of `/writepad/:path*` to `WRITEPAD_ORIGIN`) and
  `apps/mediamake/lib/app-shell/nav.ts` (a sidebar entry when `NEXT_PUBLIC_WRITEPAD=1`). `middleware.ts` is untouched.

Rejected: copying Writepad's routes into `apps/mediamake` (duplicated code, `@/` alias clashes, dependency and lockfile changes, and a
Rust/WASM build in MediaMake's pipeline). It can still be done later; the bridge is one provider (`mediamakeSessionAuth`) behind the `AuthProvider` interface.

## Environment variables

| Where | Variable | Meaning |
|---|---|---|
| Writepad | `WRITEPAD_AUTH=mediamake-session` | turns the bridge on |
| Writepad | `MEDIAMAKE_URL` | MediaMake's origin, e.g. `http://localhost:3000` (https required in production) |
| Writepad | `NEXT_PUBLIC_BASE_PATH=/writepad` | serve under `/writepad` (build-time) |
| Writepad | `WRITEPAD_ALLOWED_ORIGINS` | MediaMake's origin, for the CSRF check |
| Writepad | `WRITEPAD_MEDIAMAKE_ALLOWED_TIERS` | optional, e.g. `cohort,admin` |
| MediaMake | `WRITEPAD_ORIGIN=http://localhost:3100` | where the rewrite sends `/writepad/*` |
| MediaMake | `NEXT_PUBLIC_WRITEPAD=1` | shows the sidebar entry |

## Run it locally

**Without MediaMake's credentials (works today).** One terminal, from `apps/writepad-next`:

```bash
npm install --workspaces=false        # once
npm run dev:integrated                # Writepad on :3100 and a stand-in for MediaMake on :3000
```

Open <http://localhost:3000>, sign in with any name, click **Writepad** in the sidebar (or open `/writepad`).
The stand-in (`scripts/dev-mediamake-shell.mjs`) imitates only the login, `/api/me` and the rewrite; it is **not MediaMake**,
listens on 127.0.0.1, and refuses to run with `NODE_ENV=production`. Add `-- --live-ai` to use your own provider key instead of the offline mock model.

**With the real MediaMake.** It needs a full monorepo install (`npm ci`, which needs a `deps/` lockfile PR, see the README) and MediaMake's own
`.env` (Upstash Redis, etc.), which are yours to supply. Then, in two terminals:

```bash
# terminal 1, apps/writepad-next
npm run dev:integrated -- --real
# terminal 2, apps/mediamake
WRITEPAD_ORIGIN=http://localhost:3100 NEXT_PUBLIC_WRITEPAD=1 npm run dev     # sign in at http://localhost:3000/login
```

(Windows PowerShell: set `$env:WRITEPAD_ORIGIN='http://localhost:3100'; $env:NEXT_PUBLIC_WRITEPAD='1'` first.) Sidebar → Spaces → Writepad.
Agents: `writepad --url http://localhost:3000/writepad --token wp_...`.

## Not verified here

The bridge is tested against a faithful fake of `/api/me` and against the stand-in in a real browser. It has **not** run against a real MediaMake
(none can run on this machine without Redis credentials). MediaMake's own test suite was not run. The first real run should check: sign-in redirect round trip,
the `Origin` the browser sends through the rewrite, and Writepad's streaming responses passing through the rewrite unbuffered.
