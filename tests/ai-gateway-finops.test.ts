import { describe, expect, it } from 'vitest';
import {
  BudgetKillSwitchError,
  computeRealCashCostUsd,
  evaluateCircuitBreaker,
  MockModelProvider,
  ProductAIGateway,
} from '@look-product/ai-gateway';
import { evaluateGuardrails, TenantScopedRepo } from '@look-product/domain';
import { createSqliteD1 } from './helpers/sqlite-d1.js';

describe('Product AI Gateway FinOps, Circuit Breaker & Guardrails', () => {
  it('computes real commercial cash cost regardless of bonus credit', () => {
    const cost = computeRealCashCostUsd({
      model: 'gpt-4.1',
      promptTokens: 3000,
      cachedTokens: 2000,
      completionTokens: 400,
    });
    // 1000 uncached * $2/1M = $0.002 + 2000 cached * $0.5/1M = $0.001 + 400 out * $8/1M = $0.0032 => $0.0062
    expect(cost).toBeCloseTo(0.0062, 6);
  });

  it('enforces 4-stage Circuit Breaker ($150/$225/$270/$300) and blocks calls at 100%', async () => {
    expect(evaluateCircuitBreaker(100).stage).toBe('normal');
    expect(evaluateCircuitBreaker(150).stage).toBe('report_50');
    expect(evaluateCircuitBreaker(225).stage).toBe('downgrade_75');
    expect(evaluateCircuitBreaker(225).forceTier1).toBe(true);
    expect(evaluateCircuitBreaker(270).stage).toBe('throttle_90');
    expect(evaluateCircuitBreaker(270).freezeInvites).toBe(true);
    expect(evaluateCircuitBreaker(300).stage).toBe('kill_100');
    expect(evaluateCircuitBreaker(300).allowApiCall).toBe(false);

    const db = createSqliteD1();
    const repo = new TenantScopedRepo(db);
    const gateway = new ProductAIGateway(new MockModelProvider(), repo);

    // Seed $300 real spend in current month to trigger hard kill-switch
    const nowIso = '2026-12-16T08:00:00.000Z';
    await repo.recordUsage({
      eventId: 'use_cap_hit',
      tenantHash: 'h1',
      sessionId: 's1',
      operation: 'critique_2_0',
      tier: 'tier2',
      provider: 'openai',
      model: 'gpt-4.1',
      promptTokens: 1000,
      cachedTokens: 0,
      completionTokens: 100,
      realCashCostUsd: 300.0,
      latencyMs: 100,
      createdAt: nowIso,
    });

    await expect(
      gateway.analyzeMorningSelfie({
        tenantHash: 'h1',
        sessionId: 's2',
        imageBase64Jpeg: 'AAAA',
        occasion: 'офис',
        wardrobe: [],
        recentLooks: [],
        overlay: null,
        nowIso,
      })
    ).rejects.toBeInstanceOf(BudgetKillSwitchError);
  });

  it('keeps normal selfie session real cash cost strictly under $0.05 cap and evaluates Guardrails v1.0', async () => {
    const db = createSqliteD1();
    const repo = new TenantScopedRepo(db);
    const gateway = new ProductAIGateway(new MockModelProvider(), repo);

    const result = await gateway.analyzeMorningSelfie({
      tenantHash: 'h_user',
      sessionId: 'ses_01',
      imageBase64Jpeg: 'AAAA',
      occasion: 'встреча',
      wardrobe: [],
      recentLooks: [],
      overlay: null,
      nowIso: '2026-12-16T08:00:00.000Z',
    });

    expect(result.sessionRealCostUsd).toBeGreaterThan(0);
    expect(result.sessionRealCostUsd).toBeLessThanOrEqual(0.05);
    expect(result.unitCostExceeded).toBe(false);

    // Guardrails automatic rollback trigger (>10% relative D3 drop on >=300 sample)
    const rollbackSnap = evaluateGuardrails({
      startedUsers: 400,
      usersWithFirstFeedback: 260,
      d7EligibleUsers: 350,
      d7RetainedUsers: 80,
      d3CurrentRetentionPct: 30,
      d3BaselineRetentionPct: 36, // 16.67% relative drop > 10%
      d3SampleSize: 350,
      avgRealCostPerSessionUsd: 0.032,
      mtdRealApiCostUsd: 80,
    });
    expect(rollbackSnap.autoRollbackRecommended).toBe(true);
    expect(rollbackSnap.onboardingConversionPct).toBe(65);
    expect(rollbackSnap.retentionD7Pct).toBeCloseTo(22.86, 1);

    // On small F&F cohort (<300), flags qualitative check without blind automated rollback
    const ffSnap = evaluateGuardrails({
      startedUsers: 30,
      usersWithFirstFeedback: 20,
      d7EligibleUsers: 25,
      d7RetainedUsers: 6,
      d3CurrentRetentionPct: 30,
      d3BaselineRetentionPct: 40,
      d3SampleSize: 25,
      avgRealCostPerSessionUsd: 0.06, // breaches $0.05
      mtdRealApiCostUsd: 40,
    });
    expect(ffSnap.autoRollbackRecommended).toBe(false);
    expect(ffSnap.alerts.some((a) => a.startsWith('UNIT_COST_BREACH'))).toBe(true);
    expect(ffSnap.alerts.some((a) => a.startsWith('FF_QUALITATIVE_D3_DROP'))).toBe(true);
  });
});
