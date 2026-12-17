import { z } from 'zod';

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
export const idSchema = id;
export const pathSchema = z.string().min(1).max(1024);
const name = z.string().trim().min(1).max(120);
const iso = z.string();

export const nodeType = z.strictObject({ id: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/), label: name });
export const contextRole = z.strictObject({ id: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/), label: name, description: z.string().max(300).optional(), always: z.boolean().optional() });
export const projectSettings = z.strictObject({ nodeTypes: z.array(nodeType).max(60), contextRoles: z.array(contextRole).max(30), aiGuidance: z.string().max(2000).optional() });

export const projectOut = z.object({ id, name: z.string(), description: z.string(), template: z.string(), settings: projectSettings, createdAt: iso, updatedAt: iso });
export const nodeMetaOut = z.object({ id, path: z.string(), kind: z.enum(['folder', 'doc']), type: z.string().nullable(), contextRole: z.string().nullable(), final: z.boolean().default(false), hash: z.string(), version: z.number(), createdAt: iso, updatedAt: iso });
export const nodeOut = nodeMetaOut.extend({ content: z.string() });
export const revisionMetaOut = z.object({ id, nodeId: id, path: z.string(), version: z.number(), hash: z.string(), author: z.object({ kind: z.enum(['human', 'ai', 'agent']), name: z.string() }), note: z.string(), label: z.string().nullable(), auto: z.boolean(), createdAt: iso });
export const revisionOut = revisionMetaOut.extend({ content: z.string() });

export const projectParams = z.strictObject({ projectId: id });
export const nodeParams = z.strictObject({ projectId: id, nodeId: id });
export const revisionParams = z.strictObject({ projectId: id, nodeId: id, revisionId: id });
export const empty = z.strictObject({});
