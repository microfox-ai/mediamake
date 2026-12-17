import { templateById } from '../../templates';
import type { Ctx } from '../ctx';
import { newId } from '../ctx';
import { conflict, invalid, notFound } from '../errors';
import { LIMITS } from '../limits';
import type { NodeMeta, Project, ProjectSettings } from '../types';
import { createNodeInternal } from './nodes';

export async function listProjects(ctx: Ctx) { return ctx.storage.listProjects(ctx.principal.id); }

/** Owner-scoped: someone else's project id behaves exactly like a missing one. */
export async function requireProject(ctx: Ctx, projectId: string): Promise<Project> {
  const p = await ctx.storage.getProject(ctx.principal.id, projectId);
  if (!p) throw notFound('Project not found');
  return p;
}

export async function createProject(ctx: Ctx, input: { name: string; description?: string; template?: string; settings?: ProjectSettings }) {
  const owner = ctx.principal.id;
  if ((await ctx.storage.listProjects(owner)).length >= LIMITS.projectsPerUser) throw conflict('project_limit', 'Project limit reached');
  const template = templateById(input.template ?? 'blank');
  if (!template) throw invalid('unknown_template', 'Unknown template');
  const now = ctx.now().toISOString();
  const project: Project = {
    id: newId('prj'), ownerId: owner, name: input.name.trim(), description: (input.description ?? '').trim(), template: template.id,
    settings: input.settings ?? { nodeTypes: template.nodeTypes, contextRoles: template.contextRoles, aiGuidance: template.aiGuidance },
    createdAt: now, updatedAt: now,
  };
  await ctx.storage.insertProject(project);
  for (const seed of template.seed) await createNodeInternal(ctx, project, { path: seed.path, kind: seed.kind, type: seed.type ?? null, contextRole: seed.contextRole ?? null, content: seed.content ?? '' });
  return project;
}

export async function updateProject(ctx: Ctx, projectId: string, patch: { name?: string; description?: string; settings?: ProjectSettings }) {
  await requireProject(ctx, projectId);
  const next: Partial<Project> = { updatedAt: ctx.now().toISOString() };
  if (patch.name !== undefined) next.name = patch.name.trim();
  if (patch.description !== undefined) next.description = patch.description.trim();
  if (patch.settings) next.settings = patch.settings;
  return (await ctx.storage.updateProject(ctx.principal.id, projectId, next))!;
}

export async function deleteProject(ctx: Ctx, projectId: string) {
  if (!(await ctx.storage.deleteProject(ctx.principal.id, projectId))) throw notFound('Project not found');
}

export async function getTree(ctx: Ctx, projectId: string): Promise<{ project: Project; nodes: NodeMeta[] }> {
  const project = await requireProject(ctx, projectId);
  return { project, nodes: await ctx.storage.listNodes(ctx.principal.id, projectId) };
}
