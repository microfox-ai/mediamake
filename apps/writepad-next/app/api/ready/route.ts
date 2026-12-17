import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { AppError } from '@/lib/server/errors';
import { getStorage } from '@/lib/server/storage';

/** Readiness: can this instance serve real traffic right now? Pings the store with a short deadline; 503 when it cannot. */
export const GET = defineRoute({
  auth: 'none',
  output: z.object({ status: z.literal('ready'), storage: z.literal('ok') }),
  handler: async () => {
    try {
      await Promise.race([getStorage().ping(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 3000))]);
    } catch {
      throw new AppError(503, 'not_ready', 'Storage is not reachable');
    }
    return { status: 'ready' as const, storage: 'ok' as const };
  },
});
