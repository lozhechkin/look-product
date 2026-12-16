export type CircuitStage = 'normal' | 'report_50' | 'downgrade_75' | 'throttle_90' | 'kill_100';

export interface BudgetPolicy {
  workingMonthlyApiCapUsd: number;
  maxSessionRealCostUsd: number;
}

export const DEFAULT_BUDGET_POLICY: BudgetPolicy = {
  workingMonthlyApiCapUsd: 300,
  maxSessionRealCostUsd: 0.05,
};

export interface CircuitDecision {
  stage: CircuitStage;
  spendRatioPct: number;
  allowApiCall: boolean;
  forceTier1: boolean;
  freezeInvites: boolean;
  dailyLookCapOverride: number | null;
}

/**
 * 4-stage Budget Circuit Breaker per Constitution v1.0 §2.3:
 *  - <50%  ($0..$149.99):   normal
 *  - 50%   ($150..$224.99): report_50 (telemetry flag)
 *  - 75%   ($225..$269.99): downgrade_75 (force secondary flows to Tier 1)
 *  - 90%   ($270..$299.99): throttle_90 (freeze invites, force Tier 1, max 2 looks/day)
 *  - 100%  (>=$300):        kill_100 (hard block paid API calls; read-only Mini App stays live)
 */
export function evaluateCircuitBreaker(
  mtdRealApiSpendUsd: number,
  policy: BudgetPolicy = DEFAULT_BUDGET_POLICY
): CircuitDecision {
  const cap = Math.max(1, policy.workingMonthlyApiCapUsd);
  const pct = (mtdRealApiSpendUsd / cap) * 100;

  if (pct >= 100) {
    return {
      stage: 'kill_100',
      spendRatioPct: Number(pct.toFixed(2)),
      allowApiCall: false,
      forceTier1: true,
      freezeInvites: true,
      dailyLookCapOverride: 0,
    };
  }
  if (pct >= 90) {
    return {
      stage: 'throttle_90',
      spendRatioPct: Number(pct.toFixed(2)),
      allowApiCall: true,
      forceTier1: true,
      freezeInvites: true,
      dailyLookCapOverride: 2,
    };
  }
  if (pct >= 75) {
    return {
      stage: 'downgrade_75',
      spendRatioPct: Number(pct.toFixed(2)),
      allowApiCall: true,
      forceTier1: true,
      freezeInvites: false,
      dailyLookCapOverride: null,
    };
  }
  if (pct >= 50) {
    return {
      stage: 'report_50',
      spendRatioPct: Number(pct.toFixed(2)),
      allowApiCall: true,
      forceTier1: false,
      freezeInvites: false,
      dailyLookCapOverride: null,
    };
  }
  return {
    stage: 'normal',
    spendRatioPct: Number(pct.toFixed(2)),
    allowApiCall: true,
    forceTier1: false,
    freezeInvites: false,
    dailyLookCapOverride: null,
  };
}
