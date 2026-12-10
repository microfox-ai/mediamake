/**
 * The pure half of picking whose words play: a project's fallback picture, whether its song is on this
 * computer, the line sung at a time, a transcript file read from its text, the files a person drops,
 * and a guard that lets only the newest of several overlapping loads land.
 */
import type { TranscriptFile } from '@/lib/transcript-cleaner/types';

const IMAGE = /\.(png|jpe?g|webp|gif|avif|svg)$/i;
const CLIP = /\.(mp4|webm|mov|m4v)$/i;
const AUDIO = /\.(wav|mp3|m4a|aac|ogg|oga|flac|aiff?)$/i;
const URL_LIKE = /^(https?:|data:|blob:)/;

/** The names a project's own picture goes by, in the order they are looked for. */
const PICTURE_NAMES = ['cover', 'picture', 'poster', 'artwork'];

/** The first of input/cover.*, input/picture.*, input/poster.*, input/artwork.* among a project's media paths (any image, any case); null when none. */
export const fallbackPicture = (paths: string[]): string | null => {
  for (const name of PICTURE_NAMES) {
    const re = new RegExp(`(^|/)input/${name}\\.[^/.]+$`, 'i');
    const found = paths.find(p => re.test(p) && IMAGE.test(p));
    if (found) return found;
  }
  return null;
};

const bare = (path: string) => path.replace(/^\/+/, '');

/** Whether the manifest's song is among the project's media paths (a URL is taken as there). */
export const audioPresent = (manifest: { audio: { src: string } }, paths: string[]): boolean => {
  const src = manifest.audio?.src ?? '';
  if (!src) return false;
  if (URL_LIKE.test(src)) return true;
  return paths.some(p => bare(p) === bare(src));
};

/**
 * A project's manifest as the player takes it: its asset paths turned into URLs (as the editor does), and
 * with no song path at all when the song isn't on this computer, so nothing tries to load it.
 */
export const playable = <M extends { audio: { src: string; duration: number }; assets: Record<string, string> }>(
  manifest: M,
  assetUrl: (path: string) => string,
  hasAudio: boolean,
): M => ({
  ...manifest,
  audio: { ...manifest.audio, src: hasAudio ? assetUrl(manifest.audio.src) : '' },
  assets: Object.fromEntries(Object.entries(manifest.assets ?? {}).map(([k, v]) => [k, assetUrl(v)])),
});

/** The line being sung at `t` seconds; null between lines. */
export const lineAt = <L extends { start: number; end: number }>(lines: L[], t: number): L | null =>
  lines.find(l => t >= l.start && t < l.end) ?? null;

/** Seconds as m:ss. */
export const clockOf = (seconds: number): string => {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * Lets only the newest of several overlapping runs land: a run started while another runs wins, and the
 * earlier one, done or failed, is only stale. A newest run that fails throws, and the value that landed
 * before it stays.
 */
export const latest = <T>() => {
  let newest = 0;
  let value: T | undefined;
  return {
    async run(job: () => Promise<T>): Promise<{ value: T } | { stale: true }> {
      const mine = ++newest;
      try {
        const done = await job();
        if (mine !== newest) return { stale: true };
        value = done;
        return { value: done };
      } catch (e) {
        if (mine !== newest) return { stale: true };
        throw e;
      }
    },
    /** The value of the last run that landed. */
    current: () => value,
  };
};

const isNumber = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

/** A transcript file's text, when it is one: words, each with its text, start and end. Else null. */
export const parseTranscript = (text: string): TranscriptFile | null => {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch {
    return null;
  }
  const words = (doc as { words?: unknown } | null)?.words;
  if (!Array.isArray(words) || !words.length) return null;
  const ok = words.every(w => w && typeof w.text === 'string' && isNumber(w.start) && isNumber(w.end));
  return ok ? (doc as TranscriptFile) : null;
};

export const TRANSCRIPT_SUFFIX = '.transcript.json';

/** A song's name from its transcript file's name. */
export const songNameOf = (fileName: string): string =>
  fileName.toLowerCase().endsWith(TRANSCRIPT_SUFFIX)
    ? fileName.slice(0, -TRANSCRIPT_SUFFIX.length)
    : fileName.replace(/\.[^.]*$/, '');

type Named = { name: string; type: string };

/** Files dropped or chosen together: the transcript (a .transcript.json, else a .json), the audio and a picture. */
export const sortDropped = <F extends Named>(files: F[]): { transcript: F | null; audio: F | null; image: F | null } => ({
  transcript:
    files.find(f => f.name.toLowerCase().endsWith(TRANSCRIPT_SUFFIX)) ?? files.find(f => /\.json$/i.test(f.name)) ?? null,
  audio: files.find(f => f.type.startsWith('audio/') || AUDIO.test(f.name)) ?? null,
  image: files.find(f => f.type.startsWith('image/') || IMAGE.test(f.name)) ?? null,
});

/** Where a project's images are: its slug, its manifest's assets (name → URL, or a path) and the source's URL for a path. */
export type ImagePlace = { slug: string; assets: Record<string, string>; assetUrl: (path: string) => string };

/**
 * An image named as the kit names it, as a URL: a URL as it is (staticFile() gives one when the project's
 * code runs), a manifest asset name (relative to input/), a path as staticFile() takes it (<slug>/input/…,
 * also with a leading / or projects/), else a path relative to the project's input/.
 */
export const imageUrl = (image: string, { slug, assets, assetUrl }: ImagePlace): string => {
  if (URL_LIKE.test(image)) return image;
  const named = assets[image];
  if (named) return URL_LIKE.test(named) ? named : assetUrl(named);
  const path = image.replace(/^\/+/, '').replace(/^projects\//, '');
  if (path.startsWith(`${slug}/`)) return assetUrl(path);
  return assetUrl(`${slug}/input/${path.replace(/^input\//, '')}`);
};

/**
 * A still of the cover for a thumbnail, as CoverBackdrop finds its picture: its first stage, else its
 * `image`, else the first picture among the manifest's assets. Null for a clip or none.
 */
export const coverThumb = (cover: Record<string, unknown> | undefined, place: ImagePlace): string | null => {
  if (!cover) return null;
  const stages = (cover.stages as { images?: unknown } | undefined)?.images;
  const stage = Array.isArray(stages) && typeof stages[0] === 'string' ? stages[0] : undefined;
  const image = stage ?? (typeof cover.image === 'string' && cover.image ? cover.image : Object.keys(place.assets).find(k => IMAGE.test(k)));
  if (!image || CLIP.test(image)) return null;
  return imageUrl(image, place);
};

/** The picker's tabs: A Library song only for a member the Library is open to. */
export type PickTab = 'sample' | 'project' | 'file' | 'library';
/** What the picker remembers: the tab the person last chose by hand, while it still holds. */
export type TabMemory = { chosen: PickTab | null };
/** What happens to the picker: the person chose a tab, a pick of a kind landed, a folder of songs was opened. */
export type TabEvent = { chose: PickTab } | { landed: PickTab } | { folder: true };

/** A tab chosen by hand holds until a pick of another kind lands or a new folder is opened. */
export const tabAfter = (memory: TabMemory, event: TabEvent): TabMemory => {
  if ('chose' in event) return { chosen: event.chose };
  if ('folder' in event) return { chosen: null };
  return memory.chosen && memory.chosen !== event.landed ? { chosen: null } : memory;
};

/** The open tab: the one chosen by hand; else what is picked, an open folder's songs when nothing is. */
export const openTab = (memory: TabMemory, picked: PickTab, folderOpen: boolean): PickTab =>
  memory.chosen ?? (picked === 'sample' && folderOpen ? 'file' : picked);
