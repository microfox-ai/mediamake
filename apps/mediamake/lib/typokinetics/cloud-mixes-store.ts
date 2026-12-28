import { getDatabase } from '../mongodb';
import { MOST_CLOUD_MIXES } from './cloud-mixes';
import type { FontMix } from './font-mixes';

/** Font mixes members saved for everyone, in MongoDB `typokinetics_font_mixes` (see ./cloud-mixes): one per id. */
const COLLECTION = 'typokinetics_font_mixes';

/** A saved mix as it is kept: the mix, the account that made it (never sent to anyone), its maker's name as shown, and when. */
export type StoredMix = Pick<FontMix, 'id' | 'name' | 'kind' | 'faces' | 'about' | 'tags'> & { clientId: string; by: string; at: string };

async function collection() {
  return (await getDatabase()).collection<StoredMix>(COLLECTION);
}

let indexed: Promise<unknown> | null = null;
function ensureIndexes() {
  indexed ??= (async () => {
    await (await collection()).createIndex({ id: 1 }, { unique: true });
    await (await collection()).createIndex({ clientId: 1 });
    await (await collection()).createIndex({ at: -1 });
  })().catch(error => {
    indexed = null;
    throw error;
  });
  return indexed;
}

const plain = { projection: { _id: 0 } } as const;

export const cloudMixesDB = {
  /** Every saved mix, newest first (the newest MOST_CLOUD_MIXES). */
  async list(): Promise<StoredMix[]> {
    return (await collection()).find({}, plain).sort({ at: -1 }).limit(MOST_CLOUD_MIXES).toArray();
  },

  /** How many mixes an account has saved. */
  async countBy(clientId: string): Promise<number> {
    return (await collection()).countDocuments({ clientId });
  },

  /** Saves a mix for an account; a mix with the same id (the same faces) that is already there stays as it was. */
  async add(clientId: string, by: string, mix: FontMix): Promise<'added' | 'exists'> {
    await ensureIndexes();
    const { id, name, kind, faces, about, tags } = mix;
    const result = await (await collection()).updateOne({ id }, { $setOnInsert: { id, name, kind, faces, about, tags, clientId, by, at: new Date().toISOString() } }, { upsert: true });
    return result.upsertedCount ? 'added' : 'exists';
  },

  async get(id: string): Promise<StoredMix | null> {
    return (await collection()).findOne({ id }, plain);
  },

  async remove(id: string): Promise<void> {
    await (await collection()).deleteOne({ id });
  },
};
