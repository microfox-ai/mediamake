import { getDatabase } from '../mongodb';
import type { LookStar } from './stars';

/** Stars on the Typokinetics page's looks, in MongoDB `typokinetics_stars` (see ./stars): one per account and look. */
const COLLECTION = 'typokinetics_stars';

async function collection() {
  return (await getDatabase()).collection<LookStar>(COLLECTION);
}

let indexed: Promise<unknown> | null = null;
function ensureIndexes() {
  indexed ??= (async () => {
    await (await collection()).createIndex({ key: 1, clientId: 1 }, { unique: true });
    await (await collection()).createIndex({ clientId: 1 });
  })().catch(error => {
    indexed = null;
    throw error;
  });
  return indexed;
}

export const lookStarsDB = {
  /** Stars the looks for an account; a look it already starred stays as it was. */
  async add(clientId: string, keys: string[]) {
    await ensureIndexes();
    const at = new Date().toISOString();
    await (await collection()).bulkWrite(
      keys.map(key => ({ updateOne: { filter: { key, clientId }, update: { $setOnInsert: { at } }, upsert: true } })),
      { ordered: false },
    );
  },

  async remove(clientId: string, keys: string[]) {
    await (await collection()).deleteMany({ clientId, key: { $in: keys } });
  },

  /** The looks an account starred. */
  async mine(clientId: string): Promise<string[]> {
    const rows = await (await collection()).find({ clientId }, { projection: { _id: 0, key: 1 } }).toArray();
    return rows.map(row => row.key);
  },

  /** How many accounts starred each look. */
  async counts(): Promise<Record<string, number>> {
    const rows = await (await collection()).aggregate<{ _id: string; count: number }>([{ $group: { _id: '$key', count: { $sum: 1 } } }]).toArray();
    return Object.fromEntries(rows.map(row => [row._id, row.count]));
  },
};
