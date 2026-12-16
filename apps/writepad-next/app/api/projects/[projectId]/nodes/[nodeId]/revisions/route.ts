import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { authorFor } from '@/lib/server/services/documents';
import { createRevision, listRevisions } from '@/lib/server/services/revisions';
import { nodeParams, revisionMetaOut, revisionOut } from '@/lib/server/schemas';

export const GET = defineRoute({
  params: nodeParams,
  output: z.object({ revisions: z.array(revisionMetaOut) }),
  handler: async ({ principal, params }) => ({ revisions: await listRevisions(makeCtx(principal), params.projectId, params.nodeId) }),
});

/** A manual snapshot of the document as it is now, optionally named (e.g. "Final"). */
export const POST = defineRoute({
  params: nodeParams,
  body: z.strictObject({ label: z.string().trim().min(1).max(80).nullable().optional(), note: z.string().max(200).optional(), agentName: z.string().max(60).optional() }),
  output: revisionOut,
  handler: async ({ principal, params, body }) => {
    const ctx = makeCtx(principal);
    return createRevision(ctx, params.projectId, params.nodeId, body, authorFor(ctx, body.agentName));
  },
});
