# Writepad threat model (STRIDE)

## Assets
1. Users' unpublished writing (novels, lyrics): confidentiality and integrity. Loss or leak is the worst outcome.
2. Users' AI provider keys (cost and account abuse).
3. Identity: sessions, personal access tokens, service key.
4. Availability of the editor (autosave must not lose text).
5. Server secrets: `WRITEPAD_SESSION_SECRET`, `WRITEPAD_ENCRYPTION_SECRET`, `WRITEPAD_SERVICE_KEY`, Mongo URI.

## Actors
Anonymous internet user; signed-in user attacking another user; user with a stolen token; malicious document/ZIP content; compromised AI provider response; malicious dependency; insider with DB read access; automated agent (MCP client) with a valid token acting beyond intent.

## Trust boundaries
Browser <-> API (cookie or bearer) | API <-> MongoDB | API <-> AI provider (user's key, user text leaves the system) | MediaMake <-> Writepad (service key, session bridge) | WASM core inside the server process.

## STRIDE
| Threat | Example | Existing control | Gap / to test |
|---|---|---|---|
| Spoofing | forged cookie, forged PAT, wrong service key, header spoof of client id | HMAC cookie, token hash lookup, timing-safe service key, service headers ignored unless key matches | alg/format fuzzing of cookie; confirm client-id header has no effect without key |
| Tampering | write another user's doc by id; path traversal in node paths or ZIP entries; stale overwrite | owner-scoped queries, two-gate path check (TS + Rust), version compare-and-set, ZIP path checks | IDOR sweep over all 35 routes + 20 ops; ZIP slip fuzz |
| Repudiation | who changed a document (human vs agent) | revision author (human/ai/agent name) | no audit log of logins/token creation; no request IDs |
| Information disclosure | cross-user read; secrets in errors/logs; AI keys echoed; prompt injection exfiltrating context | 404 on foreign ids, error shaping, keys never returned | security headers (added on this branch); log review; prompt-injection test |
| Denial of service | huge bodies, zip bombs, regex DoS, expensive search/context on large projects, rate-limit bypass across instances, slow AI calls | body caps, zip limits, literal-only replace, node/size limits, per-principal limiter | limiter is per-instance; search/context load the whole project; no timeout on provider calls; no concurrency cap on streams |
| Elevation of privilege | token reaches ops it should not; dev login or mock AI in production; service key abuse | dev login ignored and mock AI refused in production; delete not offered over MCP | confirm over MCP that deletion/key/token ops are absent; session cannot be revoked |

## Attack surface (priority order)
1. `/api/mcp`, `/api/ops/*`, `/api/projects/*` with a bearer token (automatable, broad).
2. ZIP import and replace (new, parse untrusted input).
3. Cookie-authenticated browser routes (CSRF, XSS through document content rendered in Preview/Markdown views).
4. AI routes (cost, prompt injection, streaming resource use).
5. Auth bridges (MediaMake session/OAuth, service key).
