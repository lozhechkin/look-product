import type { GuardrailSnapshot } from '@sprezzo/domain';
import type { DiscoveryEvalReport } from './eval-harness.js';
import type { DiscoveryHypothesis } from './opportunity-tree.js';

export interface SyncBriefInput {
  syncNumber: number;
  dateIso: string;
  guardrails: GuardrailSnapshot;
  cohorts?: {
    startedUsers: number;
    usersWithFirstFeedback: number;
    probeUsefulRatePct: number;
    hallucinationRatePct: number;
    overlayAdoptionPct: number;
  };
  opportunityTree: DiscoveryHypothesis[];
  evalReport: DiscoveryEvalReport;
  levelBDecisions?: string[];
  ownerUnblocks?: string[];
}

/**
 * Generates an anonymized, Meta-Instruction §0 compliant 15-minute Voice Sync Brief
 * for the Autonomous PO <-> Head of Product cadence (zero PII, zero raw photos).
 */
export function generateAutonomousSyncBrief(input: SyncBriefInput): string {
  const shipped = input.opportunityTree.filter((h) => h.status === 'shipped');
  const active = input.opportunityTree.filter((h) => h.status === 'active');
  const g = input.guardrails;
  const c = input.cohorts;

  const onboardingPass = g.onboardingConversionPct > 50;
  const retentionD7Pass = g.retentionD7Pct >= 20;
  const unitCostPass = g.avgRealCostPerSessionUsd <= 0.05;

  const lines: string[] = [
    `# SPREZZO — SYNC BRIEF #${input.syncNumber} (${input.dateIso.slice(0, 10)})`,
    '',
    '## 1. Пульс и Unit-Cost (2–3 мин)',
    `- **Onboarding conversion:** ${g.onboardingConversionPct}% (порог > 50% · ${onboardingPass ? 'PASS' : 'WATCH'})`,
    `- **Retention D7:** ${g.retentionD7Pct}% (порог >= 20% · ${retentionD7Pass ? 'PASS' : 'WATCH'})`,
    `- **Real Unit-Cost:** $${g.avgRealCostPerSessionUsd.toFixed(4)}/session (кап <= $0.05 · ${unitCostPass ? 'PASS' : 'BREACH'})`,
    `- **MTD API Spend:** $${g.mtdRealApiCostUsd.toFixed(4)} (alerts: ${g.alerts.length})`,
    `- **Auto-Rollback D3 (>10% drop):** ${g.autoRollbackRecommended ? 'TRIGGERED — ОТКАТ ОБЯЗАТЕЛЕН' : 'OK (откат не требуется)'}`,
  ];

  if (c) {
    lines.push(
      `- **Качество (анонимно):** started=${c.startedUsers}, firstFeedback=${c.usersWithFirstFeedback}, ProbeUseful=${c.probeUsefulRatePct}% (>=35%), Hallucination=${c.hallucinationRatePct}% (<5%), OverlayAdoption=${c.overlayAdoptionPct}%`
    );
  }

  lines.push(
    '',
    '## 2. Доставлено и Discovery Evals (3–4 мин)',
    `- **Autonomous Discovery Evals:** ${input.evalReport.passed}/${input.evalReport.total} PASS (failed: ${input.evalReport.failed})`,
    `- **Доставлено гипотез (${shipped.length}):** ${shipped.map((h) => `${h.id} (${h.title})`).join('; ') || 'нет'}`,
    `- **В работе (${active.length}):** ${active.map((h) => `${h.id} (${h.title})`).join('; ') || 'нет'}`,
    '',
    '## 3. Развилки уровня B (6 мин · только фундаментальные)',
    ...(input.levelBDecisions && input.levelBDecisions.length > 0
      ? input.levelBDecisions.map((d, i) => `${i + 1}. ${d}`)
      : ['- Нет фундаментальных развилок уровня B — автономный PO продолжает внутри Конституции v1.1.']),
    '',
    '## 4. Ручной unblock уровня C (если есть)',
    ...(input.ownerUnblocks && input.ownerUnblocks.length > 0
      ? input.ownerUnblocks.map((u) => `- ${u}`)
      : ['- Не требуется.']),
    '',
    '## 5. Маршрут сохранения протокола (Мета-правило §0)',
    `- GitHub: \`docs/sprezzo/syncs/${input.dateIso.slice(0, 10)}-sync-${String(input.syncNumber).padStart(2, '0')}-protocol.md\``,
    '- Команда выдачи в голосе: `protocol` (единый копируемый Markdown-блок).',
  );

  return lines.join('\n');
}
