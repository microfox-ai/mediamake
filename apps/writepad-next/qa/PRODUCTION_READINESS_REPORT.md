# Writepad: production readiness report

Branch `prod-readiness` (local, never pushed). Everything below was run on one Windows 11 laptop (8 logical cores,
Node 22.16, MongoDB 8.3 local, Chrome). Nothing was deployed and no real service was touched.

## Verdict: **GO WITH RISKS** for a limited launch; **NO-GO** for the items under "Blocking conditions"

Writepad is sound as a single-instance, modest-scale service. The code is well covered by tests, its security
boundary held under every probe I wrote, and it survives a database outage. It is **not** proven for the things in
"Not verified", and two of those would hurt a real launch.

### Blocking conditions (do not launch widely until these are settled)
1. **Real AI has never been run.** No provider key was available. Autocomplete, alternatives and "Continue writing" were tested
   only against the built-in mock model. Treat the whole AI path as unverified until someone runs `scripts/real-ai-check.mjs`
   with a real key (it reads keys from the environment only; a paid call, cost is small but not zero).
2. **More than one instance.** The rate limiter is per instance, so N instances multiply every limit by N. Fixing that needs a
   shared store (Redis or similar: a paid service). **I did not add one: that is your decision.** Running one instance, or
   accepting the weaker limit, is the alternative. Multi-instance behaviour was not tested at all.
3. **Never run on a real host or in CI.** No Vercel, Atlas, or GitHub Actions run happened. The CI file is a proposal.

## What was run, and the result

| Check | Result | How to reproduce |
|---|---|---|
| Unit + integration tests | **601 passed** (29 files), including 12+ storage tests against a real `mongod` | `npx vitest run` |
| Browser end-to-end (real Chrome, 31 tests) | **31 of 31 passed** on the final code (529 s). Earlier runs had test-side faults, listed below | `npx vitest run --config vitest.e2e.config.ts` (stop dev servers first, about 10 min) |
| Rust core | 14 tests pass; clippy `-D warnings` and `fmt --check` clean | in `crates/`: `cargo test`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check` |
| Type check | clean | `npx tsc --noEmit` |
| Static analysis | ESLint (typescript-eslint, security, react-hooks, next): **0 errors, 37 warnings** (mostly "non-literal filename" in the dev file adapter and CLI) | `npm run lint` |
| Coverage, server + core code | **90.9% lines, 88.4% branches** (targets 85 / 75) | `npm run coverage` |
| Mutation testing (Stryker) | errors 100%, log 97%, replace 93%, rate-limit 79%, ZIP reader 77% | `npm run mutation` |
| Property tests (fast-check) | wrap-toggle round trip over every marker and selection; table-delimiter check equals the old regex on 20,000 random inputs | in the unit suite |
| Authorization matrix | **every route x method** (found by scanning the folder): no credentials -> 401, forged cookie/token -> 401, cookie write from another or no origin -> refused. Verified it fails when a route is made public | `tests/authz-matrix.test.ts` |
| Failure injection | production build vs a private `mongod`: **18/18** (DB dies mid-run; DB down at boot) | `node qa/chaos/db-outage.mjs` |
| Dependency audit (production) | before: 2 critical, 4 high. **After: 0 critical, 3 high, 7 moderate** | `npm audit --workspaces=false --omit=dev` |
| SBOM | 155 components, CycloneDX | `qa/sbom.cdx.json` |
| Secret scan | 0 real secrets in the full git history of these paths (pattern + entropy scan I wrote; **not** gitleaks) | |

## Bugs found and fixed (each one commit plus a regression test)

| Finding | Why it mattered | Commit |
|---|---|---|
| **Database down at boot was never recovered**: the failed connection was cached, so the app stayed broken until restarted | An outage during a deploy would have turned into a prolonged one | `08982118` |
| Database outage returned a generic 500 after 8 s | Now 503 + `Retry-After`, no connection details | `08982118` |
| **Table-delimiter regex was quadratic (ReDoS)**: a line of 100,000 spaces froze the tab for 6.5 s | A pasted or hostile document could hang a user's editor | `9ee56931` |
| Markdown italic/bold toggle corrupted text (`*x*` became `**x**`) | Silent text corruption | `b50caa5b` |
| No health or readiness endpoint | Orchestrators could not tell live from ready | `5cfb3ded` |
| No request IDs or structured logs | Incidents could not be traced | `5cfb3ded` |
| Creating a node listed the whole project (O(n)); importing n files was O(n^2) | Slowed with project size | `5036b1eb` |
| Two critical dependency advisories (`next`, `mongodb`) | Request smuggling, SRV/OIDC host bypass | `69d2ad92` |
| Missing security headers; unbounded rate-limit map | Earlier in the audit | baseline `d506ef20` |
| Many test-suite faults (shared state, clicks before hydration, wrong selectors) | Suite was flaky, not the product | `c52e062c` and later |

## Load, spike and soak (one instance, production build, throwaway database, load generator on the same machine)

Closed-loop users with **zero think time**, so 50 "users" here is far more traffic than 50 real people. Mix: 30% tree, 25% read,
25% save, 10% search, 10% revision list. SLO from `TEST_PLAN.md`: p95 under 300 ms (reads) and 500 ms (writes), error rate under 0.1%.

| Users | req/s | p50 | p95 | p99 | 5xx / network errors |
|---|---|---|---|---|---|
| 10 | 280 | 26 ms | 58 ms | 71 ms | 0 / 0 |
| 25 | 299 | 58 ms | 135 ms | 153 ms | 0 / 0 |
| 50 | 361 | 106 ms | 243 ms | 267 ms | 0 / 0 |
| 100 | 351 | 216 ms | 505 ms | 565 ms | 0 / 0 |
| 200 | 355 | 440 ms | 1,075 ms | 1,151 ms | 0 / 0 |
| 400 | 327 | 894 ms | 2,509 ms | 2,693 ms | 0 / 0 |
| 800 | 328 | 1,751 ms | 4,898 ms | 5,124 ms | 0 / 0 |
| spike: 10 -> 300 -> 10 | p95 54 -> 1,688 -> 55 ms | | | | 0 / 0, **recovered fully** |

- **SLO met** up to about 50 closed-loop users (p95 243 ms). Past that the server queues: throughput stays flat at 330-360 req/s,
  latency grows linearly, and **nothing errors or crashes even at 800 users**. That is graceful degradation.
- **Bottleneck:** the server process saturates about one CPU core (measured 110% of a core while the generator used 52%).
  One instance is one core. Scale by adding instances; the app is stateless except for the rate limiter.
- **Soak, 10 minutes at 25 users:** 0 errors; memory oscillated 138-582 MB with no upward trend. Throughput halved after minute 5
  (338 to about 170 req/s). **All endpoints slowed together, revision histories stayed tiny (max 3 per document), and the same
  trivial `/api/health` endpoint also ranged from 173 to 341 req/s on an unchanged build.** I attribute this to the laptop
  (other programs running) but did not prove it. **Treat absolute throughput as indicative only (varies 2-3x on this machine);
  the zero-error behaviour and the shape of the curve are what I trust.** An earlier run of the same code measured 94 req/s at
  50 users for the same reason.
- Database indexes (`ownerId, projectId, path` and `pathKey`) were confirmed used (IXSCAN).
- Project-size limits remain: tree and search read the whole project. At 4,000 documents the tree response is about 1 MB and search about
  150 ms. The 5,000-item cap bounds it. Fine for books and albums.

## Security

Probed on a production build with two users: user B cannot read, list, write, delete, search or see revisions of user A's project
(404, no enumeration); path traversal, absolute paths, drive letters, bidi characters, reserved Windows names, NUL, over-long paths
and `a//b` are all refused; stale writes get 409 and 10 parallel writes on one version yield exactly one winner; a 4 MB body is
refused (413); unknown fields are refused (422); CORS from another origin gets no allow header; MCP enforces the same rules.
Cookies are `HttpOnly`; AI provider keys are encrypted at rest (AES-256-GCM) and never returned or logged (tested). Security
headers (CSP in production, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, HSTS) are verified on a production build. Logs carry
no bodies, headers, keys or documents (tested). Uploaded ZIPs are parsed defensively (entry count, per-entry and total size,
CRC, no encryption, bomb guard), with 9 crafted-file tests.

OWASP-style coverage is by tests and probes I wrote, **not** by ZAP, Semgrep, gitleaks, Trivy or osv-scanner, none of which are
installed here. That is a gap, not a pass.

## Not verified (read this section)

- Real AI providers (see blocking condition 1).
- More than one instance; shared rate limiting; sticky sessions (none are needed by design, untested).
- Firefox and Safari. Chrome only.
- Accessibility with an automated checker (axe). Not run.
- Graceful shutdown on SIGTERM and in-flight requests. Not examined.
- Real MediaMake sign-in. Only a stand-in was used; the integration patch is separate and was verified only in a throw-away copy.
- GitHub Actions, Vercel, Atlas, Docker/IaC (none exist).
- A metrics endpoint (logs carry status and duration; no counters exposed).
- Session revocation, account deletion route, backups/restore drills.
- The editor's behaviour in a browser during a database outage (the code keeps a local draft; not browser-tested).
- k6 or any dedicated load tool; I used my own Node runner.

## Open items for humans

| Item | Owner |
|---|---|
| Decide on a shared rate limiter (paid service) or accept per-instance limits | you / manager |
| Run `scripts/real-ai-check.mjs` with a real provider key | you |
| Review and add the CI workflow (`qa/ci/writepad-ci.yml`) under `.github/` (single code owner); first run will need tweaks | code owner |
| Remaining advisories need major upgrades (next 16, ai 6): 3 high (`@fastify/busboy`, `postcss`, `undici`), 7 moderate | later PR |
| Google Fonts are fetched at build time: one transient failure broke a build; retry in CI or self-host fonts | later |
| Two untracked files left alone on purpose: root `WRITEPAD_HANDOVER.md` and a chat-export `.txt` in `apps/writepad-next` | you |
| Licences: two image-library packages are `LGPL-3.0-or-later` (`sharp` prebuilt binaries, via Next); check this is acceptable | legal |

## Files

`qa/SYSTEM_MAP.md`, `THREAT_MODEL.md`, `TEST_PLAN.md`, `PROGRESS.md` (findings with status), `RUNBOOK.md`, `ci/writepad-ci.yml`,
`chaos/db-outage.mjs`, `load/serve.mjs` + `load/load.mjs`, `sbom.cdx.json`, this report. Commits: `git log --oneline d506ef20..prod-readiness`.
