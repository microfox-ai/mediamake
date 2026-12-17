# Handoff: connecting Writepad to MediaMake

Written for whoever (a person or their Claude) integrates `apps/writepad-next` into MediaMake. Writepad is shipped as a **standalone app** on this branch; **nothing in `apps/mediamake` is changed by it**. The integration is prepared, tested only in a scratch copy, and kept out of the tree on purpose.

## 0. What was and was not verified

| Claim | Status |
|---|---|
| Writepad runs on its own (build, start, Mongo storage, auth, MCP) | Verified locally, see `docs/FINAL_AUDIT.md` |
| Writepad reads MediaMake's login (`session_token` cookie, then `GET {MEDIAMAKE_URL}/api/me`) | Verified **only against a stand-in** (`scripts/dev-mediamake-shell.mjs`). **Never run against the real MediaMake.** The shape of the real `/api/me` response must be checked first. |
| The MediaMake-side files (nav entry, `/mcp/writepad` proxy, catalog cards, OAuth resource path) | Type-checked and unit-tested (11 tests) in a throw-away copy of `apps/mediamake`. **Never run in the real app** (it needs Redis/Mongo/secrets). One unrelated existing test (`items.test.ts`, Windows path separator) fails there; not caused by this. |
| Real AI provider calls (Anthropic/OpenAI/Gemini) | **Not verified.** Only a mock model has run. |

## 1. Run Writepad itself (no MediaMake changes needed)

1. **Dependencies PR first.** The root lockfile does not list `apps/writepad-next`; a plain root `npm ci` fails until a `deps/writepad-next` PR updates `package-lock.json` (repo rule: lockfile changes only in a `deps/` PR). Workaround: `npm ci --workspaces=false` inside `apps/writepad-next`.
2. **Rust/WASM.** `npm run build` runs `scripts/build-wasm.mjs --if-missing`, which needs Rust + `wasm32-unknown-unknown`. Vercel has no Rust: install it in the build step, or ship the generated `lib/core/wasm-gen`. See `docs/DEPLOY.md`.
3. **MongoDB** and the variables below.

| Name | Required | Purpose |
|---|---|---|
| `WRITEPAD_STORAGE` | prod: `mongo` | `file` (dev only, local `.data/`) or `mongo` |
| `WRITEPAD_MONGODB_URI` | prod | connection string (secret) |
| `WRITEPAD_MONGODB_DB` | optional | database name, default `writepad` |
| `WRITEPAD_SESSION_SECRET` | prod, 32+ chars | signs session cookies |
| `WRITEPAD_ENCRYPTION_SECRET` | prod, 32+ chars | encrypts users' stored AI keys (AES-256-GCM). Losing it makes saved keys unreadable. |
| `WRITEPAD_AUTH` | prod | `mediamake` (OAuth sign-in) or `mediamake-session` (reuse MediaMake's cookie, served under `/writepad`) |
| `MEDIAMAKE_URL` | with either mediamake mode | MediaMake origin |
| `MEDIAMAKE_OAUTH_CLIENT_ID` | with `mediamake` mode | printed by `scripts/register-mediamake-client.mjs --yes` (registers on MediaMake production: admin approval) |
| `WRITEPAD_PUBLIC_URL` | with `mediamake` mode | where Writepad is reachable, https in production |
| `WRITEPAD_ALLOWED_ORIGINS` | prod | browser origins allowed to do cookie-authenticated writes |
| `WRITEPAD_MEDIAMAKE_ALLOWED_TIERS` | optional | restrict sign-in to some tiers (e.g. `cohort,admin`) |
| `NEXT_PUBLIC_BASE_PATH` | `/writepad` when served under MediaMake | build-time |
| `WRITEPAD_SERVICE_KEY` | only for the hosted MCP | 32+ random chars, **identical on both apps** |
| `WRITEPAD_DEV_AUTH`, `WRITEPAD_AI_MOCK` | never in production | dev login and fake AI; both are refused/ignored when `NODE_ENV=production` |
| `WRITEPAD_DATA_DIR` | dev | folder for the file store |

No AI key is configured on the server: each user adds their own provider key in Settings (stored encrypted, never returned).

## 2. The MediaMake-side integration (kept out of the tree)

Saved in `docs/mediamake-integration/`:

- `mediamake-integration.patch`: `git apply` it from the repo root. Changes `apps/mediamake/`: `next.config.ts` (rewrites `/writepad` to `WRITEPAD_ORIGIN`), `lib/app-shell/nav.ts` + `components/app-shell/app-shell-sidebar.tsx` (a Writepad entry, shown when `NEXT_PUBLIC_WRITEPAD=1`, a plain link not `<Link>`), `lib/mcp/oauth.ts` (adds `/mcp/writepad` to the OAuth protected-resource paths), `lib/catalog/items.ts` (two catalog cards, only when `WRITEPAD_ORIGIN` is set).
- `new-files/`: new files the patch does not include. Copy them to the same paths **without the `.txt` suffix**: `app/mcp/writepad/route.ts`, `lib/mcp/writepad.ts` (+ tests), `lib/catalog/writepad*.test.ts`, and `public/catalog/writepad-cover.png` / `writepad-icon.png`.

Behaviour with no env vars set: MediaMake is unchanged (no entry, no cards, no route).

How the hosted MCP works: Claude connects to `{MediaMake}/mcp/writepad` and signs in through MediaMake's existing OAuth. `route.ts` resolves the caller, checks access, then forwards the JSON-RPC body to `{WRITEPAD_ORIGIN}/writepad/api/mcp` with two headers, `x-writepad-service-key` and `x-writepad-mediamake-client` (the account id). Writepad trusts the client header **only** when the key matches (timing-safe compare; inactive if `WRITEPAD_SERVICE_KEY` is shorter than 32 chars) and maps it to a private per-account user id. The user's own token is never forwarded.

## 3. Things for MediaMake admins to decide or do

- Register the OAuth client (only for `WRITEPAD_AUTH=mediamake`).
- Set Writepad's store listing: README, description, tags, cover/icon via `catalog_set_listing` / `catalog_upload_picture` (draft text in `docs/STORE_LISTING.md` if present).
- Audience and stage. MediaMake's rule is "we publish nothing we don't use": Beta/limited until something real is made with it.
- `.github/` path filter so CI runs for `apps/writepad-next` and `crates/` (single code owner).
- Shared rate limiting: Writepad's limiter is in memory per instance (see audit). Use MediaMake's Upstash Redis before running more than one instance.

## 4. Check it works (after env is set)

1. Sign in to MediaMake, click Writepad: no second login, project list is empty for a new account.
2. Create a project and a document; sign in as a second account and confirm it sees nothing.
3. Add `{MediaMake}/mcp/writepad` as a connector in Claude Code (`/mcp`), sign in, call `list_projects`.
4. Rollback: unset `WRITEPAD_ORIGIN` and `NEXT_PUBLIC_WRITEPAD`.
