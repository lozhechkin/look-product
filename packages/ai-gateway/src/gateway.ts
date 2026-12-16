import type {
  CritiqueVerdict,
  DetectedGarment,
  GarmentCategory,
  LookRecord,
  StyleOverlayRules,
  TenantScopedRepo,
  WardrobeItem,
} from '@look-product/domain';
import {
  buildCritiqueUserContext,
  composeCritiqueSystemPrompt,
  heuristicParseOverlayInstruction,
  LAYER_1_GARMENT_EXTRACTION,
  mergeOverlayRules,
  OVERLAY_COMPILER_PROMPT,
  PROMPT_VERSION,
  validateCritiqueVerdict,
} from '@look-product/prompts';
import { DEFAULT_BUDGET_POLICY, evaluateCircuitBreaker, type BudgetPolicy, type CircuitDecision } from './circuit-breaker.js';
import { computeRealCashCostUsd } from './pricing.js';
import type { ModelProvider } from './providers/interface.js';

export interface GatewayModels {
  tier1Model: string;
  tier2Model: string;
}

export const DEFAULT_GATEWAY_MODELS: GatewayModels = {
  tier1Model: 'gpt-4o-mini',
  tier2Model: 'gpt-4.1',
};

export class BudgetKillSwitchError extends Error {
  constructor(public readonly circuit: CircuitDecision) {
    super(`Product AI Gateway hard kill-switch active (stage=${circuit.stage}, ratio=${circuit.spendRatioPct}%)`);
  }
}

export interface SelfieAnalysisResult {
  verdict: CritiqueVerdict;
  detectedGarments: DetectedGarment[];
  promptVersion: string;
  sessionRealCostUsd: number;
  unitCostExceeded: boolean;
  circuit: CircuitDecision;
}

const VALID_CATEGORIES = new Set<GarmentCategory>([
  'outerwear',
  'jacket',
  'knit',
  'top',
  'bottom',
  'dress',
  'shoes',
  'accessory',
]);

export class ProductAIGateway {
  constructor(
    private readonly provider: ModelProvider,
    private readonly repo: TenantScopedRepo,
    private readonly models: GatewayModels = DEFAULT_GATEWAY_MODELS,
    private readonly budgetPolicy: BudgetPolicy = DEFAULT_BUDGET_POLICY
  ) {}

  async getCircuitState(nowIso = new Date().toISOString()): Promise<CircuitDecision> {
    const monthPrefix = nowIso.slice(0, 7);
    const mtdSpend = await this.repo.getMtdRealApiSpendUsd(monthPrefix);
    return evaluateCircuitBreaker(mtdSpend, this.budgetPolicy);
  }

  async analyzeMorningSelfie(params: {
    tenantHash: string;
    sessionId: string;
    imageBase64Jpeg: string;
    occasion: string;
    wardrobe: WardrobeItem[];
    recentLooks: LookRecord[];
    overlay: StyleOverlayRules | null;
    nowIso?: string;
  }): Promise<SelfieAnalysisResult> {
    const nowIso = params.nowIso ?? new Date().toISOString();
    const circuit = await this.getCircuitState(nowIso);
    if (!circuit.allowApiCall) {
      throw new BudgetKillSwitchError(circuit);
    }

    let sessionRealCostUsd = 0;

    // Step 1 — Tier 1: Fast Vision garment detection & closet candidate matching
    const wardrobeCompact = params.wardrobe
      .slice(0, 60)
      .map((w) => `${w.itemId}|${w.code}|${w.category}|${w.title}|${w.color}`)
      .join('\n');

    const extractRes = await this.provider.invoke({
      tier: 'tier1',
      model: this.models.tier1Model,
      systemPrompt: LAYER_1_GARMENT_EXTRACTION,
      userText: wardrobeCompact ? `Existing wardrobe:\n${wardrobeCompact}` : 'Existing wardrobe: empty',
      imageBase64Jpeg: params.imageBase64Jpeg,
      maxOutputTokens: 500,
    });
    const extractCost = computeRealCashCostUsd({
      model: extractRes.model,
      promptTokens: extractRes.promptTokens,
      cachedTokens: extractRes.cachedTokens,
      completionTokens: extractRes.completionTokens,
    });
    sessionRealCostUsd += extractCost;

    await this.repo.recordUsage({
      eventId: `use_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      tenantHash: params.tenantHash,
      sessionId: params.sessionId,
      operation: 'garment_extract',
      tier: 'tier1',
      provider: extractRes.provider,
      model: extractRes.model,
      promptTokens: extractRes.promptTokens,
      cachedTokens: extractRes.cachedTokens,
      completionTokens: extractRes.completionTokens,
      realCashCostUsd: extractCost,
      latencyMs: extractRes.latencyMs,
      createdAt: nowIso,
    });

    const detectedGarments = parseGarments(extractRes.text);

    // Step 2 — Tier 2 (or downgraded Tier 1 when Circuit Breaker >= 90%): Critique 2.0 + User Style Overlay
    const useTier1ForCritique = circuit.stage === 'throttle_90';
    const critiqueTier = useTier1ForCritique ? 'tier1' : 'tier2';
    const critiqueModel = useTier1ForCritique ? this.models.tier1Model : this.models.tier2Model;

    const critiqueRes = await this.provider.invoke({
      tier: critiqueTier,
      model: critiqueModel,
      systemPrompt: composeCritiqueSystemPrompt(params.overlay),
      userText: buildCritiqueUserContext({
        occasion: params.occasion,
        wardrobe: params.wardrobe,
        recentLooks: params.recentLooks,
      }),
      imageBase64Jpeg: params.imageBase64Jpeg,
      maxOutputTokens: 700,
    });

    const critiqueCost = computeRealCashCostUsd({
      model: critiqueRes.model,
      promptTokens: critiqueRes.promptTokens,
      cachedTokens: critiqueRes.cachedTokens,
      completionTokens: critiqueRes.completionTokens,
    });
    sessionRealCostUsd = Number((sessionRealCostUsd + critiqueCost).toFixed(6));

    await this.repo.recordUsage({
      eventId: `use_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      tenantHash: params.tenantHash,
      sessionId: params.sessionId,
      operation: 'critique_2_0',
      tier: critiqueTier,
      provider: critiqueRes.provider,
      model: critiqueRes.model,
      promptTokens: critiqueRes.promptTokens,
      cachedTokens: critiqueRes.cachedTokens,
      completionTokens: critiqueRes.completionTokens,
      realCashCostUsd: critiqueCost,
      latencyMs: critiqueRes.latencyMs,
      createdAt: nowIso,
    });

    const verdict = validateCritiqueVerdict(safeJsonParse(critiqueRes.text));
    const unitCostExceeded = sessionRealCostUsd > this.budgetPolicy.maxSessionRealCostUsd;

    return {
      verdict,
      detectedGarments,
      promptVersion: PROMPT_VERSION,
      sessionRealCostUsd,
      unitCostExceeded,
      circuit,
    };
  }

  async compileUserStyleOverlay(params: {
    tenantHash: string;
    sessionId: string;
    currentRules: StyleOverlayRules | null;
    instruction: string;
    nowIso?: string;
  }): Promise<{ rules: StyleOverlayRules; realCostUsd: number }> {
    const nowIso = params.nowIso ?? new Date().toISOString();
    const circuit = await this.getCircuitState(nowIso);
    if (!circuit.allowApiCall) {
      // Graceful zero-cost deterministic fallback when kill-switch is active
      return {
        rules: heuristicParseOverlayInstruction(params.currentRules, params.instruction),
        realCostUsd: 0,
      };
    }

    try {
      const res = await this.provider.invoke({
        tier: 'tier1',
        model: this.models.tier1Model,
        systemPrompt: OVERLAY_COMPILER_PROMPT,
        userText: `Current rules: ${JSON.stringify(params.currentRules ?? {})}\nUser instruction: ${params.instruction}`,
        maxOutputTokens: 300,
      });
      const cost = computeRealCashCostUsd({
        model: res.model,
        promptTokens: res.promptTokens,
        cachedTokens: res.cachedTokens,
        completionTokens: res.completionTokens,
      });
      await this.repo.recordUsage({
        eventId: `use_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
        tenantHash: params.tenantHash,
        sessionId: params.sessionId,
        operation: 'overlay_compile',
        tier: 'tier1',
        provider: res.provider,
        model: res.model,
        promptTokens: res.promptTokens,
        cachedTokens: res.cachedTokens,
        completionTokens: res.completionTokens,
        realCashCostUsd: cost,
        latencyMs: res.latencyMs,
        createdAt: nowIso,
      });
      const parsed = safeJsonParse(res.text) as Partial<StyleOverlayRules>;
      return {
        rules: mergeOverlayRules(params.currentRules, parsed),
        realCostUsd: cost,
      };
    } catch {
      return {
        rules: heuristicParseOverlayInstruction(params.currentRules, params.instruction),
        realCostUsd: 0,
      };
    }
  }
}

function safeJsonParse(text: string): unknown {
  const trimmed = text.trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) {
    throw new Error('Model response did not contain a JSON object');
  }
  return JSON.parse(trimmed.slice(start, end + 1));
}

function parseGarments(text: string): DetectedGarment[] {
  try {
    const parsed = safeJsonParse(text) as { garments?: Array<Record<string, unknown>> };
    if (!Array.isArray(parsed.garments)) return [];
    return parsed.garments.slice(0, 10).map((g) => {
      const cat = VALID_CATEGORIES.has(g.category as GarmentCategory) ? (g.category as GarmentCategory) : 'top';
      return {
        category: cat,
        title: String(g.title ?? 'Вещь').slice(0, 120),
        color: String(g.color ?? '').slice(0, 60),
        fabric: String(g.fabric ?? '').slice(0, 60),
        matchedItemId: g.matchedItemId ? String(g.matchedItemId) : null,
        confidence: typeof g.confidence === 'number' ? Math.max(0, Math.min(1, g.confidence)) : 0.7,
      };
    });
  } catch {
    return [];
  }
}
