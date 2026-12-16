import type { GuardrailSnapshot } from './types.js';

export const CONSTITUTION_GUARDRAILS = {
  minOnboardingConversionPct: 50,
  minRetentionD7Pct: 20,
  maxSessionRealCostUsd: 0.05,
  maxRetentionD3RelativeDropPct: 10,
  broadTestMinSampleSize: 300,
} as const;

export interface GuardrailInput {
  startedUsers: number;
  usersWithFirstFeedback: number;
  d7EligibleUsers: number;
  d7RetainedUsers: number;
  d3CurrentRetentionPct: number;
  d3BaselineRetentionPct: number;
  d3SampleSize: number;
  avgRealCostPerSessionUsd: number;
  mtdRealApiCostUsd: number;
  workingMonthlyApiCapUsd?: number;
}

/**
 * Evaluates ratified Constitution v1.0 Guardrails and determines whether
 * Autonomous PO must trigger an automatic rollback or Unit-Cost optimization.
 */
export function evaluateGuardrails(input: GuardrailInput): GuardrailSnapshot {
  const onboardingConversionPct =
    input.startedUsers > 0 ? round2((input.usersWithFirstFeedback / input.startedUsers) * 100) : 0;
  const retentionD7Pct =
    input.d7EligibleUsers > 0 ? round2((input.d7RetainedUsers / input.d7EligibleUsers) * 100) : 0;

  const retentionD3RelativeDropPct =
    input.d3BaselineRetentionPct > 0
      ? round2(((input.d3BaselineRetentionPct - input.d3CurrentRetentionPct) / input.d3BaselineRetentionPct) * 100)
      : 0;

  const alerts: string[] = [];
  if (input.startedUsers > 0 && onboardingConversionPct <= CONSTITUTION_GUARDRAILS.minOnboardingConversionPct) {
    alerts.push(
      `ONBOARDING_BELOW_GUARDRAIL: ${onboardingConversionPct}% <= ${CONSTITUTION_GUARDRAILS.minOnboardingConversionPct}%`
    );
  }
  if (input.d7EligibleUsers > 0 && retentionD7Pct < CONSTITUTION_GUARDRAILS.minRetentionD7Pct) {
    alerts.push(`RETENTION_D7_BELOW_GUARDRAIL: ${retentionD7Pct}% < ${CONSTITUTION_GUARDRAILS.minRetentionD7Pct}%`);
  }
  if (input.avgRealCostPerSessionUsd > CONSTITUTION_GUARDRAILS.maxSessionRealCostUsd) {
    alerts.push(
      `UNIT_COST_BREACH: $${input.avgRealCostPerSessionUsd.toFixed(4)}/session > $${CONSTITUTION_GUARDRAILS.maxSessionRealCostUsd.toFixed(2)}`
    );
  }

  const workingCap = input.workingMonthlyApiCapUsd ?? 300;
  if (input.mtdRealApiCostUsd >= workingCap * 0.9) {
    alerts.push(`API_BUDGET_HIGH: $${input.mtdRealApiCostUsd.toFixed(2)} / $${workingCap}`);
  }

  let autoRollbackRecommended = false;
  if (retentionD3RelativeDropPct > CONSTITUTION_GUARDRAILS.maxRetentionD3RelativeDropPct) {
    if (input.d3SampleSize >= CONSTITUTION_GUARDRAILS.broadTestMinSampleSize) {
      autoRollbackRecommended = true;
      alerts.push(
        `AUTO_ROLLBACK_TRIGGERED: Retention D3 dropped ${retentionD3RelativeDropPct}% (>10%, n=${input.d3SampleSize})`
      );
    } else {
      alerts.push(
        `FF_QUALITATIVE_D3_DROP: Retention D3 dropped ${retentionD3RelativeDropPct}% on small cohort (n=${input.d3SampleSize} < 300) — inspect qualitative churn signals`
      );
    }
  }

  return {
    onboardingConversionPct,
    retentionD7Pct,
    retentionD3CurrentPct: round2(input.d3CurrentRetentionPct),
    retentionD3BaselinePct: round2(input.d3BaselineRetentionPct),
    retentionD3RelativeDropPct,
    sampleSize: input.d3SampleSize,
    avgRealCostPerSessionUsd: Number(input.avgRealCostPerSessionUsd.toFixed(4)),
    mtdRealApiCostUsd: Number(input.mtdRealApiCostUsd.toFixed(4)),
    alerts,
    autoRollbackRecommended,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
