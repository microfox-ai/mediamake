import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { saveDocument } from '@/lib/server/services/documents';
import { nodeOut, nodeParams } from '@/lib/server/schemas';

/** Version-checked save. `baseVersion` is mandatory: there is no blind overwrite. */
export const PUT = defineRoute({
  params: nodeParams,
  body: z.strictObject({
    content: z.string().max(2_000_000),
    baseVersion: z.number().int().min(1),
    kind: z.enum(['autosave', 'save']).optional(),
    note: z.string().max(200).optional(),
    agentName: z.string().max(60).optional(),
  }),
  output: z.object({ node: nodeOut, changed: z.boolean(), merged: z.boolean() }),
  handler: async ({ principal, params, body }) => saveDocument(makeCtx(principal), params.projectId, params.nodeId, body),
});
