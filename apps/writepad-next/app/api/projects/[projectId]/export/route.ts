import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { exportProject } from '@/lib/server/services/exchange';
import { projectParams } from '@/lib/server/schemas';

/** The project as a ZIP of plain files, base64 inside JSON (the same envelope, auth and limits as every other route). */
export const GET = defineRoute({
  params: projectParams,
  rate: 'write', // building a zip reads the whole project: counted like a write
  output: z.object({ filename: z.string(), zipBase64: z.string() }),
  handler: async ({ principal, params }) => {
    const { filename, zip } = await exportProject(makeCtx(principal), params.projectId);
    return { filename, zipBase64: zip.toString('base64') };
  },
});
