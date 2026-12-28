'use client';

import { uploadFiles } from '@/components/cloud-library/api';
import type { SpaceOverview } from '@/lib/cloud-library/view';
import { tierHasFeature, type MemberTier } from '@/lib/memberships/tiers';
import type { LibraryCollection, LibraryPlace, LibrarySong, SlotSummary } from '@/lib/transcript-cleaner/library';

/*
 * The Transcript Cleaner's calls to the Cloud Library: who is signed in and whether their membership opens the
 * Library, the Songs collections they can open, a collection's songs, one song's transcript and master, and the save.
 * Reads go through /api/transcript-cleaner/library; a save goes through the Library's own routes (a dry run first, for
 * the sentence the person says yes to), so its checks hold as they do on the Library's page.
 */

export interface Me {
  tier: MemberTier;
  /** The membership opens the Cloud Library (the cohort and admins, for now). The server checks it again. */
  library: boolean;
}

/** A refused call: its words, and the status (409 when the entry changed since it was read). */
export class LibraryError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new LibraryError(json.error ?? `It failed (${res.status})`, res.status);
  return json as T;
}

const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/** Who is signed in, or null (signed out, or the page can't tell). */
export async function whoAmI(): Promise<Me | null> {
  try {
    const me = await call<{ clientId?: string; tier?: MemberTier }>('/api/me');
    if (!me.clientId) return null;
    const tier = me.tier ?? 'public';
    return { tier, library: tierHasFeature(tier, 'cloudLibrary') };
  } catch {
    return null;
  }
}

/** Every collection with a transcript slot that the account can open. A collection another space shares shows once, under its own space when the account can open that too. */
export async function songCollections(): Promise<LibraryCollection[]> {
  const { spaces } = await call<{ spaces: SpaceOverview[] }>('/api/library');
  const mine = new Set(spaces.map(s => s.space.id));
  const out: LibraryCollection[] = [];
  for (const { space, collections } of spaces) {
    for (const c of collections) {
      if (!c.slots?.some(slot => slot.key === 'transcript')) continue;
      if (c.shared && mine.has(c.shared.from)) continue;
      out.push({ space: space.id, spaceName: space.name, collection: c.slug, name: c.name, entries: c.entries, ...(c.shared && { sharedBy: c.shared.by }) });
    }
  }
  return out;
}

const base = (space: string, collection: string) => `/api/transcript-cleaner/library?space=${encodeURIComponent(space)}&collection=${encodeURIComponent(collection)}&device=web`;

export const listSongs = (space: string, collection: string) => call<{ place: LibraryPlace; songs: LibrarySong[] }>(base(space, collection));

export const readSong = (space: string, collection: string, slug: string, audio: boolean) =>
  call<{ place: LibraryPlace; song: LibrarySong; transcript: string; lyrics?: string; captions?: string; audio?: string }>(`${base(space, collection)}&entry=${encodeURIComponent(slug)}${audio ? '&audio=1' : ''}`);

export interface SaveBody {
  space: string;
  collection: string;
  slug: string;
  rev: number;
  /** The new transcript, already in the space's storage (`uploadTranscript`), or only named for a dry run. */
  transcript?: { sha256: string; name: string; size: number; madeFrom?: SlotSummary['madeFrom'] };
  fields?: Record<string, unknown>;
}

const saveRequest = (b: SaveBody, dry: boolean) => ({
  space: b.space,
  collection: b.collection,
  slug: b.slug,
  rev: b.rev,
  ...(b.fields && { fields: b.fields }),
  ...(b.transcript && { files: [{ slot: 'transcript', sha256: b.transcript.sha256, name: b.transcript.name, size: b.transcript.size, ...(b.transcript.madeFrom && { madeFrom: b.transcript.madeFrom }) }] }),
  ...(dry && { dry: true }),
  device: 'web',
});

/** What a save would change, and the Library's own sentence to ask with. Nothing is saved or uploaded. */
export const dryRun = (b: SaveBody) => call<{ ask: string; changes: { what: string; from?: unknown; to?: unknown }[]; warnings: string[] }>('/api/library/entries', post(saveRequest(b, true)));

/** The save, after the person said yes. Refused (409) when the entry changed since it was read. */
export const saveEntry = (b: SaveBody) => call<{ ref: string; changed: boolean; warnings: string[]; entry: { rev: number } }>('/api/library/entries', post(saveRequest(b, false)));

/** Sends the new transcript to the space's storage (a content it already stores is not sent again). */
export async function uploadTranscript(space: string, collection: string, file: File, onStep: (text: string) => void): Promise<string> {
  const [sha] = await uploadFiles(space, [file], onStep, collection);
  return sha;
}

/** The Cleaner's own folder in this browser's private storage, for a collection's songs: their transcripts, masters and revisions. */
export async function browserFolder(space: string, collection: string): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  let dir = await root.getDirectoryHandle('transcript-cleaner', { create: true });
  for (const name of ['library', space, collection]) dir = await dir.getDirectoryHandle(name, { create: true });
  return dir;
}

/** The entry's page in the Library. */
export const entryHref = (space: string, collection: string, slug: string) => `/app/library?space=${encodeURIComponent(space)}&c=${encodeURIComponent(collection)}&e=${encodeURIComponent(slug)}`;
