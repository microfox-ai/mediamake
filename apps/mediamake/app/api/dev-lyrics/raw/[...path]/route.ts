import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { parseTypeFile, TYPE_SCHEMA } from '@/lib/lyric-maker/type-file';
import {
  contentTypeFor,
  EDITS_PATH,
  isDevFilesEnabled,
  notFound,
  resolveLyricsPath,
  SWAP_PATH,
  TYPE_PATH,
} from '@/lib/remotion-editor/server/lyrics-fs';

export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ path: string[] }> };

const relFrom = async (params: Params['params']) => (await params).path.join('/');

/**
 * Serves any file under apps/studio (development only): what staticFile() resolves to in
 * /remotion-editor. Supports Range requests, which audio and video seeking needs.
 */
async function serve(request: Request, params: Params['params'], head: boolean) {
  if (!isDevFilesEnabled()) return notFound();
  const abs = resolveLyricsPath(await relFrom(params));
  const stat = abs ? await fs.stat(abs).catch(() => null) : null;
  if (!abs || !stat?.isFile()) return notFound();

  const etag = `W/"${stat.size}-${Math.round(stat.mtimeMs)}"`;
  const headers: Record<string, string> = {
    'Content-Type': contentTypeFor(abs),
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
    ETag: etag,
  };
  if (request.headers.get('if-none-match') === etag) {
    return new Response(null, { status: 304, headers });
  }

  let start = 0;
  let end = stat.size - 1;
  let status = 200;
  const range = request.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && stat.size > 0) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(Number(range[2]), end);
    } else if (range[2]) {
      start = Math.max(0, stat.size - Number(range[2]));
    }
    if (start > end || start >= stat.size) {
      return new Response(null, {
        status: 416,
        headers: { ...headers, 'Content-Range': `bytes */${stat.size}` },
      });
    }
    status = 206;
    headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
  }
  headers['Content-Length'] = String(stat.size === 0 ? 0 : end - start + 1);

  if (head || stat.size === 0) return new Response(null, { status, headers });
  const body = Readable.toWeb(createReadStream(abs, { start, end })) as ReadableStream;
  return new Response(body, { status, headers });
}

export function GET(request: Request, { params }: Params) {
  return serve(request, params, false);
}

export function HEAD(request: Request, { params }: Params) {
  return serve(request, params, true);
}

/**
 * Writes projects/<slug>/video/edits.json (the editor's changes) or projects/<slug>/video/type.json (the
 * Lyric Maker's score), the only files written over, into a video folder that is there already; or
 * saves a new file the user swaps in under projects/<slug>/input/swaps/ (never over another).
 */
export async function PUT(request: Request, { params }: Params) {
  if (!isDevFilesEnabled()) return notFound();
  const rel = await relFrom(params);
  if (SWAP_PATH.test(rel)) return saveSwap(request, rel);
  const kind = EDITS_PATH.test(rel) ? 'edits' : TYPE_PATH.test(rel) ? 'type' : null;
  const abs = kind ? resolveLyricsPath(rel) : null;
  if (!abs) {
    return Response.json({ message: 'Only video/edits.json and video/type.json can be written' }, { status: 403 });
  }
  const videoDir = path.dirname(abs);
  if (!(await fs.stat(videoDir).catch(() => null))?.isDirectory()) {
    return kind === 'type'
      ? Response.json({ message: `${path.posix.dirname(rel)} is missing` }, { status: 404 })
      : notFound();
  }

  const text = await request.text();
  if (kind === 'type') {
    if (!parseTypeFile(text)) return Response.json({ message: `Not a ${TYPE_SCHEMA} document` }, { status: 400 });
  } else {
    try {
      const parsed = JSON.parse(text) as { schema?: unknown };
      if (parsed.schema !== 'lyrics_videos.edits/v1') throw new Error('wrong schema');
    } catch {
      return Response.json({ message: 'Not a lyrics_videos.edits/v1 document' }, { status: 400 });
    }
  }
  // write beside, then rename, so a render never reads half a file
  const tmp = `${abs}.${process.pid}.tmp`;
  await fs.writeFile(tmp, text.endsWith('\n') ? text : `${text}\n`, 'utf8');
  await fs.rename(tmp, abs);
  const stat = await fs.stat(abs);
  return Response.json({ ok: true, mtime: stat.mtimeMs });
}

async function saveSwap(request: Request, rel: string) {
  const abs = resolveLyricsPath(rel);
  const projectDir = abs && path.resolve(abs, '../../..');
  if (!abs || !projectDir || !(await fs.stat(projectDir).catch(() => null))?.isDirectory()) {
    return notFound();
  }
  if (await fs.stat(abs).catch(() => null)) {
    return Response.json({ message: `${rel} exists already` }, { status: 409 });
  }
  await fs.mkdir(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.${process.pid}.tmp`;
  await fs.writeFile(tmp, Buffer.from(await request.arrayBuffer()));
  await fs.rename(tmp, abs);
  const stat = await fs.stat(abs);
  return Response.json({ ok: true, mtime: stat.mtimeMs });
}
