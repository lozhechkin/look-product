import {
  FailoverModelProvider,
  GeminiModelProvider,
  MockModelProvider,
  OpenAIModelProvider,
  ProductAIGateway,
  type ModelProvider,
} from '@sprezzo/ai-gateway';
import { TenantScopedRepo } from '@sprezzo/domain';
import type { WorkerEnv } from './env.js';
import { createApp } from './miniapp-api.js';

export function buildGatewayFromEnv(
  env: WorkerEnv,
  repo: TenantScopedRepo,
  fetchImpl?: typeof fetch
): ProductAIGateway {
  const openAiKey = env.OPENAI_API_KEY?.trim() ?? '';
  const geminiKey = env.GEMINI_API_KEY?.trim() ?? '';
  const preferred = (env.AI_PROVIDER ?? 'openai').trim().toLowerCase();

  const openAiModels = {
    tier1Model: env.TIER1_MODEL ?? 'gpt-4o-mini',
    tier2Model: env.TIER2_MODEL ?? 'gpt-4.1',
  };
  const geminiModels = {
    tier1Model: env.GEMINI_TIER1_MODEL ?? 'gemini-2.5-flash',
    tier2Model: env.GEMINI_TIER2_MODEL ?? 'gemini-2.5-pro',
  };

  let provider: ModelProvider;
  let models = openAiModels;

  if (env.USE_MOCK_AI === 'true' || (!openAiKey && !geminiKey)) {
    provider = new MockModelProvider();
  } else if (preferred === 'gemini' || (!openAiKey && geminiKey)) {
    const primary = new GeminiModelProvider({ apiKey: geminiKey, fetchImpl });
    models = geminiModels;
    provider = openAiKey
      ? new FailoverModelProvider(primary, new OpenAIModelProvider({ apiKey: openAiKey, fetchImpl }), openAiModels)
      : primary;
  } else {
    const primary = new OpenAIModelProvider({ apiKey: openAiKey, fetchImpl });
    models = openAiModels;
    provider = geminiKey
      ? new FailoverModelProvider(primary, new GeminiModelProvider({ apiKey: geminiKey, fetchImpl }), geminiModels)
      : primary;
  }

  return new ProductAIGateway(provider, repo, models, {
    workingMonthlyApiCapUsd: Number(env.WORKING_MONTHLY_API_CAP_USD ?? 300),
    maxSessionRealCostUsd: Number(env.MAX_SESSION_COST_USD ?? 0.05),
  });
}

const app = createApp((env: WorkerEnv) => {
  const repo = new TenantScopedRepo(env.DB);
  const gateway = buildGatewayFromEnv(env, repo);
  return { repo, gateway };
});

export default app;
export { createApp } from './miniapp-api.js';
export * from './telegram-auth.js';
export * from './telegram-bot.js';
