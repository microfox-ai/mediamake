import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { deleteProject, requireProject, updateProject } from '@/lib/server/services/projects';
import { projectOut, projectParams, projectSettings } from '@/lib/server/schemas';

export const GET = defineRoute({
  params: projectParams,
  output: projectOut,
  handler: async ({ principal, params }) => requireProject(makeCtx(principal), params.projectId),
});

export const PATCH = defineRoute({
  params: projectParams,
  body: z.strictObject({ name: z.string().trim().min(1).max(120).optional(), description: z.string().max(2000).optional(), settings: projectSettings.optional() }),
  output: projectOut,
  handler: async ({ principal, params, body }) => updateProject(makeCtx(principal), params.projectId, body),
});

export const DELETE = defineRoute({
  params: projectParams,
  output: z.object({ deleted: z.literal(true) }),
  handler: async ({ principal, params }) => { await deleteProject(makeCtx(principal), params.projectId); return { deleted: true as const }; },
});
