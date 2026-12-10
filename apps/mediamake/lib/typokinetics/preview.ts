import type * as React from 'react';
import { compileProject } from '../remotion-editor/compile';
import type { ProjectSource } from '../remotion-editor/source';
import { emptyEdits, type Edits, type KitApi, type ProjectDefinition } from '../remotion-editor/types';
import type { PreviewInputJson, Region, ShelfApi, TypeScore } from './types';

/*
 * The preview the Typokinetics page plays: a project that exists only in memory, two lines that call the
 * shelf's previewProject (apps/studio/src/typokinetics/preview.tsx), compiled in the browser over
 * the engine's files. A new score is a prop edit on the running video, not a new compile.
 */

// named for the page's first name (Lyric Maker); a name only, so it stays
export const PREVIEW_SLUG = '_lyric-maker';

/** The preview's layer names (the studio's PREVIEW_LAYERS): the kit's layerKeys gives a named layer its name. */
const PREVIEW_LAYERS = {
  backdrop: 'backdrop',
  behind: 'type-behind',
  subject: 'subject',
  picture: 'type-picture',
  type: 'type',
} as const;

type LayerName = keyof typeof PREVIEW_LAYERS;

const ENTRY = `projects/${PREVIEW_SLUG}/video/index.tsx`;
const PREVIEW_MODULE = '@mediamake/engine/typokinetics/preview';
/** The shelf's style loader, the one its TypeScore scene waits on: a style loaded through it draws at once. */
const STYLES_MODULE = '@mediamake/engine/typokinetics/useStyles';

const isProjectPath = (p: string) => p.startsWith('projects/');

/** A number that changes when the text does (FNV-1a), so the disk watch sees an edited file. */
const textTime = (text: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0) + 1;
};

/** `inner` with files that exist only in memory on top, and URLs for assets by the path staticFile() is given. */
export const overlaySource = (
  inner: ProjectSource,
  files: Record<string, string>,
  assets: Record<string, string> = {},
): ProjectSource => ({
  ...inner,
  async listFiles(slug) {
    const own = Object.entries(files).map(([path, text]) => ({ path, mtime: textTime(text) }));
    return [...own, ...(await inner.listFiles(slug)).filter(f => !(f.path in files))];
  },
  async readTexts(paths) {
    const rest = paths.filter(p => !(p in files));
    const read = rest.length ? await inner.readTexts(rest) : {};
    return Object.fromEntries(paths.map(p => [p, p in files ? files[p] : (read[p] ?? null)]));
  },
  writeText: (path, text) => inner.writeText(path, text),
  assetUrl: publicPath => assets[publicPath.replace(/^\/+/, '')] ?? inner.assetUrl(publicPath),
});

/** A person's projects on the page's engine: `projects/…` (files, media, assets, type.json) from `workspace`, every other path from `engine`. */
export const withEngine = (engine: ProjectSource, workspace: ProjectSource): ProjectSource => ({
  kind: workspace.kind,
  label: workspace.label,
  listProjects: () => workspace.listProjects(),
  async listFiles(slug) {
    const [mine, theirs] = await Promise.all([workspace.listFiles(slug), engine.listFiles(slug)]);
    return [...mine.filter(f => isProjectPath(f.path)), ...theirs.filter(f => !isProjectPath(f.path))];
  },
  async readTexts(paths) {
    const mine = paths.filter(isProjectPath);
    const theirs = paths.filter(p => !isProjectPath(p));
    const [a, b] = await Promise.all([
      mine.length ? workspace.readTexts(mine) : {},
      theirs.length ? engine.readTexts(theirs) : {},
    ]);
    const read: Record<string, string | null> = { ...a, ...b };
    return Object.fromEntries(paths.map(p => [p, read[p] ?? null]));
  },
  writeText: (path, text) => (isProjectPath(path) ? workspace : engine).writeText(path, text),
  // staticFile() paths are relative to projects/: always the workspace's
  assetUrl: publicPath => workspace.assetUrl(publicPath),
  ...(workspace.prepare && { prepare: (slug, onProgress) => workspace.prepare!(slug, onProgress) }),
  ...(workspace.dispose && { dispose: () => workspace.dispose!() }),
  ...(workspace.listMedia && { listMedia: slug => workspace.listMedia!(slug) }),
  ...(workspace.writeSwap && { writeSwap: (slug, file) => workspace.writeSwap!(slug, file) }),
});

/** projects/_lyric-maker/video/index.tsx: lines that default-export previewProject(<input as JSON>) and export { shelf } and the shelf's loadStyles. */
export const previewEntry = (input: PreviewInputJson): string =>
  `import { previewProject, shelf } from '${PREVIEW_MODULE}';\nexport default previewProject(${JSON.stringify(input)});\nexport { shelf };\nexport { loadStyles } from '${STYLES_MODULE}';\n`;

export type Preview = {
  Video: React.ComponentType<Record<string, unknown>>;
  kit: KitApi;
  layerKeys: Record<LayerName, string | undefined>;
  shelf: ShelfApi;
  /** Fetches and runs the named styles (once a compile), so the video draws them at once; an id the shelf lacks rejects. */
  loadStyles: (ids: string[]) => Promise<Record<string, unknown>>;
  /** The files it was compiled from, with their modified times; a style loaded later adds its own. */
  files: Record<string, number>;
  width: number;
  height: number;
  fps: number;
};

export const compilePreview = async (source: ProjectSource, input: PreviewInputJson): Promise<Preview> => {
  const compiled = await compileProject(overlaySource(source, { [ENTRY]: previewEntry(input) }), PREVIEW_SLUG);
  const { project, kit } = compiled;
  const keys = kit.layerKeys(project.layers);
  const keyOf = (name: string) => {
    const i = project.layers.findIndex(l => l.name === name);
    return i < 0 ? undefined : keys[i];
  };
  return {
    Video: kit.makeProjectVideo(project) as React.ComponentType<Record<string, unknown>>,
    kit,
    layerKeys: Object.fromEntries(
      Object.entries(PREVIEW_LAYERS).map(([layer, name]) => [layer, keyOf(name)]),
    ) as Preview['layerKeys'],
    shelf: compiled.entry.shelf as ShelfApi,
    loadStyles: compiled.entry.loadStyles as Preview['loadStyles'],
    files: compiled.files,
    width: project.width,
    height: project.height,
    fps: project.fps,
  };
};

/** The prop edits that put a score and a region on the running video (every layer that takes them). */
export const scoreEdits = (p: Pick<Preview, 'layerKeys'>, score: TypeScore, region?: Region): Edits => {
  // the cover carries the score too (a style's cut re-crops the picture): a layer without a cover skips that path
  const paths: Record<LayerName, Record<string, unknown>> = {
    backdrop: { typeScore: score },
    behind: { score, ...(region && { region }), 'cover.typeScore': score },
    subject: { 'cover.typeScore': score },
    picture: { score },
    type: { score, ...(region && { region }), 'cover.typeScore': score },
  };
  const edits = emptyEdits();
  for (const [layer, patch] of Object.entries(paths) as [LayerName, Record<string, unknown>][]) {
    const key = p.layerKeys[layer];
    if (key) edits.props[key] = patch;
  }
  return edits;
};

/** A project's own picture: the props of its CoverBackdrop and Subject layers, from its compiled video. */
export const pictureOf = (
  project: ProjectDefinition,
): { cover?: Record<string, unknown>; subject?: Record<string, unknown> } => {
  const layers = Array.isArray(project?.layers) ? project.layers : [];
  const cover = layers.find(l => l.name === 'cover')?.props;
  const subjectProps = layers.find(l => l.name?.startsWith('subject') && l.props?.image != null)?.props;
  // the cover she follows is the project's: the preview gives her its own
  const subject = subjectProps && Object.fromEntries(Object.entries(subjectProps).filter(([k]) => k !== 'cover'));
  return { ...(cover && { cover }), ...(subject && { subject }) };
};
