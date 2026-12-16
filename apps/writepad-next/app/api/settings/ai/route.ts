import { aiSettingsOut, aiSettingsPatch } from '@/lib/server/ai-schemas';
import { makeCtx } from '@/lib/server/ctx';
import { defineRoute } from '@/lib/server/route';
import { getAiSettings, updateAiSettings } from '@/lib/server/services/ai-settings';

export const GET = defineRoute({ output: aiSettingsOut, handler: async ({ principal }) => getAiSettings(makeCtx(principal)) });

export const PUT = defineRoute({
  body: aiSettingsPatch, output: aiSettingsOut,
  handler: async ({ principal, body }) => updateAiSettings(makeCtx(principal), body),
});
