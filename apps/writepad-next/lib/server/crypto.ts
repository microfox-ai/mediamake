import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { deriveKey } from './env';

/**
 * Encrypts a secret (a user's AI provider key) for storage: AES-256-GCM, a fresh
 * random IV per value, and a key derived per user, so a stolen row is useless
 * without WRITEPAD_ENCRYPTION_SECRET and cannot be replayed into another account
 * (the owner id is authenticated as extra data).
 */
export function encryptSecret(plain: string, ownerId: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey('WRITEPAD_ENCRYPTION_SECRET', `ai-keys:${ownerId}`), iv);
  cipher.setAAD(Buffer.from(ownerId));
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
}

export function decryptSecret(envelope: string, ownerId: string): string {
  const [v, iv, tag, ct] = envelope.split('.');
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('bad envelope');
  const d = createDecipheriv('aes-256-gcm', deriveKey('WRITEPAD_ENCRYPTION_SECRET', `ai-keys:${ownerId}`), Buffer.from(iv, 'base64url'));
  d.setAAD(Buffer.from(ownerId));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
