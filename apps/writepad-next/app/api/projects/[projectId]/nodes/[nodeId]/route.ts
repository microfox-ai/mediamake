import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { deleteNode, getNodeMeta, moveNode, setNodeMeta } from '@/lib/server/services/nodes';
import { nodeOut, nodeParams, pathSchema } from '@/lib/server/schemas';
import { authorFor } from '@/lib/server/services/documents';
import { setFinal } from '@/lib/server/services/variations';

export const GET = defineRoute({
  params: nodeParams,
  output: nodeOut,
  handler: async ({ principal, params }) => getNodeMeta(makeCtx(principal), params.projectId, params.nodeId),
});

/** Rename/move (`path`) and/or change type/context role. */
export const PATCH = defineRoute({
  params: nodeParams,
  body: z.strictObject({ path: pathSchema.optional(), type: z.string().max(40).nullable().optional(), contextRole: z.string().max(40).nullable().optional(), final: z.boolean().optional() }),
  output: nodeOut,
  handler: async ({ principal, params, body }) => {
    const ctx = makeCtx(principal);
    let node = await getNodeMeta(ctx, params.projectId, params.nodeId);
    if (body.path !== undefined && body.path !== node.path) await moveNode(ctx, params.projectId, node.path, body.path);
    if (body.type !== undefined || body.contextRole !== undefined) await setNodeMeta(ctx, params.projectId, params.nodeId, { type: body.type, contextRole: body.contextRole });
    if (body.final !== undefined) await setFinal(ctx, params.projectId, params.nodeId, body.final, authorFor(ctx));
    node = await getNodeMeta(ctx, params.projectId, params.nodeId);
    return node;
  },
});

export const DELETE = defineRoute({
  params: nodeParams,
  output: z.object({ deleted: z.number() }),
  handler: async ({ principal, params }) => {
    const ctx = makeCtx(principal);
    const node = await getNodeMeta(ctx, params.projectId, params.nodeId);
    return deleteNode(ctx, params.projectId, node.path);
  },
});
