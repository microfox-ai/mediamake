import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { duplicateNode } from '@/lib/server/services/nodes';
import { nodeOut, nodeParams } from '@/lib/server/schemas';

export const POST = defineRoute({
  params: nodeParams,
  output: nodeOut,
  handler: async ({ principal, params }) => duplicateNode(makeCtx(principal), params.projectId, params.nodeId),
});
