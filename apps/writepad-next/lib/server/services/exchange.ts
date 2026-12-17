import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';
import type { Ctx } from '../ctx';
import { newId } from '../ctx';
import { conflict, invalid } from '../errors';
import { LIMITS } from '../limits';
import { projectSettings } from '../schemas';
import type { Project, ProjectSettings } from '../types';
import { createNodeInternal } from './nodes';
import { requireProject } from './projects';

/**
 * Export / import of a project as a ZIP of plain files: every document is a normal `.md` file at its own path, and
 * `.writepad/project.json` keeps what a folder cannot (settings, node types, context roles, folders, the final mark).
 * Unzipped into a Git repository it is a Git-ready folder; importing the same zip recreates the project.
 */

export const EXCHANGE_LIMITS = { entries: 1_000, entryBytes: LIMITS.docBytes, totalBytes: 40_000_000, zipBytes: 6_000_000 } as const;
const MANIFEST = '.writepad/project.json';

// ---- minimal ZIP (deflate or stored), no dependency ----

interface Entry { name: string; data: Buffer }
const u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const DOS_TIME = 0; const DOS_DATE = (1 << 5) | 1 | ((2020 - 1980) << 9); // a fixed date keeps exports reproducible

export function writeZip(entries: Entry[]): Buffer {
  const parts: Buffer[] = []; const central: Buffer[] = []; let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const packed = deflateRawSync(e.data);
    const useDeflate = packed.length < e.data.length;
    const body = useDeflate ? packed : e.data;
    const crc = crc32(e.data);
    const flags = 0x0800; // UTF-8 names
    const local = Buffer.concat([u32(0x04034b50), u16(20), u16(flags), u16(useDeflate ? 8 : 0), u16(DOS_TIME), u16(DOS_DATE), u32(crc), u32(body.length), u32(e.data.length), u16(name.length), u16(0), name]);
    parts.push(local, body);
    central.push(Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(flags), u16(useDeflate ? 8 : 0), u16(DOS_TIME), u16(DOS_DATE), u32(crc), u32(body.length), u32(e.data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name]));
    offset += local.length + body.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(cd.length), u32(offset), u16(0)]);
  return Buffer.concat([...parts, cd, end]);
}

/** Reads a ZIP defensively: bounded entry count, per-entry and total inflated size, no ZIP64, no encryption. */
export function readZip(buf: Buffer): Entry[] {
  const bad = (m: string) => invalid('bad_zip', m);
  if (buf.length > EXCHANGE_LIMITS.zipBytes) throw bad('The file is too large');
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65_535); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw bad('This is not a ZIP file');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  if (count > EXCHANGE_LIMITS.entries + 1) throw bad(`Too many files (limit ${EXCHANGE_LIMITS.entries})`);
  const out: Entry[] = []; let total = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw bad('The ZIP is damaged');
    const flags = buf.readUInt16LE(p + 8); const method = buf.readUInt16LE(p + 10); const csize = buf.readUInt32LE(p + 20); const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28); const xlen = buf.readUInt16LE(p + 30); const clen = buf.readUInt16LE(p + 32); const lho = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nlen).toString('utf8');
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue; // a directory entry
    if (flags & 1) throw bad('Encrypted ZIPs are not supported');
    if (usize > EXCHANGE_LIMITS.entryBytes) throw bad(`"${name.slice(0, 80)}" is too large`);
    total += usize;
    if (total > EXCHANGE_LIMITS.totalBytes) throw bad('The ZIP is too large when unpacked');
    if (lho + 30 > buf.length || buf.readUInt32LE(lho) !== 0x04034b50) throw bad('The ZIP is damaged');
    const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
    const raw = buf.subarray(start, start + csize);
    let data: Buffer;
    try {
      if (method === 0) data = Buffer.from(raw);
      else if (method === 8) data = inflateRawSync(raw, { maxOutputLength: EXCHANGE_LIMITS.entryBytes + 1 });
      else throw bad('Unsupported ZIP compression');
    } catch (e) { if ((e as { code?: string }).code === 'bad_zip') throw e; throw bad('The ZIP is damaged or too large when unpacked'); }
    if (data.length !== usize || crc32(data) !== buf.readUInt32LE(p - nlen - xlen - clen - 46 + 16)) throw bad(`"${name.slice(0, 80)}" is damaged`);
    out.push({ name, data });
  }
  return out;
}

// ---- project <-> zip ----

interface Manifest {
  format: 1;
  name: string; description: string; template: string; settings: ProjectSettings;
  nodes: { path: string; kind: 'folder' | 'doc'; type: string | null; contextRole: string | null; final?: boolean }[];
}

const safeFile = (s: string) => s.replace(/[^\p{L}\p{N}._ -]+/gu, '_').trim().slice(0, 80) || 'writepad-project';

export async function exportProject(ctx: Ctx, projectId: string): Promise<{ filename: string; zip: Buffer }> {
  const project = await requireProject(ctx, projectId);
  const nodes = await ctx.storage.listNodesWithContent(ctx.principal.id, projectId);
  const manifest: Manifest = {
    format: 1, name: project.name, description: project.description, template: project.template, settings: project.settings,
    nodes: nodes.map((n) => ({ path: n.path, kind: n.kind, type: n.type, contextRole: n.contextRole, ...(n.final ? { final: true } : {}) })),
  };
  const entries: Entry[] = [{ name: MANIFEST, data: Buffer.from(JSON.stringify(manifest, null, 2)) }];
  for (const n of nodes) if (n.kind === 'doc') entries.push({ name: n.path, data: Buffer.from(n.content, 'utf8') });
  return { filename: `${safeFile(project.name)}.zip`, zip: writeZip(entries) };
}

export interface ImportResult { project: Project; documents: number; folders: number; skipped: { name: string; reason: string }[] }

/**
 * Creates a NEW project from a zip. Never touches an existing project. Paths go through the same two-gate check as
 * every other write (so `..`, absolute paths and reserved names are skipped, not trusted); a file that is not
 * Markdown is skipped and reported. Without a manifest (a plain folder of .md files) the project is a blank one.
 */
export async function importProject(ctx: Ctx, zip: Buffer, name?: string): Promise<ImportResult> {
  const owner = ctx.principal.id;
  if ((await ctx.storage.listProjects(owner)).length >= LIMITS.projectsPerUser) throw conflict('project_limit', 'Project limit reached');
  const entries = readZip(zip);
  const skipped: ImportResult['skipped'] = [];

  let manifest: Manifest | null = null;
  const mEntry = entries.find((e) => e.name === MANIFEST);
  if (mEntry) {
    try {
      const m = JSON.parse(mEntry.data.toString('utf8')) as Partial<Manifest>;
      const settings = projectSettings.parse(m.settings);
      manifest = { format: 1, name: String(m.name ?? ''), description: String(m.description ?? ''), template: 'blank', settings, nodes: Array.isArray(m.nodes) ? (m.nodes as Manifest['nodes']) : [] };
    } catch { throw invalid('bad_manifest', 'The project file inside the ZIP (.writepad/project.json) is not valid'); }
  }
  const title = (name ?? manifest?.name ?? '').trim().slice(0, LIMITS.nameChars) || 'Imported project';
  const now = ctx.now().toISOString();
  const project: Project = {
    id: newId('prj'), ownerId: owner, name: title, description: (manifest?.description ?? '').slice(0, LIMITS.descriptionChars), template: 'blank',
    settings: manifest?.settings ?? { nodeTypes: [], contextRoles: [] }, createdAt: now, updatedAt: now,
  };
  await ctx.storage.insertProject(project);

  const meta = new Map((manifest?.nodes ?? []).map((n) => [n.path, n]));
  let documents = 0; let folders = 0;
  try {
    for (const e of entries) {
      if (e.name === MANIFEST) continue;
      if (!e.name.toLowerCase().endsWith('.md')) { skipped.push({ name: e.name.slice(0, 120), reason: 'not a Markdown file' }); continue; }
      const m = meta.get(e.name);
      const text = e.data.toString('utf8');
      try {
        const node = await createNodeInternal(ctx, project, { path: e.name, kind: 'doc', type: m?.type ?? null, contextRole: m?.contextRole ?? null, content: text.replace(/^\uFEFF/, '') });
        if (m?.final) await ctx.storage.updateNodeMeta(owner, project.id, node.id, { final: true });
        documents++;
      } catch (err) { skipped.push({ name: e.name.slice(0, 120), reason: (err as { message?: string }).message ?? 'could not be imported' }); }
    }
    for (const n of manifest?.nodes ?? []) {
      if (n.kind !== 'folder') continue;
      try { await createNodeInternal(ctx, project, { path: n.path, kind: 'folder', type: n.type ?? null, contextRole: n.contextRole ?? null }); folders++; }
      catch { /* already created as the parent of a document, or an invalid path: nothing to add */ }
    }
  } catch (err) {
    await ctx.storage.deleteProject(owner, project.id).catch(() => {}); // never leave a half-imported project behind
    throw err;
  }
  return { project, documents, folders, skipped };
}
