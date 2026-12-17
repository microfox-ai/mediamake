import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { importProject, EXCHANGE_LIMITS } from '@/lib/server/services/exchange';
import { projectOut } from '@/lib/server/schemas';

/** Creates a NEW project from a ZIP (base64). Never changes an existing project. */
export const POST = defineRoute({
  rate: 'write',
  maxBodyBytes: Math.ceil(EXCHANGE_LIMITS.zipBytes * 4 / 3) + 4_096,
  body: z.strictObject({ name: z.string().trim().min(1).max(120).optional(), zipBase64: z.string().min(1) }),
  output: z.object({ project: projectOut, documents: z.number(), folders: z.number(), skipped: z.array(z.object({ name: z.string(), reason: z.string() })) }),
  handler: async ({ principal, body }) => {
    const r = await importProject(makeCtx(principal), Buffer.from(body.zipBase64, 'base64'), body.name);
    return r;
  },
});
