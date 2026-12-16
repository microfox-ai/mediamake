import { z } from 'zod';
import { providerEnum } from '@/lib/server/ai-schemas';
import { makeCtx } from '@/lib/server/ctx';
import { defineRoute } from '@/lib/server/route';
import { testConnection } from '@/lib/server/services/ai-settings';

export const POST = defineRoute({
  rate: 'ai',
  body: z.strictObject({ provider: providerEnum }),
  output: z.object({ provider: providerEnum, model: z.string(), ms: z.number() }),
  handler: async ({ principal, body }) => testConnection(makeCtx(principal), body.provider),
});
