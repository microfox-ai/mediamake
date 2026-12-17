import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { runOperation } from '@/lib/server/operations';

/**
 * Runs one operation (the same list MCP serves). The body is the operation's input; the
 * operation's own strict schema validates it. Used by the CLI.
 */
export const POST = defineRoute({
  params: z.strictObject({ name: z.string().regex(/^[a-z_]{1,40}$/) }),
  body: z.record(z.string(), z.unknown()),
  output: z.unknown(),
  handler: async ({ principal, params, body }) => runOperation(makeCtx(principal), params.name, body, { agent: principal.via === 'token' ? 'cli' : 'ui' }),
});
