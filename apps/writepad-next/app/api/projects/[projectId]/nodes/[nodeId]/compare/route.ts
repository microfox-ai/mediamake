import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { compareRevisions } from '@/lib/server/services/revisions';
import { idSchema, nodeParams } from '@/lib/server/schemas';

export const GET = defineRoute({
  params: nodeParams,
  query: z.strictObject({ from: idSchema, to: z.union([idSchema, z.literal('current')]).default('current') }),
  output: z.object({
    from: z.object({ id: z.string(), version: z.number() }),
    to: z.object({ id: z.string(), version: z.number() }),
    hunks: z.array(z.object({ tag: z.string(), old_start: z.number(), old_len: z.number(), new_start: z.number(), new_len: z.number() })),
    words: z.array(z.object({ tag: z.string(), text: z.string() })),
  }),
  handler: async ({ principal, params, query }) => compareRevisions(makeCtx(principal), params.projectId, params.nodeId, query.from, query.to),
});
