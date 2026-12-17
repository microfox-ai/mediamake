import { z } from 'zod';
import { makeCtx } from '@/lib/server/ctx';
import { defineRoute } from '@/lib/server/route';
import { alternativesEvent } from '@/lib/server/ai-schemas';
import { idSchema, projectParams } from '@/lib/server/schemas';
import { alternativesStream } from '@/lib/server/services/ai';

/** Alternatives as a stream of NDJSON events: each suggestion as soon as it is written, then the final filtered list. */
export const POST = defineRoute({
  params: projectParams, rate: 'ai', maxBodyBytes: 20_000, stream: true,
  body: z.strictObject({ nodeId: idSchema, selection: z.string().min(1).max(400), before: z.string().max(3000), after: z.string().max(1500) }),
  output: alternativesEvent,
  handler: async ({ req, principal, params, body }) => alternativesStream(makeCtx(principal), params.projectId, body.nodeId, body, req.signal) as never,
});
