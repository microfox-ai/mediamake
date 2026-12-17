# Writepad test plan

Environment facts that shape the plan (measured on this machine, Windows 11, Node 22.16, local `mongod` 8.3, no Docker/WSL distro, no k6/Semgrep/gitleaks/Trivy/osv-scanner installed):
- Containers are unavailable, so "Testcontainers" is replaced by a throwaway local `mongod` on a private port (the repo's tests already do this, `tests/helpers.ts`). Failure injection that Toxiproxy would do is done with a small TCP proxy script and by stopping that `mongod`.
- Load tool: a Node script (`qa/load/`), since k6 is not installed. Same metrics (rps, p50/p95/p99, errors).
- Scanners that cannot run here are listed in the report as NOT RUN with the substitute used.

## SLOs (proposed defaults for a single-user-at-a-time writing app; none were specified)
| SLO | Target |
|---|---|
| Read API (tree, document, search) p95 | <= 300 ms at 50 concurrent users, one instance |
| Write API (autosave) p95 | <= 500 ms at 50 concurrent users |
| Error rate (5xx + network) under load | < 0.1 % |
| Zero data loss | a save that returned 200 is readable after restart; a stale write never overwrites |
| Availability (service, excluding platform) | 99.9 %, needs health/readiness (missing today) |
| Memory | no growth > 10 % over a 30-minute soak at steady load |
| Throughput headroom | >= 200 req/s per instance (measured baseline: ~230) |

## Risk matrix (L = likelihood, I = impact, 1-5)
| Component | L | I | Score | Why |
|---|---|---|---|---|
| Authorization / ownership (all routes, MCP) | 3 | 5 | 15 | A single missed owner filter leaks writing |
| Save path: version CAS, merge, revisions | 3 | 5 | 15 | Silent data loss is the worst outcome |
| ZIP import / replace (new code) | 4 | 4 | 16 | New untrusted-input parsers, not yet field tested |
| Preview <-> Markdown sync | 4 | 4 | 16 | Lossy round trips corrupt text |
| Rate limiting / DoS | 4 | 3 | 12 | In-memory, per instance |
| AI routes (cost, injection, streaming) | 3 | 3 | 9 | Real providers never run |
| Auth bridges (MediaMake) | 3 | 4 | 12 | Never run against the real MediaMake |
| Secrets / logging | 2 | 5 | 10 | Must not leak keys |
| Storage (Mongo) failure behaviour | 3 | 4 | 12 | Untested outage handling |
| UI accessibility / responsive | 3 | 2 | 6 | |

## Test types: run or skip, and why
| Type | Decision | Justification |
|---|---|---|
| Unit (Vitest) | Run, extend | Exists (440); extend to cover gaps found |
| Property-based (fast-check) | Run, add devDependency | Core invariants: path validation, merge/diff, replace, ZIP round trip, block sync |
| Integration vs real DB | Run | Real local `mongod`; the suite already runs every service test on file and Mongo |
| API tests, every endpoint x {anon, user, other user} | Run, new generated matrix | Highest-scoring risk |
| Schema fuzzing | Run, custom | No OpenAPI spec exists; generate cases from the zod schemas instead of Schemathesis |
| E2E (Playwright, Chromium) | Run | Exists; fix flakiness, add replace/export journeys. Firefox/WebKit browsers are not installed: NOT RUN unless installable |
| Coverage gate | Run (`@vitest/coverage-v8`) | Targets: 85 % lines / 75 % branches on `lib/server` and `lib/core` |
| Mutation testing | Run on critical modules only (path, merge, replace, exchange, ownership) | Proves tests catch bugs; full-app run is too slow on this machine |
| SAST | Run what fits Node: ESLint + `eslint-plugin-security` + `typescript-eslint` strict; Semgrep not installable on Windows -> NOT RUN | |
| Secret scan | Run with a custom full-history scan (regexes + entropy) since gitleaks is absent | Report states it is a substitute |
| Dependency audit | Run `npm audit`, SBOM via `npm sbom` | |
| Docker/IaC scans | SKIP: no Dockerfile or IaC exists for this app | Report as a gap for the deployer |
| DAST | Run a ZAP-style baseline with a custom crawler/prober if ZAP is not installable; state it is not ZAP | |
| Load / stress / spike / soak | Run, Node load script, local only | See SLOs |
| Failure injection | Run: stop `mongod`, TCP proxy with latency/cut | |
| Concurrency / idempotency | Run | Parallel writes, double-submit of import and replace |
| Accessibility | Run axe-core via Playwright | |
| Penetration test, compliance review | SKIP (needs humans) | Listed under "needs humans" |
