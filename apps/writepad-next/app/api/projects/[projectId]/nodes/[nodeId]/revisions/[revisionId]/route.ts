import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { getRevision, labelRevision } from '@/lib/server/services/revisions';
import { revisionOut, revisionParams } from '@/lib/server/schemas';

export const GET = defineRoute({
  params: revisionParams,
  output: revisionOut,
  handler: async ({ principal, params }) => getRevision(makeCtx(principal), params.projectId, params.nodeId, params.revisionId),
});

export const PATCH = defineRoute({
  params: revisionParams,
  body: z.strictObject({ label: z.string().trim().min(1).max(80).nullable() }),
  output: revisionOut,
  handler: async ({ principal, params, body }) => {
    const ctx = makeCtx(principal);
    await labelRevision(ctx, params.projectId, params.nodeId, params.revisionId, body.label);
    return getRevision(ctx, params.projectId, params.nodeId, params.revisionId);
  },
});
