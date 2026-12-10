// A stretch of a project rendered for mm typo sample and mm typo contact: song seconds turned into the composition's
// frames at the composition's own fps (as mm render finds it), then `mm render <slug> --frames=a-b`. An earlier clip of
// the same frames is kept beside it first, never written over.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIRS } from './paths.ts';
import { compositionInfo } from './preview.ts';
import { projectBundle } from './project-bundle.ts';
import { keepBeside, sampleFrames } from './typo-lib.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export type Stretch = { clip: string; fps: number; from: number; to: number; seconds: number };

/** Renders `seconds` of project `slug` from song second `from` (at `scale` of its size); gives the clip and its frames. */
export const renderStretch = async (slug: string, from: number, seconds: number, scale?: number): Promise<Stretch> => {
  const { serveUrl } = await projectBundle(slug, { quiet: true });
  const { fps } = await compositionInfo(serveUrl, slug, slug);
  const frames = sampleFrames(from, seconds, fps);
  const clip = path.join(DIRS.out, slug, 'clips', `${slug}-${frames.from}-${frames.to}.mp4`);
  for (const file of [clip, clip.replace(/\.mp4$/, '.map.json')]) {
    const kept = keepBeside(file);
    if (kept) console.log(`Kept the earlier ${path.basename(file)} as ${path.basename(kept)}`);
  }
  const started = Date.now();
  const args = [path.join(ROOT, 'scripts', 'render.ts'), slug, `--frames=${frames.from}-${frames.to}`, ...(scale ? [`--scale=${scale}`] : [])];
  const render = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings=ExperimentalWarning', ...args], { cwd: ROOT, stdio: 'inherit' });
  if (render.status !== 0) throw new Error(`The render failed (exit ${render.status}).`);
  if (!fs.existsSync(clip)) throw new Error(`The render did not make ${clip}.`);
  return { clip, fps, from: frames.from, to: frames.to, seconds: Math.round((Date.now() - started) / 100) / 10 };
};
