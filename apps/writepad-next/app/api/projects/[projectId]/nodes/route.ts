import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { createNode } from '@/lib/server/services/nodes';
import { nodeOut, pathSchema, projectParams } from '@/lib/server/schemas';

export const POST = defineRoute({
  params: projectParams,
  body: z.strictObject({
    path: pathSchema,
    kind: z.enum(['folder', 'doc']),
    type: z.string().max(40).nullable().optional(),
    contextRole: z.string().max(40).nullable().optional(),
    content: z.string().max(2_000_000).optional(),
  }),
  output: nodeOut,
  handler: async ({ principal, params, body }) => createNode(makeCtx(principal), params.projectId, body),
});
