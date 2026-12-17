import { z } from 'zod';
import { makeCtx } from '@/lib/server/ctx';
import { defineRoute } from '@/lib/server/route';
import { contextUsedOut } from '@/lib/server/ai-schemas';
import { idSchema, projectParams } from '@/lib/server/schemas';
import { autocomplete } from '@/lib/server/services/ai';

export const POST = defineRoute({
  params: projectParams, rate: 'ai', maxBodyBytes: 20_000,
  body: z.strictObject({ nodeId: idSchema, before: z.string().max(6000), after: z.string().max(1500) }),
  output: z.object({ suggestion: z.string(), model: z.string().optional(), context: contextUsedOut }),
  handler: async ({ req, principal, params, body }) => autocomplete(makeCtx(principal), params.projectId, body.nodeId, body, req.signal),
});
