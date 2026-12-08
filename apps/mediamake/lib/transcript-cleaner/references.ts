import { listFileNames, readFileIn, readJsonIn } from '@/lib/revisions/fs';
import { CAPTIONS_SUFFIX, captionsOf, detailsLyrics, parseLyrics, type Captions, type WrittenLyrics } from './lyrics';
import { TRANSCRIPT_SUFFIX, type SongEntry } from './types';

/*
 * Reads a song's references from its folder, the way the Transcript Cleaner reads the transcript (the folder picked, or
 * the one the dev server opens by path): only reads, nothing is written.
 *
 * Written lyrics, the first found:
 * 1. `<stem> - lyrics.txt`, a track's own lyrics (an album folder holds one per track);
 * 2. `lyrics.txt`, when the folder holds this song alone (a single);
 * 3. `plainLyrics` in `distrokid-details.json`: a single's object, or the entry of an album's list whose audioFile has
 *    the transcript's stem.
 * Captions: `<stem>.captions.json` (lyrics.ts, captionsOf).
 */

export interface SongReferences {
  lyrics: WrittenLyrics | null;
  captions: Captions | null;
  /** Files that are there but couldn't be read, with why. */
  problems: string[];
}

export const DETAILS_FILE = 'distrokid-details.json';
export const LYRICS_FILE = 'lyrics.txt';
export const trackLyricsFile = (stem: string) => `${stem} - lyrics.txt`;
export const captionsFile = (stem: string) => `${stem}${CAPTIONS_SUFFIX}`;

export async function readSongReferences(dir: FileSystemDirectoryHandle, entry: SongEntry): Promise<SongReferences> {
  const stem = entry.title;
  const problems: string[] = [];
  const names = new Set(await listFileNames(dir));
  const alone = [...names].filter(n => n.endsWith(TRANSCRIPT_SUFFIX)).length <= 1;

  const text = async (name: string) => {
    const file = names.has(name) ? await readFileIn(dir, name) : null;
    const t = file ? await file.text() : '';
    return t.trim() ? t : null;
  };

  let lyrics: WrittenLyrics | null = null;
  for (const name of [trackLyricsFile(stem), ...(alone ? [LYRICS_FILE] : [])]) {
    const t = await text(name);
    if (t) {
      lyrics = { source: name, lines: parseLyrics(t) };
      break;
    }
  }
  if (!lyrics && names.has(DETAILS_FILE)) {
    try {
      const details = await readJsonIn(dir, DETAILS_FILE);
      const t = details ? detailsLyrics(details.data, stem) : null;
      if (t) lyrics = { source: DETAILS_FILE, lines: parseLyrics(t) };
    } catch (err) {
      problems.push(`${DETAILS_FILE}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  let captions: Captions | null = null;
  const capName = captionsFile(stem);
  if (names.has(capName)) {
    try {
      const read = await readJsonIn(dir, capName);
      captions = read ? captionsOf(read.data, capName) : null;
      if (!captions) problems.push(`${capName}: no captions in it`);
    } catch (err) {
      problems.push(`${capName}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { lyrics, captions, problems };
}
