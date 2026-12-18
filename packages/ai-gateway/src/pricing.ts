/**
 * Public commercial cash pricing (USD per 1M tokens) used to compute real_cash_cost_usd
 * regardless of bonus API credits, per Constitution v1.0 Unit-Cost Discipline.
 */
export interface ModelRatesPerMillion {
  inputUsd: number;
  cachedInputUsd: number;
  outputUsd: number;
}

export const MODEL_CASH_RATES: Record<string, ModelRatesPerMillion> = {
  'gpt-4o-mini': { inputUsd: 0.15, cachedInputUsd: 0.075, outputUsd: 0.6 },
  'gpt-5-mini': { inputUsd: 0.25, cachedInputUsd: 0.025, outputUsd: 2.0 },
  'gpt-4.1-mini': { inputUsd: 0.4, cachedInputUsd: 0.1, outputUsd: 1.6 },
  'gpt-4o': { inputUsd: 2.5, cachedInputUsd: 1.25, outputUsd: 10.0 },
  'gpt-4.1': { inputUsd: 2.0, cachedInputUsd: 0.5, outputUsd: 8.0 },
  'gpt-5': { inputUsd: 1.25, cachedInputUsd: 0.125, outputUsd: 10.0 },
  'gemini-2.5-flash-lite': { inputUsd: 0.1, cachedInputUsd: 0.025, outputUsd: 0.4 },
  'gemini-2.5-flash': { inputUsd: 0.3, cachedInputUsd: 0.075, outputUsd: 2.5 },
  'gemini-2.5-pro': { inputUsd: 1.25, cachedInputUsd: 0.31, outputUsd: 10.0 },
  'mock-tier1': { inputUsd: 0.15, cachedInputUsd: 0.075, outputUsd: 0.6 },
  'mock-tier2': { inputUsd: 2.0, cachedInputUsd: 0.5, outputUsd: 8.0 },
};

export function computeRealCashCostUsd(params: {
  model: string;
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
}): number {
  const rates = MODEL_CASH_RATES[params.model] ?? MODEL_CASH_RATES['gpt-4o']!;
  const uncachedPrompt = Math.max(0, params.promptTokens - params.cachedTokens);
  const cost =
    (uncachedPrompt / 1_000_000) * rates.inputUsd +
    (params.cachedTokens / 1_000_000) * rates.cachedInputUsd +
    (params.completionTokens / 1_000_000) * rates.outputUsd;
  return Number(cost.toFixed(6));
}
