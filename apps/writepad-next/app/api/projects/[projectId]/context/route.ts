import { z } from 'zod';
import { makeCtx } from '@/lib/server/ctx';
import { defineRoute } from '@/lib/server/route';
import { idSchema, projectParams } from '@/lib/server/schemas';
import { selectContext } from '@/lib/server/services/context';

/** The background the AI would be given for some text. Also what MCP and the CLI call. No AI provider involved. */
export const POST = defineRoute({
  params: projectParams, maxBodyBytes: 20_000,
  body: z.strictObject({ query: z.string().max(4000), excludeNodeId: idSchema.optional(), budgetChars: z.number().int().min(500).max(40_000).optional() }),
  output: z.object({ items: z.array(z.object({ path: z.string(), role: z.string(), roleLabel: z.string(), reason: z.enum(['always', 'relevant']), text: z.string() })), usedChars: z.number(), budgetChars: z.number() }),
  handler: async ({ principal, params, body }) => selectContext(makeCtx(principal), params.projectId, body),
});
