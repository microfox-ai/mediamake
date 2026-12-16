import type { Ctx } from '../ctx';
import { decryptSecret, encryptSecret } from '../crypto';
import { AppError, invalid } from '../errors';
import { MODEL_SUGGESTIONS, PROVIDERS, defaultModelFactory, type Provider } from '../ai/providers';
import type { AiSettings, UserSettingsRec } from '../types';
import { generateText } from 'ai';

const blank = (): AiSettings => ({ preferredProvider: null, model: '', autocompleteModel: '', alternativesModel: '', keys: {} });

async function load(ctx: Ctx): Promise<UserSettingsRec> {
  return (await ctx.storage.getUserSettings(ctx.principal.id)) ?? { ownerId: ctx.principal.id, ai: blank(), updatedAt: ctx.now().toISOString() };
}
async function store(ctx: Ctx, s: UserSettingsRec) { s.updatedAt = ctx.now().toISOString(); await ctx.storage.putUserSettings(s); }

/** What the browser may see: which providers have a key and its last 4 characters. Never the key. */
export async function getAiSettings(ctx: Ctx) {
  const { ai } = await load(ctx);
  const info = (p: Provider) => (ai.keys[p] ? { set: true, last4: ai.keys[p]!.last4, savedAt: ai.keys[p]!.savedAt } : { set: false, last4: '', savedAt: '' });
  const keys = { anthropic: info('anthropic'), openai: info('openai'), google: info('google') };
  return { preferredProvider: ai.preferredProvider, model: ai.model, autocompleteModel: ai.autocompleteModel, alternativesModel: ai.alternativesModel, keys, suggestions: MODEL_SUGGESTIONS };
}

export async function updateAiSettings(ctx: Ctx, patch: Partial<Pick<AiSettings, 'preferredProvider' | 'model' | 'autocompleteModel' | 'alternativesModel'>>) {
  const s = await load(ctx);
  if (patch.preferredProvider !== undefined) {
    if (patch.preferredProvider && !s.ai.keys[patch.preferredProvider]) throw invalid('no_key', 'Add a key for that provider first');
    s.ai.preferredProvider = patch.preferredProvider;
  }
  for (const k of ['model', 'autocompleteModel', 'alternativesModel'] as const) if (patch[k] !== undefined) s.ai[k] = patch[k]!.trim();
  await store(ctx, s);
  return getAiSettings(ctx);
}

export async function setProviderKey(ctx: Ctx, provider: Provider, key: string) {
  const k = key.trim();
  if (k.length < 8 || k.length > 400 || /\s/.test(k)) throw invalid('bad_key', 'That does not look like an API key');
  const s = await load(ctx);
  s.ai.keys[provider] = { enc: encryptSecret(k, ctx.principal.id), last4: k.slice(-4), savedAt: ctx.now().toISOString() };
  s.ai.preferredProvider ??= provider;
  await store(ctx, s);
  return getAiSettings(ctx);
}

export async function deleteProviderKey(ctx: Ctx, provider: Provider) {
  const s = await load(ctx);
  delete s.ai.keys[provider];
  if (s.ai.preferredProvider === provider) s.ai.preferredProvider = PROVIDERS.find((p) => s.ai.keys[p]) ?? null;
  await store(ctx, s);
  return getAiSettings(ctx);
}

export type Purpose = 'general' | 'autocomplete' | 'alternatives';
export interface Resolved { provider: Provider; model: string; apiKey: string }

/** Picks provider, model and key for a purpose. Throws a friendly error when nothing is connected. */
export async function resolveModel(ctx: Ctx, purpose: Purpose, force?: Provider): Promise<Resolved> {
  const { ai } = await load(ctx);
  const provider = force ?? ai.preferredProvider ?? PROVIDERS.find((p) => ai.keys[p]) ?? null;
  const entry = provider ? ai.keys[provider] : undefined;
  if (!provider || !entry) throw new AppError(409, 'ai_not_configured', 'Connect an AI provider in Settings to use this feature.');
  const sugg = MODEL_SUGGESTIONS[provider];
  const chosen = (purpose === 'autocomplete' ? ai.autocompleteModel : purpose === 'alternatives' ? ai.alternativesModel : '') || ai.model;
  // a model chosen for another provider would fail; fall back to that provider's suggestion
  const model = chosen && (!ai.preferredProvider || ai.preferredProvider === provider) ? chosen : purpose === 'general' ? sugg.strong : sugg.fast;
  return { provider, model, apiKey: decryptSecret(entry.enc, ctx.principal.id) };
}

/** Maps provider failures to safe messages. Never includes the key, the request or provider internals. */
export function providerError(e: unknown): AppError {
  const status = (e as { statusCode?: number; status?: number })?.statusCode ?? (e as { status?: number })?.status;
  if ((e as Error)?.name === 'AbortError') return new AppError(499, 'aborted', 'Request cancelled');
  if (status === 401 || status === 403) return new AppError(502, 'ai_key_rejected', 'The provider rejected your API key. Check it in Settings.');
  if (status === 429) return new AppError(502, 'ai_provider_busy', 'The AI provider is rate limiting this key. Try again shortly.');
  if (status === 404) return new AppError(502, 'ai_model_not_found', 'The provider does not know that model. Choose another in Settings.');
  return new AppError(502, 'ai_provider_error', 'The AI provider could not complete the request.');
}

export async function testConnection(ctx: Ctx, provider: Provider) {
  const r = await resolveModel(ctx, 'general', provider);
  const t0 = Date.now();
  try {
    const factory = ctx.aiFactory ?? defaultModelFactory;
    await generateText({ model: factory(r.provider, r.model, r.apiKey), prompt: 'Reply with the single word: ok', maxOutputTokens: 8, abortSignal: AbortSignal.timeout(20_000) });
  } catch (e) { throw providerError(e); }
  return { provider: r.provider, model: r.model, ms: Date.now() - t0 };
}
