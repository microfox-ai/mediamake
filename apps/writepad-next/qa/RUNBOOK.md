# Writepad runbook

For whoever operates Writepad. Everything here is derived from the code and from tests that were run locally; where a
step has **not** been exercised on a real host it says so.

## 1. What runs

One stateless Next.js process (`next start`), MongoDB for data, Rust compiled to WebAssembly inside the build. No other
service is required. There is no queue, cache or file storage to run.

| Item | Where | Notes |
|---|---|---|
| App | `apps/writepad-next` | `npm run build`, then `next start -p <port>`. Build needs the Rust toolchain (`wasm32-unknown-unknown`) and network access to Google Fonts. |
| Data | MongoDB, database `WRITEPAD_MONGODB_DB` (default `writepad`) | Collections `wp_projects`, `wp_nodes`, `wp_revisions`, `wp_settings`, `wp_tokens`. Indexes are created on first use. |
| Logs | stdout (info) and stderr (warn/error), one JSON object per line | Off with `WRITEPAD_LOG=off`. |

## 2. Configuration (names only; never commit values)

| Variable | Required in production | Purpose |
|---|---|---|
| `WRITEPAD_STORAGE` | yes: `mongo` | `file` is refused in production. |
| `WRITEPAD_MONGODB_URI`, `WRITEPAD_MONGODB_DB` | yes | Connection. The URI is a secret. |
| `WRITEPAD_SESSION_SECRET` | yes, 32+ chars | Signs session cookies. Changing it signs everyone out. |
| `WRITEPAD_ENCRYPTION_SECRET` | yes, 32+ chars | Encrypts users' saved AI provider keys. **Changing or losing it makes every saved key unreadable** (users must re-enter them). Back it up. |
| `WRITEPAD_AUTH` | yes: `mediamake` or `mediamake-session` | Sign-in provider. |
| `MEDIAMAKE_URL`, `MEDIAMAKE_OAUTH_CLIENT_ID` | with `WRITEPAD_AUTH=mediamake` | OAuth client registered by a MediaMake admin. |
| `WRITEPAD_PUBLIC_URL`, `WRITEPAD_ALLOWED_ORIGINS` | yes | Used for redirects and the CSRF origin check. |
| `WRITEPAD_SERVICE_KEY` | optional, 32+ chars | Lets a trusted server (MediaMake) call the API on behalf of users. Treat as a root credential. |
| `WRITEPAD_MEDIAMAKE_ALLOWED_TIERS`, `NEXT_PUBLIC_BASE_PATH` | optional | Access tiers, sub-path hosting. |
| `WRITEPAD_DEV_AUTH`, `WRITEPAD_AI_MOCK` | **never** | Dev only; ignored/refused in production. |

No AI provider key belongs on the server: each user brings their own.

## 3. Health checks

| Endpoint | Meaning | Use for |
|---|---|---|
| `GET /api/health` | 200 while the process is up. Touches nothing else. | Liveness probe (restart on failure). |
| `GET /api/ready` | 200 when MongoDB answers a ping within 3 s, else 503 `not_ready`. | Readiness probe (stop routing on failure). Do **not** restart on failure: a database outage is not fixed by a restart. |

Every response has `x-request-id`. A caller may send its own (8-64 chars of `A-Za-z0-9._-`); anything else is replaced.

## 4. Reading the logs

```json
{"t":"2026-12-17T10:00:00.000Z","level":"info","event":"request","rid":"9f1c2a7b4d3e5f60","method":"PUT","path":"/api/projects/:id/nodes/:id/content","status":200,"ms":14,"user":"a1b2c3d4e5"}
```

`user` is a 10-character hash of the user id: to find one person's requests, hash their id with SHA-256 and take the
first 10 hex characters. Documents, headers, tokens, keys and request bodies are never logged. A user who reports
"Something went wrong (ref abc123)" gives you the `ref`; search `"ref":"abc123"` (event `unhandled`).

Alert on: `status >= 500` rate, `event:"storage_unavailable"`, `/api/ready` failing, p95 `ms`, and many `status:429`.

## 5. Playbooks

**Database down or unreachable.** Symptoms: `/api/ready` 503, API calls 503 `storage_unavailable` with `Retry-After: 5`.
The app stays up and recovers by itself when the database returns (tested: both "died while running" and "down at
boot", `node qa/chaos/db-outage.mjs`). Fix the database; do not restart the app. No data is lost: writes during the
outage are rejected, not queued, so users see an error status. By the code, the editor keeps a local draft in the browser and clears it only after a successful save (`lib/client/use-document.ts`); that was **not** exercised in a browser during an outage.

**Users report "too many requests" (429).** Limits per signed-in user per minute: read 600, write 240, AI 40. The limiter
is in memory **per instance**: with N instances a user can make up to N times that. It is a courtesy limit, not
abuse-proof at scale; a shared store would be needed (a decision, see the report).

**Saved AI keys stopped working for everyone.** `WRITEPAD_ENCRYPTION_SECRET` changed or is missing. Restore the old value.
If it is lost, keys are unrecoverable by design; users re-enter them.

**Everyone was signed out.** `WRITEPAD_SESSION_SECRET` changed. Expected after rotation.

**A secret leaked.** Rotate it, redeploy. `WRITEPAD_SERVICE_KEY` and the Mongo URI: rotate immediately. Personal access
tokens are stored only as SHA-256 hashes; a user revokes theirs in Settings, an operator deletes rows in `wp_tokens`.

**Bad deploy.** Redeploy the previous build. There are no schema migrations: the app only adds indexes, so rolling back
is safe. (Not exercised on a real host.)

**Memory grows.** Measured: about 150 MB at start, 300-380 MB under sustained load on one instance; see the report for
the soak result. Restart is safe at any time (stateless).

## 6. Scaling

One instance sustained roughly 100-190 requests per second on a development laptop (one CPU core saturated; the app is
single-threaded per process). Scale **horizontally**: add instances behind a load balancer; nothing is shared except
MongoDB. Two things are not shared and matter once you have more than one instance: the rate limiter (above) and
nothing else. **Multi-instance behaviour has not been tested.**

Project size: a project is capped at 5,000 items and 2 MB per document. Reading the tree and searching load the whole
project; at 4,000 documents the tree response is about 1 MB and search about 150 ms. Fine for books and albums; not for
a million-file repository.

## 7. Backups and data

Back up the MongoDB database with your provider's snapshots. Restore is a plain database restore. A user can export any
project as a ZIP (Project settings, Export), which is also the portability path out of the product.

## 8. Commands

```
npm run build                      # production build
npx vitest run                     # unit and integration tests (about 570)
npx vitest run --config vitest.e2e.config.ts   # browser tests (stop dev servers first; about 10 minutes)
npm run lint                       # static analysis
npm run coverage                   # coverage for server and core code
node qa/chaos/db-outage.mjs        # failure injection (needs mongod on PATH and a build)
node qa/load/serve.mjs 3300        # production build on a throwaway database
node qa/load/load.mjs baseline|stress|spike|soak 3300   # load (local only; refuses other hosts)
cargo test && cargo clippy --all-targets -- -D warnings   # Rust, run in crates/
```
