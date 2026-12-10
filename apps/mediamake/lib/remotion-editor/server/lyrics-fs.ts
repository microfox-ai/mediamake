import fs from 'node:fs/promises';
import path from 'node:path';
import { allowedRoots, fromStudioPath, toStudioPath, workspaceDir } from './workspace';

/*
 * File access to apps/studio for /remotion-editor, development only (`next dev`). The
 * browser compiles the project itself; these routes only list, read and serve files, and write a
 * project's video/edits.json and video/type.json. Paths are named as the studio names them (projects/<slug>/…, src/…):
 * projects/ and the other work folders are wherever the workspace keeps them (./workspace.ts), the
 * engine is in the studio. Nothing outside those folders, under node_modules or starting with a dot
 * is reachable.
 */

export const LYRICS_ROOT = path.resolve(
  process.env.STUDIO_DIR ?? process.env.LYRICS_VIDEOS_DIR ?? path.join(process.cwd(), '..', 'studio'),
);

/** The folder of every project (apps/studio/projects until a workspace is set). */
export const projectsDir = () => workspaceDir('projects', LYRICS_ROOT);

export const isDevFilesEnabled = () => process.env.NODE_ENV === 'development';

export const notFound = () =>
  Response.json({ message: 'Not found' }, { status: 404 });

/** Absolute path for a path as the studio names it, or null when it isn't allowed. */
export function resolveLyricsPath(rel: string): string | null {
  if (!rel || rel.includes('\0') || path.isAbsolute(rel)) return null;
  const parts = path.posix.normalize(rel.replace(/\\/g, '/')).split('/').filter(p => p && p !== '.');
  if (!parts.length || parts.some(p => p === '..' || p === 'node_modules' || p.startsWith('.'))) return null;
  const abs = fromStudioPath(parts.join('/'), LYRICS_ROOT);
  // the folder itself is never a file to serve: only what is under the studio or a workspace folder
  if (!allowedRoots(LYRICS_ROOT).some(root => abs.startsWith(root + path.sep))) return null;
  return abs;
}

const toRel = (abs: string) => toStudioPath(abs, LYRICS_ROOT);

/**
 * The folders every reachable path lies under: the studio, and the workspace (or ~/MediaMake, where
 * notes and skills live when no workspace is set). Its projects/, out/… are inside it, so a linked
 * projects/ that leads elsewhere is caught too.
 */
const baseFolders = () => [...new Set([path.resolve(LYRICS_ROOT), path.dirname(workspaceDir('notes', LYRICS_ROOT))])];

const within = (dir: string, abs: string) => abs === dir || abs.startsWith(dir + path.sep);

/** The deepest base folder `abs` is under, as named (links not followed); null when none. */
const baseOf = (abs: string) =>
  baseFolders()
    .filter(base => within(base, abs))
    .sort((a, b) => b.length - a.length)[0] ?? null;

/**
 * Whether a file the dev routes write lands exactly where its path says: its folder is there with no link
 * anywhere between the base folder and it (a linked projects, <slug> or video folder is refused, even one
 * that stays inside), and the file itself is not a link. `abs` comes from resolveLyricsPath.
 */
export async function writesInPlace(abs: string): Promise<boolean> {
  const base = baseOf(abs);
  if (!base) return false;
  const dir = path.dirname(abs);
  const [realBase, realDir] = await Promise.all([fs.realpath(base).catch(() => null), fs.realpath(dir).catch(() => null)]);
  if (!realBase || !realDir || realDir !== path.join(realBase, path.relative(base, dir))) return false;
  const file = await fs.lstat(abs).catch(() => null);
  return !file?.isSymbolicLink();
}

/** Whether a file the dev routes read is still under a base folder once links are followed (a link inside them is fine). */
export async function readsInside(abs: string): Promise<boolean> {
  const real = await fs.realpath(abs).catch(() => null);
  if (!real) return false;
  const bases = await Promise.all(baseFolders().map(base => fs.realpath(base).catch(() => null)));
  return bases.some(base => !!base && within(base, real));
}

export const CODE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json'];
const isCode = (name: string) => CODE_EXTENSIONS.includes(path.extname(name));

/** Folders of a project that hold media or notes, never code. */
const SKIP_DIRS = new Set(['input', 'analysis', 'archive', 'handoff', 'tools', 'out']);

export type CodeFile = { path: string; mtime: number };

async function walkCode(dir: string, out: CodeFile[], skip: Set<string>) {
  let entries: import('node:fs').Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  await Promise.all(
    entries.map(async e => {
      if (e.name.startsWith('.') || e.name === 'node_modules') return;
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!skip.has(e.name)) await walkCode(abs, out, skip);
      } else if (e.isFile() && isCode(e.name)) {
        const stat = await fs.stat(abs);
        out.push({ path: toRel(abs), mtime: stat.mtimeMs });
      }
    }),
  );
}

/** Code and JSON a project can import: the shared src/ plus the project's own folder. */
export async function listCodeFiles(slug: string): Promise<CodeFile[]> {
  const projectDir = resolveLyricsPath(`projects/${slug}`);
  if (!projectDir) return [];
  const out: CodeFile[] = [];
  await walkCode(path.join(LYRICS_ROOT, 'src'), out, new Set());
  // the waveform catalog (waves, font sets, caption setups): src/mediamake/look.ts imports it
  await walkCode(path.join(LYRICS_ROOT, 'catalog'), out, new Set());
  await walkCode(projectDir, out, SKIP_DIRS);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

export type ProjectEntry = {
  slug: string;
  title?: string;
  artist?: string;
  hasManifest: boolean;
  hasEdits: boolean;
  /** newest change in video/, ms */
  modified: number;
};

/** Every projects/<slug> with a video/index.tsx, the way Root.tsx finds them ("_" folders skipped). */
export async function listProjects(): Promise<ProjectEntry[]> {
  const dir = projectsDir();
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
  const projects = await Promise.all(
    entries
      .filter(e => e.isDirectory() && !e.name.startsWith('_') && !e.name.startsWith('.'))
      .map(async (e): Promise<ProjectEntry | null> => {
        const video = path.join(dir, e.name, 'video');
        const index = await fs.stat(path.join(video, 'index.tsx')).catch(() => null);
        if (!index) return null;
        const manifest = await fs
          .readFile(path.join(dir, e.name, 'manifest.json'), 'utf8')
          .then(t => JSON.parse(t) as { title?: string; artist?: string })
          .catch(() => null);
        const edits = await fs.stat(path.join(video, 'edits.json')).catch(() => null);
        const files: CodeFile[] = [];
        await walkCode(video, files, new Set());
        return {
          slug: e.name,
          title: manifest?.title,
          artist: manifest?.artist,
          hasManifest: !!manifest,
          hasEdits: !!edits,
          modified: Math.max(index.mtimeMs, ...files.map(f => f.mtime)),
        };
      }),
  );
  return projects
    .filter((p): p is ProjectEntry => !!p)
    .sort((a, b) => b.modified - a.modified);
}

const CONTENT_TYPES: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.ts': 'text/plain; charset=utf-8',
  '.tsx': 'text/plain; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

export const contentTypeFor = (file: string) =>
  CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';

/** Only a project's own edits file may be written… */
export const EDITS_PATH = /^projects\/([^/]+)\/video\/edits\.json$/;
/** …and its type.json, the Typokinetics page's score (one pattern for every guard, in lib/typokinetics/type-file.ts). */
export { TYPE_PATH } from '@/lib/typokinetics/type-file';
/** Files the user swaps in from the editor: new files in a project's input/swaps/, never over another. */
export const SWAP_PATH = /^projects\/([^/]+)\/input\/swaps\/[^/]+\.(png|jpe?g|webp|gif|avif|svg|mp4|webm|mov|m4v|mp3|wav|m4a|aac|ogg|oga|flac)$/i;

const MEDIA_KINDS: [RegExp, 'image' | 'video' | 'audio'][] = [
  [/\.(png|jpe?g|webp|gif|avif|svg)$/i, 'image'],
  [/\.(mp4|webm|mov|m4v)$/i, 'video'],
  [/\.(mp3|wav|m4a|aac|ogg|oga|flac)$/i, 'audio'],
];

/** Folders no scene reads from (as the folder source skips them). */
const NOT_ASSETS = new Set(['analysis', 'archive', 'handoff', 'tools', 'out']);

export type MediaFile = { path: string; kind: 'image' | 'video' | 'audio'; size: number };

/** The images, clips and sounds under projects/<slug>/, by the path staticFile() takes. */
export async function listMediaFiles(slug: string): Promise<MediaFile[]> {
  const projectDir = resolveLyricsPath(`projects/${slug}`);
  if (!projectDir) return [];
  const out: MediaFile[] = [];
  const walk = async (dir: string): Promise<void> => {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    await Promise.all(
      entries.map(async e => {
        if (e.name.startsWith('.') || e.name === 'node_modules') return;
        const abs = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (!NOT_ASSETS.has(e.name)) await walk(abs);
          return;
        }
        const kind = MEDIA_KINDS.find(([re]) => re.test(e.name))?.[1];
        if (!kind || !e.isFile()) return;
        const stat = await fs.stat(abs);
        out.push({ path: path.relative(projectsDir(), abs).split(path.sep).join('/'), kind, size: stat.size });
      }),
    );
  };
  await walk(projectDir);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}
