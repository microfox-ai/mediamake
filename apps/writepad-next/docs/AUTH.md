# Authentication

## Who can sign in how

| Method | Where it works |
|---|---|
| Development sign-in (pick a name) | only when `NODE_ENV` is not `production` **and** `WRITEPAD_DEV_AUTH=1`. In production the route answers 404. |
| Sign in with MediaMake | when `WRITEPAD_AUTH=mediamake` and configured (below) |
| Personal access token (`wp_...`) | CLI, MCP and scripts; created by a signed-in person on `/settings` |

After any sign-in, Writepad issues its **own** session cookie (`wp_session`: signed, HttpOnly, SameSite=Lax, Secure in production, 7 days).
Cookie-authenticated writes also need a matching `Origin` (CSRF check).

## What MediaMake offers (read from `apps/mediamake`, nothing assumed)

- A standard OAuth 2.1 provider: `/oauth/authorize` (signs the person in with MediaMake's normal login, asks "Allow"), `/oauth/token`,
  `/oauth/register` (dynamic client registration), `/oauth/revoke`. Authorization code + **PKCE S256 only**.
  Redirect URIs must be https (or loopback http).
- `GET /api/me` with `Authorization: Bearer <access token>` answers `{ clientId, name?, email?, tier, isAdmin }`. This exists and is the
  intended "who is this token" call.
- **Caveat that shapes the design:** there is no OpenID id_token and no narrow scope. An access token "stands for one of the user's API
  keys", so it can do whatever the account can do in MediaMake. Writepad only needs to know who the person is.

## What Writepad does with it (`lib/server/mediamake-auth.ts`)

1. `GET /api/auth/mediamake/start`: makes a random `state` and PKCE verifier, keeps them in a signed, HttpOnly, 10-minute cookie
   bound to this browser, and redirects to MediaMake's `/oauth/authorize` (S256 challenge, our exact configured redirect address).
2. `GET /api/auth/mediamake/callback`: checks the cookie, compares `state` in constant time, checks `iss` (RFC 9207), exchanges the
   code with the verifier, calls `/api/me` **once**, then **revokes the access and refresh tokens** and forgets them. No MediaMake
   token is stored, logged or sent to the browser.
3. It maps the MediaMake account to a Writepad user id `mm_<32 hex of sha256("mediamake:" + clientId)>` (stable, cannot be typed
   as a development name), issues the Writepad session, and redirects to a validated same-site path.
4. Any failure redirects to `/login?error=<short reason>`; provider text is never shown.

`WRITEPAD_MEDIAMAKE_ALLOWED_TIERS=cohort,admin` optionally limits who may sign in by MediaMake membership tier.

## Set it up (one time per address)

1. Decide where Writepad will be reachable, e.g. `https://writepad.example` (https required in production).
2. Register Writepad as a client. This sends a request to MediaMake's `/oauth/register`, so it only runs when you add `--yes`:
   ```bash
   node scripts/register-mediamake-client.mjs --public-url https://writepad.example          # shows what it would send
   node scripts/register-mediamake-client.mjs --public-url https://writepad.example --yes    # registers, prints the client id
   ```
3. Set `WRITEPAD_AUTH=mediamake`, `MEDIAMAKE_URL`, `MEDIAMAKE_OAUTH_CLIENT_ID`, `WRITEPAD_PUBLIC_URL`, plus the two production secrets.
   If anything is missing the sign-in answers 503 with a generic message and logs the reason.

## Verified and not verified

- Verified by automated tests against a **fake MediaMake** that enforces PKCE, single-use codes, client id and redirect checks:
  state/cookie binding, replay, wrong issuer, stolen code, provider failure, token revocation, no token leakage, tier limit,
  production cookie flags, dev sign-in absent in production.
- **Not verified against the real MediaMake.** The consent screen text, a real registration, and the real `/api/me` and revoke
  responses have not been exercised, because registering writes to a production system and was not authorised.
- Suggested follow-up for the MediaMake team (we do not change `apps/mediamake`): a narrow `openid`/identity-only scope or a
  userinfo token, so a sign-in does not need to hold an account-wide credential even briefly.
