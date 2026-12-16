import 'server-only';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import type { LanguageModel } from 'ai';

export const PROVIDERS = ['anthropic', 'openai', 'google'] as const;
export type Provider = (typeof PROVIDERS)[number];

/**
 * Suggested model ids shown in Settings. They are suggestions only: the user can type any id
 * their key can use, so a retired or new model never blocks anyone. Verify against each
 * provider's current model list before relying on a default.
 */
export const MODEL_SUGGESTIONS: Record<Provider, { fast: string; strong: string; all: string[] }> = {
  anthropic: { fast: 'claude-haiku-5-5', strong: 'claude-sonnet-5-5', all: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'] },
  openai: { fast: 'gpt-4o-mini', strong: 'gpt-4o', all: ['gpt-4o-mini', 'gpt-4o'] },
  google: { fast: 'gemini-2.5-flash', strong: 'gemini-2.5-pro', all: ['gemini-2.5-flash', 'gemini-2.5-pro'] },
};

export type ModelFactory = (provider: Provider, model: string, apiKey: string) => LanguageModel;

export const defaultModelFactory: ModelFactory = (provider, model, apiKey) => {
  switch (provider) {
    case 'anthropic': return createAnthropic({ apiKey })(model);
    case 'openai': return createOpenAI({ apiKey })(model);
    case 'google': return createGoogleGenerativeAI({ apiKey })(model);
  }
};
