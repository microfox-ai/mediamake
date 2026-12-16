import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const isProd = () => process.env.NODE_ENV === 'production';
export const dataDir = () => path.resolve(process.env.WRITEPAD_DATA_DIR ?? '.data');

/** Dev only: a random secret kept in .data so sessions survive restarts. */
function devSecret(name: string): string {
  const dir = dataDir();
  const file = path.join(dir, `dev-${name}.secret`);
  if (existsSync(file)) return readFileSync(file, 'utf8');
  mkdirSync(dir, { recursive: true });
  const s = randomBytes(32).toString('base64url');
  writeFileSync(file, s, { mode: 0o600 });
  return s;
}

/** A required secret. In production it must come from the environment; there is no default. */
export function secret(envName: 'WRITEPAD_SESSION_SECRET' | 'WRITEPAD_ENCRYPTION_SECRET'): string {
  const v = process.env[envName];
  if (v && v.length >= 32) return v;
  if (isProd()) throw new Error(`${envName} must be set (at least 32 characters) in production`);
  return devSecret(envName.toLowerCase());
}

/** Derives a purpose-specific key so one secret never serves two jobs. */
export const deriveKey = (envName: Parameters<typeof secret>[0], purpose: string): Buffer =>
  createHash('sha256').update(`${purpose}\0${secret(envName)}`).digest();
