import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { describeOperations } from '@/lib/server/operations';

/** What an agent or the CLI may do: every operation with its JSON Schema. */
export const GET = defineRoute({
  output: z.object({ operations: z.array(z.object({ name: z.string(), description: z.string(), write: z.boolean(), inputSchema: z.record(z.string(), z.unknown()) })) }),
  handler: async () => ({ operations: describeOperations() }),
});
