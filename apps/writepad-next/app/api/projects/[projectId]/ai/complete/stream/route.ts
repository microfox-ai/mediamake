import { z } from 'zod';
import { makeCtx } from '@/lib/server/ctx';
import { defineRoute } from '@/lib/server/route';
import { completeEvent } from '@/lib/server/ai-schemas';
import { idSchema, projectParams } from '@/lib/server/schemas';
import { autocompleteStream } from '@/lib/server/services/ai';

/** Autocomplete as a stream of NDJSON events: context used, text pieces, then the cleaned final suggestion. */
export const POST = defineRoute({
  params: projectParams, rate: 'ai', maxBodyBytes: 20_000, stream: true,
  body: z.strictObject({ nodeId: idSchema, before: z.string().max(6000), after: z.string().max(1500) }),
  output: completeEvent,
  handler: async ({ req, principal, params, body }) => autocompleteStream(makeCtx(principal), params.projectId, body.nodeId, body, req.signal) as never,
});
