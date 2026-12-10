import { NextResponse, NextRequest } from 'next/server';
import { ApiKeyInfo } from './app/types/db';
import { Redis } from '@upstash/redis';
import { CrudHash } from '@microfox/db-upstash';

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

const sessionStore = new CrudHash<any>(redis, 'sessions');
// OAuth access tokens from /oauth/token, stored by SHA-256 (see lib/mcp/oauth.ts).
const accessTokenStore = new CrudHash<any>(redis, 'oauthAccessTokens');

// Same as lib/mcp/oauth.ts's sha256 (base64url, no padding), with Web Crypto
// because middleware runs on the edge runtime.
async function sha256(value: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * The user behind an OAuth access token, or null. Signed-in apps (the Browse
 * Hack extension) call the API with these. A token stands for one of the
 * user's API keys and stops working when that key is disabled; the app then
 * refreshes it and gets another working key of the user's.
 */
async function oauthCaller(bearer: string, apiKeyStore: CrudHash<ApiKeyInfo>) {
  const grant = await accessTokenStore.get(await sha256(bearer));
  if (!grant || !(grant.expires > Date.now())) return null;
  if (!grant.apiKey) {
    // `next dev` with DEV_API_KEY issues grants without a key.
    return process.env.NODE_ENV === 'development' ? { clientId: grant.clientId as string, apiKey: undefined } : null;
  }
  const key = await apiKeyStore.get(grant.apiKey);
  if (!key?.isValid || key.clientId !== grant.clientId) return null;
  return { clientId: key.clientId, apiKey: key.apiKey };
}

export default async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isWebhook = pathname.startsWith('/api/webhooks/');
  
  // console.log(`[Middleware] ========================================`);
  // console.log(`[Middleware] Request to: ${pathname}`);
  // console.log(`[Middleware] Is webhook: ${isWebhook}`);
  
  // --- 1. Session Authentication Pre-Check (for API calls from UI) ---
  const sessionId = request.cookies.get('session_token')?.value;
  // console.log(`[Middleware] Session ID from cookie: ${sessionId ? 'Present' : 'Missing'}`);
  
  if (sessionId) {
    const session = await sessionStore.get(sessionId);
    if (session && session.expires > Date.now()) {
      // If a valid session exists, authenticate the request and bypass API key logic.
      // console.log(`[Middleware] ✅ Valid session found for client: ${session.clientId}`);
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set('x-client-id', session.clientId);
      return NextResponse.next({
        request: {
          headers: requestHeaders,
        },
      });
    }
    // console.log(`[Middleware] Session invalid or expired`);
  }

  // --- 2. Original, Unmodified API Key Authentication Logic ---
  // If no valid session was found, proceed with the traditional API key validation.
  const apiKey = request.headers.get('Authorization');
  // console.log(`[Middleware] Authorization header: ${apiKey ? `Present (${apiKey.substring(0, 20)}...)` : 'Missing'}`);
  
  let bearer = apiKey?.split(' ')[1];
  // console.log(`[Middleware] Bearer token extracted: ${bearer ? `Yes (length: ${bearer.length})` : 'No'}`);

  if (
    (process.env.NODE_ENV === 'development' &&
      !!process.env.DEV_API_KEY &&
      process.env.DEV_API_KEY !== '') &&
    !bearer
  ) {
    // In development, use the API key from environment variables
    // console.log(`[Middleware] Using DEV_API_KEY from environment`);
    const devApiKey = process.env.DEV_API_KEY;
    if (devApiKey) {
      bearer = devApiKey;
    }
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-client-id', process.env.NEXT_PUBLIC_DEV_CLIENT_ID ?? 'dev');
    // console.log(`[Middleware] ✅ Dev mode authenticated`);
    return NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
    //return NextResponse.next();
  }

  // Only allow api/remotion, api/transcribe & api/transcriptions routes
  if (
    !pathname.startsWith('/api/') &&
    !pathname.startsWith('/api/transcribe') &&
    !pathname.startsWith('/api/transcriptions') &&
    !pathname.startsWith('/api/studio') &&
    !pathname.startsWith('/api/presets') &&
    !pathname.startsWith('/api/preset-data') &&
    process.env.NODE_ENV === 'production'
  ) {
    // console.error(`[Middleware] ❌ Path not allowed: ${pathname}`);
    return NextResponse.json({ error: 'Unauthorized', reason: 'Path not allowed' }, { status: 401 });
  }

  if (!bearer) {
    // console.error(`[Middleware] ❌ REJECTION REASON: No Bearer token found`);
    // console.error(`[Middleware] ❌ Authorization header was: ${apiKey || 'null'}`);
    return NextResponse.json(
      { error: 'Unauthorized ( No API Key provided )', reason: 'Missing Bearer token in Authorization header' },
      { status: 401 },
    );
  }

  // console.log(`[Middleware] Looking up API key in store...`);
  // console.log(`[Middleware] Bearer token first 20 chars: ${bearer.substring(0, 20)}`);
  
  const apiKeyStore = new CrudHash<ApiKeyInfo>(redis, 'apiKeys');

  const apiKeyInfo = await apiKeyStore.get(bearer);
  // console.log(`[Middleware] API key lookup result: ${apiKeyInfo ? 'Found' : 'Not found'}`);
  
  if (apiKeyInfo) {
    // console.log(`[Middleware] API key isValid: ${apiKeyInfo.isValid}`);
    // console.log(`[Middleware] API key clientId: ${apiKeyInfo.clientId}`);
  }
  
  if (!apiKeyInfo) {
    const caller = await oauthCaller(bearer, apiKeyStore);
    if (caller) {
      // Routes see the same request as with the API key the token stands for.
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set('x-client-id', caller.clientId);
      if (caller.apiKey) requestHeaders.set('Authorization', `Bearer ${caller.apiKey}`);
      else requestHeaders.delete('Authorization');
      return NextResponse.next({ request: { headers: requestHeaders } });
    }
  }

  if (!apiKeyInfo || !apiKeyInfo.isValid) {
    // console.error(`[Middleware] ❌ REJECTION REASON: ${!apiKeyInfo ? 'API key not found in store' : 'API key found but marked as invalid'}`);
    // console.error(`[Middleware] ❌ Bearer token: ${bearer}`);
    return NextResponse.json(
      { 
        error: 'Unauthorized ( Invalid API Key provided )', 
        reason: !apiKeyInfo ? 'API key not found in database' : 'API key is marked as invalid',
        hint: 'Make sure the API key exists in your database and isValid is true'
      },
      { status: 401 },
    );
  }

  // Pass the clientId as a header to the next request
  // console.log(`[Middleware] ✅✅✅ Authentication successful for client: ${apiKeyInfo.clientId}`);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-client-id', apiKeyInfo.clientId);
  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  /*
   * Match all API routes except for the ones starting with:
   * - login (the login API route)
   * - signup (the signup API route)
   * - auth (sign-in with email, Google and GitHub; these routes read the
   *   session cookie themselves, see lib/auth/http.ts)
   * - session (the session API route)
   * - dev-session (development-only auto login)
   * - dev-lyrics (development-only file access for the public /remotion-editor page)
   * - dev-reveal (development-only "Show in Finder" for the public /file-revision page)
   * - dev-library (development-only media library export for the public /library page)
   * - dev-ladder (development-only folder access for the public /stem-player and /transcript-cleaner pages)
   * - catalog (product catalog: browsable signed out; the routes resolve the
   *   viewer themselves and never trust x-client-id, see lib/access)
   * - feedback-hook (the feedback fix workflow in GitHub Actions; the route
   *   checks FEEDBACK_HOOK_SECRET itself)
   * - space/github/webhook (GitHub's deliveries to MediaMake's GitHub App; the
   *   route checks their signature with GITHUB_APP_WEBHOOK_SECRET itself)
   * - library/sync/cron (Vercel's hourly call for the collections that sync
   *   their store links by themselves; the route checks CRON_SECRET itself
   *   and never reads x-client-id)
   *
   * Note: Webhooks are NOT excluded - they use API key authentication too!
   */
  matcher: '/api/((?!login|signup|auth|session|dev-session|dev-lyrics|dev-reveal|dev-library|dev-ladder|catalog|feedback-hook|space/github/webhook|library/sync/cron).*)',
};
