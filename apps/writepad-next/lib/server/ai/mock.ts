import 'server-only';
import { simulateReadableStream } from 'ai';
import { MockLanguageModelV2 } from 'ai/test';
import { isProd } from '../env';
import type { ModelFactory } from './providers';

/**
 * Deterministic fake model for browser tests and offline demos (WRITEPAD_AI_MOCK=1).
 * Refused in production. It never calls a provider and ignores the key.
 */
export function mockModelFactory(): ModelFactory | undefined {
  if (process.env.WRITEPAD_AI_MOCK !== '1') return undefined;
  if (isProd()) throw new Error('WRITEPAD_AI_MOCK must not be enabled in production');
  const answer = (options: { prompt: unknown }) => JSON.stringify(options.prompt).includes('suggest replacements') ? '["stirred", "rose", "awoke", "got up"]' : ' and looked out over the grey harbor.';
  const usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };
  return () => new MockLanguageModelV2({
    doGenerate: async (options) => ({ finishReason: 'stop', usage, content: [{ type: 'text', text: answer(options) }], warnings: [] }),
    // Streams in small pieces so the UI's progressive rendering is exercised for real.
    doStream: async (options) => ({
      stream: simulateReadableStream({
        initialDelayInMs: 20, chunkDelayInMs: 25,
        chunks: [
          { type: 'stream-start', warnings: [] },
          { type: 'text-start', id: 't' },
          ...(answer(options).match(/.{1,6}/g) ?? []).map((delta) => ({ type: 'text-delta' as const, id: 't', delta })),
          { type: 'text-end', id: 't' },
          { type: 'finish', finishReason: 'stop', usage },
        ],
      }),
    }),
  }) as never;
}
