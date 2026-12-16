import { randomBytes } from 'node:crypto';
import type { Ctx } from '../ctx';
import { newId } from '../ctx';
import { sha256 } from '../crypto';
import { conflict, notFound } from '../errors';

/** Personal access tokens: how the CLI, MCP clients and other agents act as you. Shown once, stored only as a hash. */
export async function createToken(ctx: Ctx, name: string) {
  if ((await ctx.storage.listTokens(ctx.principal.id)).length >= 20) throw conflict('token_limit', 'Token limit reached; revoke one first');
  const token = `wp_${randomBytes(30).toString('base64url')}`;
  const rec = { id: newId('tok'), ownerId: ctx.principal.id, name: name.trim(), tokenHash: sha256(token), createdAt: ctx.now().toISOString(), lastUsedAt: null };
  await ctx.storage.insertToken(rec);
  return { id: rec.id, name: rec.name, createdAt: rec.createdAt, token };
}
export async function listTokens(ctx: Ctx) { return (await ctx.storage.listTokens(ctx.principal.id)).map(({ id, name, createdAt, lastUsedAt }) => ({ id, name, createdAt, lastUsedAt })); }
export async function revokeToken(ctx: Ctx, id: string) { if (!(await ctx.storage.deleteToken(ctx.principal.id, id))) throw notFound('Token not found'); }
