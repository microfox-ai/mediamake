import { NextRequest, NextResponse } from 'next/server';
import { answer, caller, failed, keptBack, placeOf, refuse, through } from '@/lib/cloud-library/http';
import { blobKey, createReadUrl, storageReady } from '@/lib/cloud-library/storage';
import { libraryDB, logUsage } from '@/lib/cloud-library/store';
import type { SlotFile } from '@/lib/cloud-library';
import { canWrite } from '@/lib/editor/project-access';
import { CLEAN_KEY, cleanMarkOf, playedOf, songwritersOf, type LibrarySong, type SlotSummary } from '@/lib/transcript-cleaner/library';

/**
 * The Transcript Cleaner's reads of a Songs collection in the Cloud Library (lib/transcript-cleaner/library). Only
 * reads: a transcript goes back with the Library's own routes (/api/library/files, then /api/library/entries), on the
 * person's click. Behind the middleware and the Library's checks (lib/cloud-library/http): the cohort, then the space.
 *
 * GET ?space=<id>&collection=<id>
 *       every entry with its transcript, master and preview (name, SHA-256, size, when added) and its transcript's clean mark,
 *       and whether the caller may change them. Counted as a search.
 * GET ?space=<id>&collection=<id>&entry=<id> [&audio=1]
 *       one entry: its transcript's text (counted as a read), its written lyrics, its captions' text when it has
 *       them (counted as a read), its songwriters as its DistroKid details name them, and with audio=1 a signed link to
 *       what the screen plays: its preview (a small copy of the master), else its master (counted as a download).
 */

const summary = (file: SlotFile | undefined): SlotSummary | undefined =>
  file && { name: file.name, sha256: file.sha256, size: file.size, addedAt: file.addedAt, ...(file.madeFrom && { madeFrom: file.madeFrom }) };

function songOf(doc: { slug: string; title: string; rev: number; updatedAt: string; slots?: Record<string, SlotFile[]>; extra?: Record<string, unknown> }): LibrarySong {
  const transcript = summary(doc.slots?.transcript?.[0]);
  const master = summary(doc.slots?.master?.[0]);
  const preview = summary(doc.slots?.preview?.[0]);
  const clean = cleanMarkOf(doc.extra?.[CLEAN_KEY]);
  return { slug: doc.slug, title: doc.title, rev: doc.rev, updatedAt: doc.updatedAt, ...(transcript && { transcript }), ...(master && { master }), ...(preview && { preview }), ...(clean && { clean }) };
}

export async function GET(req: NextRequest) {
  const { clientId, usage } = caller(req);
  if (!clientId) return refuse('Sign in first', 401);
  const params = req.nextUrl.searchParams;
  try {
    const at = await placeOf(clientId, params.get('space'), params.get('collection'), 'read');
    if ('response' in at) return at.response;
    if (!at.collection) return refuse('collection is a Songs collection’s id, e.g. songs');
    const collection = await libraryDB.collection(at.space.id, at.collection);
    const here = at.shared?.to ?? at.space;
    if (!collection) return refuse(`No collection ${params.get('collection')} in the ${here.name} space`, 404);
    if (!collection.template.slots.some(slot => slot.key === 'transcript')) return refuse(`${collection.name} has no transcript slot: the Transcript Cleaner opens a Songs collection`);
    const place = { space: here.id, spaceName: here.name, collection: at.shared?.as ?? at.collection, name: collection.name, ...(at.shared && { sharedBy: at.shared.by }) };
    const mayWrite = at.shared ? at.space.role === 'editor' : canWrite(at.space.role);

    const slug = params.get('entry');
    if (!slug) {
      const docs = await libraryDB.slotIndex(at.space.id, at.collection, ['transcript', 'master', 'preview'], [CLEAN_KEY], at.shared?.share);
      await logUsage({ ...through(usage, at), space: at.space.id, collection: at.collection, action: 'search' });
      return NextResponse.json({ place: { ...place, entries: docs.length, mayWrite }, songs: docs.map(songOf) });
    }

    const kept = await keptBack(at, slug.toLowerCase());
    if (kept) return kept;
    const doc = await libraryDB.entry(at.space.id, at.collection, slug.toLowerCase());
    if (!doc) return refuse(`No ${place.collection}/${slug} in the ${here.name} space`, 404);
    const writers = songwritersOf(doc.fields.distrokid);
    const song = { ...songOf(doc), ...(writers.length && { songwriters: writers }) };
    if (!song.transcript) return refuse(`${doc.title} has no transcript in the Library yet`, 404);
    const text = await libraryDB.storedText(at.space.id, song.transcript.sha256);
    if (text === null) return refuse(`${song.transcript.name} is not in storage, or too large to read here`, 413);
    await logUsage({ ...through(usage, at), space: at.space.id, collection: at.collection, action: 'read', bytes: song.transcript.size });
    let audio: string | undefined;
    const played = playedOf(song);
    if (params.get('audio') === '1' && played) {
      if (!storageReady()) return refuse('File storage is not set up on this server', 503);
      audio = await createReadUrl(blobKey(at.space.id, played.sha256), played.name);
      await logUsage({ ...through(usage, at), space: at.space.id, collection: at.collection, action: 'fetch', bytes: played.size });
    }
    const lyrics = typeof doc.fields.lyrics === 'string' ? doc.fields.lyrics : undefined;
    // the captions as the owner corrected them, for the Captions tab: left out when they can't be read
    const cap = doc.slots?.captions?.[0];
    const captions = cap ? await libraryDB.storedText(at.space.id, cap.sha256) : null;
    if (cap && captions) await logUsage({ ...through(usage, at), space: at.space.id, collection: at.collection, action: 'read', bytes: cap.size });
    return answer({ place: { ...place, mayWrite }, song, transcript: text, ...(lyrics && { lyrics }), ...(captions && { captions }), ...(audio && { audio }) });
  } catch (error) {
    return failed('read the Library', error);
  }
}
