import { z } from 'zod';
import { makeCtx } from '@/lib/server/ctx';
import { forbidden } from '@/lib/server/errors';
import { defineRoute } from '@/lib/server/route';
import { idSchema } from '@/lib/server/schemas';
import { revokeToken } from '@/lib/server/services/tokens';

export const DELETE = defineRoute({
  params: z.strictObject({ tokenId: idSchema }),
  output: z.object({ revoked: z.literal(true) }),
  handler: async ({ principal, params }) => {
    if (principal.via === 'token') throw forbidden('Tokens cannot revoke tokens');
    await revokeToken(makeCtx(principal), params.tokenId);
    return { revoked: true as const };
  },
});
