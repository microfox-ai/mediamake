import 'server-only';
import { dataDir, isProd } from '../env';
import { FileStorage } from './file';
import { MongoStorage } from './mongo';
import type { Storage } from './types';

const g = globalThis as unknown as { __wpStorage?: Storage };

/** One storage instance per process (survives dev hot reloads). */
export function getStorage(): Storage {
  if (g.__wpStorage) return g.__wpStorage;
  const kind = process.env.WRITEPAD_STORAGE ?? (isProd() ? 'mongo' : 'file');
  if (kind === 'mongo') {
    const uri = process.env.WRITEPAD_MONGODB_URI;
    if (!uri) throw new Error('WRITEPAD_MONGODB_URI is required when WRITEPAD_STORAGE=mongo');
    g.__wpStorage = new MongoStorage(uri, process.env.WRITEPAD_MONGODB_DB ?? 'writepad');
  } else {
    if (isProd()) throw new Error('The file storage adapter is for local development only; use WRITEPAD_STORAGE=mongo in production');
    g.__wpStorage = new FileStorage(dataDir());
  }
  return g.__wpStorage;
}
