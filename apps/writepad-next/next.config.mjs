/** @type {import('next').NextConfig} */
const nextConfig = {
  // Standalone app inside the MediaMake monorepo: do not guess the repo root.
  outputFileTracingRoot: import.meta.dirname,
  // API routes read the WASM bytes from disk, so include them in a production trace.
  outputFileTracingIncludes: { '/api/**/*': ['./lib/core/wasm-gen/**/*'] },
  serverExternalPackages: ['mongodb'],
  poweredByHeader: false,
  devIndicators: false, // the dev badge sits over the workspace's activity bar
  // In development the page is opened on another port (the MediaMake site on :3000 forwards /writepad here).
  allowedDevOrigins: ['localhost', '127.0.0.1'],
  // Inside MediaMake the app is served under a path (/writepad) through a rewrite there. Empty = standalone at the root.
  basePath: process.env.NEXT_PUBLIC_BASE_PATH || undefined,
};

// Standard browser protections. The CSP is production-only: the dev server needs eval for hot reload.
// 'unsafe-inline' is for the small pre-paint theme script and Next's own bootstrap; 'wasm-unsafe-eval' lets the Rust/WASM core compile.
const csp = [
  "default-src 'self'", "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self' data:", "connect-src 'self'", "worker-src 'self' blob:",
  "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join('; ');
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  ...(process.env.NODE_ENV === 'production'
    ? [{ key: 'Content-Security-Policy', value: csp }, { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' }]
    : []),
];
nextConfig.headers = async () => [{ source: '/:path*', headers: securityHeaders }];
export default nextConfig;
