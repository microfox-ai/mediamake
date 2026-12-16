import { afterAll, beforeAll, describe, it } from 'vitest';
import { MongoStorage } from '@/lib/server/storage/mongo';
import { mongodAvailable, startMongod } from './helpers';
import { servicesSuite } from './services.suite';

// Runs against a REAL throwaway mongod when one is installed (or WRITEPAD_TEST_MONGODB_URI is set).
const external = process.env.WRITEPAD_TEST_MONGODB_URI;
if (external || mongodAvailable) {
  let storage: MongoStorage; let stop: () => Promise<void> = async () => {};
  beforeAll(async () => {
    const m = external ? { uri: external, stop: async () => {} } : await startMongod(27555);
    stop = m.stop;
    storage = new MongoStorage(m.uri, `writepad_test_${Date.now()}`);
  }, 60_000);
  afterAll(async () => { await storage.close(); await stop(); });
  servicesSuite('MongoDB', () => storage);
} else {
  describe('MongoDB adapter', () => { it.skip('skipped: no mongod found (set WRITEPAD_TEST_MONGODB_URI)', () => {}); });
}
