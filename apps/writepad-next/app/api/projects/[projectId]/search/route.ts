import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { searchProject } from '@/lib/server/services/search';
import { projectParams } from '@/lib/server/schemas';

export const GET = defineRoute({
  params: projectParams,
  query: z.strictObject({ q: z.string().max(200) }),
  output: z.object({ hits: z.array(z.object({ nodeId: z.string(), path: z.string(), kind: z.enum(['folder', 'doc']), nameMatch: z.boolean(), matches: z.array(z.object({ line: z.number(), text: z.string() })) })) }),
  handler: async ({ principal, params, query }) => ({ hits: await searchProject(makeCtx(principal), params.projectId, query.q) }),
});
