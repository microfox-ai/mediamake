import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { replaceInProject } from '@/lib/server/services/replace';
import { idSchema, projectParams } from '@/lib/server/schemas';

export const POST = defineRoute({
  params: projectParams,
  body: z.strictObject({
    find: z.string().min(1).max(200), replace: z.string().max(2000),
    caseSensitive: z.boolean().optional(), wholeWord: z.boolean().optional(), nodeIds: z.array(idSchema).max(500).optional(),
    apply: z.boolean(),
  }),
  output: z.object({
    applied: z.boolean(), totalMatches: z.number(), truncated: z.boolean(),
    documents: z.array(z.object({ nodeId: z.string(), path: z.string(), count: z.number(), status: z.enum(['preview', 'changed', 'conflict', 'too_large', 'failed']), samples: z.array(z.object({ line: z.number(), before: z.string(), after: z.string() })) })),
  }),
  handler: async ({ principal, params, body }) => replaceInProject(makeCtx(principal), params.projectId, body),
});
