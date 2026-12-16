import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { getTree } from '@/lib/server/services/projects';
import { nodeMetaOut, projectOut, projectParams } from '@/lib/server/schemas';

export const GET = defineRoute({
  params: projectParams,
  output: z.object({ project: projectOut, nodes: z.array(nodeMetaOut) }),
  handler: async ({ principal, params }) => getTree(makeCtx(principal), params.projectId),
});
