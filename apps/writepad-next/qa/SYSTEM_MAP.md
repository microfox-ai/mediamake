# Writepad: system map (as built, read from the code on branch `prod-readiness`)

Scope: `apps/writepad-next` (Next.js 15 app) and `crates/writepad-core` (Rust). `apps/writepad` (old) and `apps/mediamake` are out of scope and untouched.

## Components
| Component | Where | Role |
|---|---|---|
| Web UI | `app/**/page.tsx`, `components/`, `lib/client/`, `lib/editor/` | Project list, workspace (explorer, Preview = Tiptap, Markdown = CodeMirror), settings. Client talks only to `/api/*` of the same origin. |
| API layer | `app/api/**/route.ts`, all built with `defineRoute` (`lib/server/route.ts`) | Order, always: authenticate, CSRF (cookie writes), rate limit, strict zod validation, handler, output shaping. A test fails the build if a route skips `defineRoute`. |
| Operations registry | `lib/server/operations.ts` | One list of 20 operations used by MCP (`/api/mcp`), HTTP (`/api/ops/*`) and the CLI. |
| Services | `lib/server/services/*` | Business rules: projects, nodes, documents + revisions, search, replace, exchange (ZIP), context, AI, tokens, variations. All owner-scoped. |
| Storage | `lib/server/storage/{file,mongo}.ts` behind one `Storage` interface | `file` = dev only (JSON in `.data/`, single process). `mongo` = production (collections `wp_projects`, `wp_nodes`, `wp_revisions`, `wp_settings`, `wp_tokens`). |
| Rust core | `crates/writepad-core`, compiled to WASM into `lib/core/wasm-gen` (git-ignored, built by `scripts/build-wasm.mjs`) | `validatePath`, `contentHash` (SHA-256), line/word diff, `merge3`, `splitBlocks`, edit validation. Loaded on the server from disk. Context *ranking* and selection is TypeScript, not Rust. |
| AI | `lib/server/services/ai.ts`, `ai/providers.ts`, `ai-settings.ts` | Anthropic / OpenAI / Google via ai-sdk using the user's own key (BYOK), encrypted at rest (AES-256-GCM, per-user derived key). `WRITEPAD_AI_MOCK` swaps in a fake model (refused in production). |
| MCP | `app/api/mcp/route.ts` | JSON-RPC over HTTP; bearer personal access token or service key. |
| CLI | `cli/writepad.mjs`, `cli/main.mjs` | Same operations over HTTP with a token. |
| Dev tooling | `scripts/dev-*.mjs` | MediaMake stand-in + launcher. Never used in production. |

## Entry points
- Browser: `/`, `/login`, `/p/[projectId]`, `/w/[projectId]`, `/settings`.
- HTTP API (35 routes): auth (`/api/auth/*`, `/api/me`), projects/nodes/revisions/compare/search/replace/export/import/context, AI (`complete`, `alternatives`, and their `/stream` forms), settings/AI keys, tokens, ops, MCP.
- No background jobs, queues or WebSockets. No file uploads except the base64 ZIP import.

## Auth model (first match wins, `lib/server/auth.ts`)
1. Service key (`x-writepad-service-key` + `x-writepad-mediamake-client`), active only if `WRITEPAD_SERVICE_KEY` >= 32 chars. Used by a MediaMake-hosted MCP proxy (not integrated on this branch).
2. Bearer personal access token (`wpt_...`, stored only as SHA-256).
3. Session cookie (HMAC-signed, `WRITEPAD_SESSION_SECRET`).
4. `mediamake-session`: reuses MediaMake's `session_token` cookie via `GET {MEDIAMAKE_URL}/api/me` (verified only against a stand-in).
Sign-in: dev login (`WRITEPAD_DEV_AUTH`, ignored in production) or MediaMake OAuth (`WRITEPAD_AUTH=mediamake`). Identity is always a derived owner id; every storage query carries `ownerId`, so another user's id is "not found" (404).

## Data and where sensitive data lives
- User text (projects, documents, revisions): MongoDB (`wp_nodes.content`, `wp_revisions.content`). Not encrypted at rest by the app (relies on the database's encryption).
- AI provider keys: `wp_settings`, AES-256-GCM, key derived from `WRITEPAD_ENCRYPTION_SECRET` + owner id. Never returned by the API.
- Tokens: `wp_tokens` (hash only). Sessions: stateless signed cookie (no server-side revocation list).
- Prompts: the open document and context documents are sent to the user's chosen AI provider.

## External dependencies
MongoDB; AI providers (user's key, outbound HTTPS); MediaMake (`/api/me`, OAuth) when integrated; Google Fonts at build time only.

## Process state (matters for scaling)
Process-local: rate-limit counters (`globalThis.__wpHits`), file-storage adapter (dev only), WASM instance cache. Everything else is in MongoDB. Consequence: horizontal scale needs a shared rate limiter.

## Known absences found while mapping (feed the fix list)
No health/readiness route, no request-ID/structured logging, no metrics, no CI workflow for this app, no AI-call timeout setting beyond the abort signal, no session revocation, no account/data deletion route.
