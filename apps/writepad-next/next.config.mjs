/** @type {import('next').NextConfig} */
const nextConfig = {
  // Standalone app inside the MediaMake monorepo: do not guess the repo root.
  outputFileTracingRoot: import.meta.dirname,
  // API routes read the WASM bytes from disk, so include them in a production trace.
  outputFileTracingIncludes: { '/api/**/*': ['./lib/core/wasm-gen/**/*'] },
  serverExternalPackages: ['mongodb'],
  poweredByHeader: false,
};
export default nextConfig;
