import { z } from 'zod';
import { makeCtx } from '@/lib/server/ctx';
import { defineRoute } from '@/lib/server/route';
import { idSchema, projectParams } from '@/lib/server/schemas';
import { compareDocuments } from '@/lib/server/services/variations';

/** Two documents of one project, side by side: used to compare variations. */
export const GET = defineRoute({
  params: projectParams,
  query: z.strictObject({ a: idSchema, b: idSchema }),
  output: z.object({
    a: z.object({ id: z.string(), path: z.string(), version: z.number() }),
    b: z.object({ id: z.string(), path: z.string(), version: z.number() }),
    hunks: z.array(z.object({ tag: z.string(), old_start: z.number(), old_len: z.number(), new_start: z.number(), new_len: z.number() })), words: z.array(z.object({ tag: z.string(), text: z.string() })),
  }),
  handler: async ({ principal, params, query }) => compareDocuments(makeCtx(principal), params.projectId, query.a, query.b),
});
