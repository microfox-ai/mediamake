import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { restoreRevision } from '@/lib/server/services/documents';
import { nodeOut, revisionParams } from '@/lib/server/schemas';

/** Writes the old text as a NEW version. History is never removed. */
export const POST = defineRoute({
  params: revisionParams,
  body: z.strictObject({ baseVersion: z.number().int().min(1) }),
  output: z.object({ node: nodeOut, changed: z.boolean(), merged: z.boolean() }),
  handler: async ({ principal, params, body }) => restoreRevision(makeCtx(principal), params.projectId, params.nodeId, params.revisionId, body.baseVersion),
});
