import { afterAll, beforeAll } from 'vitest';
import { FileStorage } from '@/lib/server/storage/file';
import { rmDir, tmpDir } from './helpers';
import { servicesSuite } from './services.suite';

let dir: string; let storage: FileStorage;
beforeAll(() => { dir = tmpDir(); storage = new FileStorage(dir); });
afterAll(() => rmDir(dir));
servicesSuite('file storage', () => storage);
