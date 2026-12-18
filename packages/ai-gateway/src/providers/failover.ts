import type { ModelInvocationRequest, ModelInvocationResult, ModelProvider } from './interface.js';

export interface FailoverModels {
  tier1Model: string;
  tier2Model: string;
}

/**
 * Automatic multi-provider failover wrapper (e.g. OpenAI -> Gemini or Gemini -> OpenAI).
 * Remaps tier model identifiers cleanly on failover so llm_usage_ledger always records
 * the exact provider and commercial model rate that actually served the request.
 */
export class FailoverModelProvider implements ModelProvider {
  readonly name: string;

  constructor(
    private readonly primary: ModelProvider,
    private readonly fallback: ModelProvider,
    private readonly fallbackModels: FailoverModels
  ) {
    this.name = `${primary.name}->${fallback.name}`;
  }

  async invoke(req: ModelInvocationRequest): Promise<ModelInvocationResult> {
    try {
      return await this.primary.invoke(req);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err);
      const safeMsg = rawMsg
        .replace(/sk-[A-Za-z0-9_-]+/g, '[REDACTED]')
        .replace(/AIza[A-Za-z0-9_-]+/g, '[REDACTED]')
        .slice(0, 200);
      console.warn('AI_PROVIDER_FAILOVER', `${this.primary.name}->${this.fallback.name}`, req.tier, safeMsg);

      const fallbackModel = req.tier === 'tier1' ? this.fallbackModels.tier1Model : this.fallbackModels.tier2Model;
      return await this.fallback.invoke({
        ...req,
        model: fallbackModel,
      });
    }
  }
}
