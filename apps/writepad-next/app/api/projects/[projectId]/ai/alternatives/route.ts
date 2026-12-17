import { z } from 'zod';
import { makeCtx } from '@/lib/server/ctx';
import { defineRoute } from '@/lib/server/route';
import { contextUsedOut } from '@/lib/server/ai-schemas';
import { idSchema, projectParams } from '@/lib/server/schemas';
import { alternatives } from '@/lib/server/services/ai';

export const POST = defineRoute({
  params: projectParams, rate: 'ai', maxBodyBytes: 20_000,
  body: z.strictObject({ nodeId: idSchema, selection: z.string().min(1).max(400), before: z.string().max(3000), after: z.string().max(1500) }),
  output: z.object({ alternatives: z.array(z.string()), model: z.string(), context: contextUsedOut }),
  handler: async ({ req, principal, params, body }) => alternatives(makeCtx(principal), params.projectId, body.nodeId, body, req.signal),
});
