import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getCore } from '@/lib/core/server';
import { makeCtx, type Ctx } from '@/lib/server/ctx';
import type { Storage } from '@/lib/server/storage/types';

process.env.WRITEPAD_ENCRYPTION_SECRET = 'test-encryption-secret-at-least-32-chars-long';
process.env.WRITEPAD_SESSION_SECRET = 'test-session-secret-at-least-32-chars-long!!';

export const as = (storage: Storage, userId: string, via: 'session' | 'token' = 'session', over: Partial<Ctx> = {}): Ctx =>
  makeCtx({ id: userId, via }, { storage, core: getCore(), ...over });

export const tmpDir = () => mkdtempSync(path.join(tmpdir(), 'wp-test-'));
export const rmDir = (d: string) => rmSync(d, { recursive: true, force: true });

export const mongodAvailable = (() => { try { return spawnSync('mongod', ['--version'], { shell: true }).status === 0; } catch { return false; } })();

/** Starts a throwaway local mongod for the Mongo adapter tests. */
export async function startMongod(port: number): Promise<{ uri: string; stop: () => Promise<void> }> {
  const dir = tmpDir();
  const proc: ChildProcess = spawn('mongod', ['--dbpath', dir, '--port', String(port), '--bind_ip', '127.0.0.1', '--quiet'], { stdio: 'ignore', shell: false });
  const { MongoClient } = await import('mongodb');
  const uri = `mongodb://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    try { const c = new MongoClient(uri, { serverSelectionTimeoutMS: 500 }); await c.connect(); await c.close(); break; }
    catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  return { uri, stop: async () => { proc.kill(); await new Promise((r) => setTimeout(r, 800)); rmDir(dir); } };
}
