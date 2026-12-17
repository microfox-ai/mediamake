// Starts the PRODUCTION build against a throwaway MongoDB database, with random one-off secrets that exist only in
// this process's environment. Local use only. Usage: node qa/load/serve.mjs [port]   (run `npm run build` first)
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const port = process.argv[2] ?? '3300';
const hex = () => randomBytes(32).toString('hex');
const db = `wp_qa_${Date.now()}`;
const env = {
  ...process.env, NODE_ENV: 'production', PORT: port,
  WRITEPAD_STORAGE: 'mongo', WRITEPAD_MONGODB_URI: process.env.QA_MONGODB_URI ?? 'mongodb://127.0.0.1:27017', WRITEPAD_MONGODB_DB: db,
  WRITEPAD_SESSION_SECRET: hex(), WRITEPAD_ENCRYPTION_SECRET: hex(), WRITEPAD_SERVICE_KEY: hex(),
  WRITEPAD_ALLOWED_ORIGINS: `http://127.0.0.1:${port}`, WRITEPAD_PUBLIC_URL: `http://127.0.0.1:${port}`,
};
// The runner needs the service key and DB name; they go to a file in the OS temp folder (never in the repo).
const dir = path.join(tmpdir(), 'wp-qa'); mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, `serve-${port}.json`), JSON.stringify({ port, db, serviceKey: env.WRITEPAD_SERVICE_KEY, mongo: env.WRITEPAD_MONGODB_URI }), { mode: 0o600 });
console.log(`writepad (production build) on http://127.0.0.1:${port}, database ${db}; connection file ${path.join(dir, `serve-${port}.json`)}`);
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', port], { env, stdio: 'inherit' });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill(s));
child.on('exit', (c) => process.exit(c ?? 0));
