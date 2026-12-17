import 'server-only';
import { randomBytes } from 'node:crypto';
import { getCore } from '../core/server';
import type { Core } from '../core/types';
import type { Principal } from './auth';
import { mockModelFactory } from './ai/mock';
import { getStorage } from './storage';
import type { Storage } from './storage/types';

/** Everything a service needs. The UI routes, the MCP endpoint and the CLI all build one of these. */
export interface Ctx {
  principal: Principal;
  storage: Storage;
  core: Core;
  now: () => Date;
  /** Injected in tests to mock AI providers. */
  aiFactory?: import('./ai/providers').ModelFactory;
}

export const makeCtx = (principal: Principal, overrides: Partial<Ctx> = {}): Ctx =>
  ({ principal, storage: getStorage(), core: getCore(), now: () => new Date(), aiFactory: mockModelFactory(), ...overrides });

export const newId = (prefix: string) => `${prefix}_${randomBytes(9).toString('base64url')}`;
