import { z } from 'zod';
import { defineRoute } from '@/lib/server/route';
import { makeCtx } from '@/lib/server/ctx';
import { createProject, listProjects } from '@/lib/server/services/projects';
import { projectOut, projectSettings } from '@/lib/server/schemas';

export const GET = defineRoute({
  output: z.object({ projects: z.array(projectOut) }),
  handler: async ({ principal }) => ({ projects: await listProjects(makeCtx(principal)) }),
});

export const POST = defineRoute({
  body: z.strictObject({ name: z.string().trim().min(1).max(120), description: z.string().max(2000).optional(), template: z.string().max(40).optional(), settings: projectSettings.optional() }),
  output: projectOut,
  handler: async ({ principal, body }) => createProject(makeCtx(principal), body),
});
