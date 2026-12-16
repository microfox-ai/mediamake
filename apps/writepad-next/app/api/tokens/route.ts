import { z } from 'zod';
import { makeCtx } from '@/lib/server/ctx';
import { forbidden } from '@/lib/server/errors';
import { defineRoute } from '@/lib/server/route';
import { createToken, listTokens } from '@/lib/server/services/tokens';

const info = z.object({ id: z.string(), name: z.string(), createdAt: z.string(), lastUsedAt: z.string().nullable() });

export const GET = defineRoute({ output: z.object({ tokens: z.array(info) }), handler: async ({ principal }) => ({ tokens: await listTokens(makeCtx(principal)) }) });

/** Returns the token ONCE. Only its hash is stored. A token cannot create other tokens. */
export const POST = defineRoute({
  body: z.strictObject({ name: z.string().trim().min(1).max(60) }),
  output: info.omit({ lastUsedAt: true }).extend({ token: z.string() }),
  handler: async ({ principal, body }) => {
    if (principal.via === 'token') throw forbidden('Tokens cannot create tokens');
    return createToken(makeCtx(principal), body.name);
  },
});
