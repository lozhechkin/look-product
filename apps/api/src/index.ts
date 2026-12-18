import { MockModelProvider, OpenAIModelProvider, ProductAIGateway } from '@sprezzo/ai-gateway';
import { TenantScopedRepo } from '@sprezzo/domain';
import type { WorkerEnv } from './env.js';
import { createApp } from './miniapp-api.js';

const app = createApp((env: WorkerEnv) => {
  const repo = new TenantScopedRepo(env.DB);
  const openAiKey = env.OPENAI_API_KEY?.trim() ?? '';
  const provider =
    env.USE_MOCK_AI === 'true' || !openAiKey
      ? new MockModelProvider()
      : new OpenAIModelProvider({ apiKey: openAiKey });

  const gateway = new ProductAIGateway(
    provider,
    repo,
    {
      tier1Model: env.TIER1_MODEL ?? 'gpt-4o-mini',
      tier2Model: env.TIER2_MODEL ?? 'gpt-4.1',
    },
    {
      workingMonthlyApiCapUsd: Number(env.WORKING_MONTHLY_API_CAP_USD ?? 300),
      maxSessionRealCostUsd: Number(env.MAX_SESSION_COST_USD ?? 0.05),
    }
  );
  return { repo, gateway };
});

export default app;
export { createApp } from './miniapp-api.js';
export * from './telegram-auth.js';
export * from './telegram-bot.js';
