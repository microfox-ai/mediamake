# Writepad

A Markdown-first writing workspace for novelists, lyricists and anyone who keeps a project as a tree of documents.
You write in a **Preview** editor or in plain **Markdown**; the Markdown text is always the one true copy, and Preview
never rewrites a part you did not touch. History, AI help (your own provider key), an MCP endpoint and a CLI let
people and AI agents work on the same project.

Status and honest limits are in [docs/STATUS.md](docs/STATUS.md), the requirement-by-requirement check in [docs/ACCEPTANCE_AUDIT.md](docs/ACCEPTANCE_AUDIT.md), and hosting notes in [docs/DEPLOY.md](docs/DEPLOY.md). Read those before relying on anything.

## What is where

| Part | Where |
|---|---|
| Web app (Next.js 15, React 19, Tailwind 4) | `app/`, `components/` |
| Editors (Tiptap Preview, CodeMirror Markdown, block-preserving sync) | `lib/editor/` |
| Services (all business rules) | `lib/server/services/` |
| One list of agent operations (MCP, HTTP and CLI all run it) | `lib/server/operations.ts` |
| Every API route goes through one wrapper | `lib/server/route.ts` (`defineRoute`) |
| Storage: MongoDB and a durable local file adapter | `lib/server/storage/` |
| Rust document engine (paths, hashes, diffs, merge, edits, blocks), built to WebAssembly | `../../crates/writepad-core` |
| CLI | `cli/` |
| Tests | `tests/` (unit, HTTP, services), `e2e/` (real browser) |

## Run it locally

You need Node 22+, and the Rust toolchain for the WebAssembly build.

```bash
# 1. Rust (once): https://rustup.rs , then
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked

# 2. Install. IMPORTANT: inside this folder, with --workspaces=false (see "Known blocker" below).
cd apps/writepad-next
npm install --workspaces=false

# 3. Configure
cp .env.example .env.local          # defaults are fine for development

# 4. Start (builds the WebAssembly module first if it is missing)
npm run dev                          # http://localhost:3100
```

Open http://localhost:3100/login and pick any name. Each name is a separate account with its own projects.
The development sign-in is turned off whenever `NODE_ENV=production`.

**As a MediaMake feature** (one site, one login; see `docs/INTEGRATION.md`): `npm run dev:integrated`, then open
http://localhost:3000, sign in with any name and click **Writepad**. That runs a clearly labelled stand-in for MediaMake's login on :3000
(the real MediaMake needs its own Redis credentials) and Writepad on :3100 under `/writepad`.

On Windows, put `%USERPROFILE%\.cargo\bin` on `PATH` (Git Bash: `export PATH="$USERPROFILE/.cargo/bin:$PATH"`).

### Known blocker for merging

`apps/*` is part of the repository's npm workspaces, so adding this app makes `npm ci` at the repository root fail
("Missing: writepad-next from lock file"). Installing with `--workspaces=false` writes this app's own
`package-lock.json` and leaves the root one alone, which is what the repository rules require. Before this can merge,
a `deps/` pull request must add the app to the root lockfile. That change is prepared and checked in `docs/deps-pr/`
(a patch plus the exact steps); it is not applied here because the lockfile may change only in a `deps/<what>` PR.

## Configuration

All settings are environment variables; `.env.example` lists them with comments. The important ones:

| Variable | Meaning |
|---|---|
| `WRITEPAD_STORAGE` | `file` (default, development, one process) or `mongo` (required in production) |
| `WRITEPAD_MONGODB_URI`, `WRITEPAD_MONGODB_DB` | MongoDB connection |
| `WRITEPAD_SESSION_SECRET`, `WRITEPAD_ENCRYPTION_SECRET` | 32+ random characters each; **required in production** (sign cookies; encrypt users' AI keys) |
| `WRITEPAD_DEV_AUTH=1` | development sign-in; ignored in production |
| `WRITEPAD_AUTH=mediamake` and related | sign in with MediaMake: [docs/AUTH.md](docs/AUTH.md) |
| `WRITEPAD_ALLOWED_ORIGINS` | extra browser origins allowed to write with a cookie |

No secret has a default in production, and none is ever committed. Users add their own AI provider key on
`/settings`; it is encrypted on the server, shows only its last four characters afterwards, and can be deleted.

## Use it

1. Sign in, create a project (blank, novel or album: templates are only starting data; folders, types and roles are yours to change).
2. `/p/<project>` is the project browser (folders and documents of any depth). Open a document to write.
3. In the workspace: **Preview / Markdown** toggle (`Alt+M`), Quick open (`Ctrl+P`), Focus mode (`Ctrl+Shift+F`), Save (`Ctrl+S`).
   Right panel: Outline, AI, History, Variations, Info. `/` in Preview opens the block menu. Markdown tables are drawn as tables in Preview (click one to edit its source).
   **Variations** lists the documents in the open document's folder: compare any with the open one, mark one **Final** (one per folder), or keep a copy.
4. AI: add a provider key on `/settings` (Anthropic, OpenAI or Google) and press "Test connection". Then ghost-text suggestions
   appear as you pause, streaming in as they are written (**Tab** accepts, **Esc** dismisses), and "Suggest alternatives" fills in one by one and replaces only the selected words.
   The AI panel lists which project documents were sent as context, and why.

## Agents: MCP and CLI

Both use a personal access token (create one on `/settings`) and the same operations, so they behave identically to the
web app: your projects only, version-checked writes, safe paths. Details and examples: [docs/AGENTS.md](docs/AGENTS.md).

```bash
# CLI
node cli/writepad.mjs login --url http://localhost:3100 --token wp_...
node cli/writepad.mjs projects
node cli/writepad.mjs cat "My Novel" "Books/Book 1/Chapter 1.md" --json
node cli/writepad.mjs write "My Novel" "Books/Book 1/Chapter 1.md" --base 3 --file new.md
```

MCP endpoint: `POST http://localhost:3100/api/mcp` with `Authorization: Bearer wp_...` (JSON-RPC, Streamable HTTP).

## Tests

```bash
npm run type-check          # TypeScript
npm test                    # unit, service, HTTP, MCP, CLI and sign-in tests (Vitest)
npm run test:rust           # the Rust engine (cargo)
npm run test:e2e            # real browser (needs Chrome or Edge installed); starts its own server on port 3199
```

`services.mongo.test.ts` starts a throwaway local `mongod` if one is on your `PATH` and skips itself otherwise.
Changing path rules: edit `crates/writepad-core/scripts/gen-vectors.mjs`, run it, then `UPDATE_GOLDEN=1 cargo test`, and rebuild the WebAssembly
(`npm run wasm`). The same vectors are checked by Rust and by TypeScript, so the two cannot drift apart.

## Security in one paragraph

Every route is built with `defineRoute` (a test fails if one is not): authenticate, CSRF origin check for cookie writes, rate limit,
strict size-capped input, owner-scoped lookups (another user's id is simply "not found"), output shaping. Writes carry the
version they were based on; a stale write is merged only when the changes are independent, otherwise it is refused with the
current text and nothing is overwritten. Paths are checked in TypeScript and again in Rust. The rate limiter is in memory
(one process); use a shared store before running several instances.


## Look and feel

Three layers, each inspired by a tool people already know (ideas only, no code copied):

- **Outside the editor, like GitHub:** the project list and the repository browser (breadcrumbs, a file table with icons, type and AI-role badges, item counts and times, a rendered README card, an About column).
- **Inside the workspace, like Cursor:** an activity bar, the file explorer, a large editor with a document tab and path, and a right panel (Outline, AI, History, Variations, Info). Both side panels resize by dragging or with the arrow keys on the divider (Shift for bigger steps, Home/End for the limits, double-click to reset) and remember their size. Below 1024 px they become drawers. Ctrl+P finds a document, Ctrl+Shift+F is focus mode, Alt+M switches Preview and Markdown.
- **Writing, like Notion:** a quiet page, a grouped `/` menu with icons (including a Table), a toolbar over selected text (bold, italic, strikethrough, code), tables drawn as tables.

**Themes.** Light, Dark and System (follows the device, live). Choose in Settings (Appearance) or with the sun/moon/monitor switch in every top bar. The choice is kept in this browser (`localStorage` key `wp-theme`); a script in `<head>` applies it before the first paint, so there is no flash. All colours are tokens in `app/globals.css`; components never hard-code a colour, so a theme is one block of values. Markdown mode switches its syntax colours too.

### Look and feel, second pass
Screenshots of the current design are in `docs/screenshots/identity-*.png` (Light and Dark). The writing font (Serif or Sans) is a setting under Settings > Appearance, next to Light, Dark and System.
