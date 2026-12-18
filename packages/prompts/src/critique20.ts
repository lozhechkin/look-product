import type { CritiqueVerdict, LookRecord, StyleOverlayRules, WardrobeItem } from '@sprezzo/domain';
import { LAYER_0_IMMUTABLE_KERNEL } from './kernel.js';

export const LAYER_1_CRITIQUE_2_0 = [
  'BASE PROTOCOL: CRITIQUE 2.0 (STRICT LANGUAGE RULE: Follow the "REQUIRED OUTPUT LANGUAGE" directive at the top of the user message for ALL JSON text values — comparison, whatWorks, mainConstraint.text, actionableProbe; default is Russian):',
  'Provide a concise, objective, high-signal 4-part outfit critique:',
  '1. status + score (integer 1..10 ONLY when status="complete"; MUST be null for status="insufficient-evidence" or "mixed-variants") + confidence (high|medium|low) + comparison: ONLY compare against past looks explicitly listed in "Recent past looks". If "Recent past looks" is empty or says "(no past looks yet)", NEVER invent or mention any previous looks or past scores — state explicitly that this is the first cold-start baseline.',
  '2. whatWorks: the main strength (proportions, color harmony, texture balance, or silhouette character) in 1-2 sharp sentences.',
  '3. mainConstraint: { kind: "fact"|"hypothesis"|"taste"|"missing-data", text: "..." } — explain concretely WHY one element weakens the outfit, or state clearly if no meaningful constraint is found.',
  '4. actionableProbe: ONE concrete, low-friction try/swap using items from the user\'s existing wardrobe (reference item codes if available), preserving weather/comfort — or "Подтверждённого улучшения не требуется" (in Russian) / "No verified improvement needed" (in English).',
  '',
  'REQUIRED JSON SCHEMA:',
  '{"status":"complete|insufficient-evidence|mixed-variants","score":8,"confidence":"high|medium|low","comparison":"...","whatWorks":"...","mainConstraint":{"kind":"fact|hypothesis|taste|missing-data","text":"..."},"actionableProbe":"...","anchorLookIds":["look_..."]}',
].join('\n');

export const LAYER_1_GARMENT_EXTRACTION = [
  'TASK: Detect worn garments visible on the person in this outfit photo (ignore background clutter or hanging items).',
  'Match each visible item against the user\'s existing wardrobe list when confident (set matchedItemId), otherwise set matchedItemId=null.',
  'Categories allowed: outerwear | jacket | knit | top | bottom | dress | shoes | accessory.',
  'Return strictly valid JSON:',
  '{"garments":[{"category":"jacket","title":"...","color":"...","fabric":"...","matchedItemId":null,"confidence":0.85,"bbox":[0.1,0.15,0.9,0.6]}]}',
].join('\n');

export function composeCritiqueSystemPrompt(overlay: StyleOverlayRules | null): string {
  const parts = [LAYER_0_IMMUTABLE_KERNEL, '', LAYER_1_CRITIQUE_2_0];
  if (overlay && (overlay.targetAesthetic || overlay.tone !== 'direct' || overlay.customRules.length > 0 || overlay.hardPreferences.length > 0)) {
    parts.push(
      '',
      'LAYER 2 — USER CONTEXTUAL STYLE OVERLAY (OVERRIDES TONE & AESTHETIC PREFERENCES ONLY; NEVER OVERRIDES LAYER 0):',
      JSON.stringify(overlay)
    );
  }
  return parts.join('\n');
}

export function detectCritiqueLanguage(occasion: string): 'ru' | 'en' {
  const trimmed = occasion.trim();
  if (!trimmed) return 'ru';
  if (/[А-Яа-яЁё]/.test(trimmed)) return 'ru';
  if (/[A-Za-z]/.test(trimmed)) return 'en';
  return 'ru';
}

export function buildCritiqueUserContext(params: {
  occasion: string;
  wardrobe: WardrobeItem[];
  recentLooks: LookRecord[];
}): string {
  const lang = detectCritiqueLanguage(params.occasion);
  const langDirective =
    lang === 'en'
      ? 'REQUIRED OUTPUT LANGUAGE: ENGLISH ONLY (write all JSON string fields strictly in English, ZERO Cyrillic).'
      : 'REQUIRED OUTPUT LANGUAGE: RUSSIAN ONLY (пиши все текстовые поля JSON строго на русском языке).';

  const wardrobeLines =
    params.wardrobe.length > 0
      ? params.wardrobe
          .slice(0, 60)
          .map((w) => `- ${w.code} (${w.itemId}): ${w.title} | ${w.color} | ${w.fabric} [worn ${w.wearCount}x]`)
          .join('\n')
      : '(empty closet — first selfie onboarding)';

  const anchorLines =
    params.recentLooks.length > 0
      ? params.recentLooks
          .slice(0, 5)
          .map((l) => `- ${l.lookId} (${l.createdAt.slice(0, 10)}): score=${l.score ?? l.status}; ${l.review.whatWorks}`)
          .join('\n')
      : '(no past looks yet)';

  return [
    langDirective,
    `CURRENTLY WORN OUTFIT IN PHOTO (evaluate ONLY what is visibly worn here) — Occasion / user note: ${params.occasion || 'не указан'}`,
    '',
    'AVAILABLE CLOSET ITEMS FOR SWAPS ONLY (DO NOT assume these are worn in the photo; use only for actionableProbe swaps):',
    wardrobeLines,
    '',
    'Recent past looks (for comparative anchoring):',
    anchorLines,
  ].join('\n');
}

export function validateCritiqueVerdict(raw: unknown): CritiqueVerdict {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid critique JSON: expected object');
  }
  const obj = raw as Record<string, unknown>;
  const status = obj.status;
  if (status !== 'complete' && status !== 'insufficient-evidence' && status !== 'mixed-variants') {
    throw new Error(`Invalid status: ${String(status)}`);
  }

  let score: number | null = null;
  if (status === 'complete') {
    if (typeof obj.score !== 'number' || !Number.isInteger(obj.score) || obj.score < 1 || obj.score > 10) {
      throw new Error(`Invalid score for complete verdict: ${String(obj.score)}`);
    }
    score = obj.score;
  }

  const confidence = obj.confidence === 'high' || obj.confidence === 'medium' || obj.confidence === 'low' ? obj.confidence : 'medium';
  const mc = (obj.mainConstraint ?? {}) as Record<string, unknown>;
  const kind =
    mc.kind === 'fact' || mc.kind === 'hypothesis' || mc.kind === 'taste' || mc.kind === 'missing-data'
      ? mc.kind
      : 'hypothesis';

  return {
    status,
    score,
    confidence,
    comparison: String(obj.comparison ?? '').trim() || 'Первая опорная точка в истории.',
    whatWorks: String(obj.whatWorks ?? '').trim() || 'Базовая согласованность комплекта.',
    mainConstraint: {
      kind,
      text: String(mc.text ?? '').trim() || 'Существенных ограничений по кадру не выявлено.',
    },
    actionableProbe: String(obj.actionableProbe ?? '').trim() || 'Подтверждённого улучшения не требуется.',
    anchorLookIds: Array.isArray(obj.anchorLookIds) ? obj.anchorLookIds.map(String) : [],
  };
}

export interface CritiqueItemsDisplay {
  newlyAdded?: string[];
  matchedExisting?: string[];
}

export function formatCritiqueForTelegram(
  verdict: CritiqueVerdict,
  itemsSummary: string[] | CritiqueItemsDisplay
): string {
  const headline =
    verdict.status === 'complete'
      ? `Оценка: ${verdict.score}/10 (${verdict.confidence}) — ${verdict.comparison}`
      : `Статус: ${verdict.status} (${verdict.confidence}) — ${verdict.comparison}`;

  const lines = [
    headline,
    `Что работает: ${verdict.whatWorks}`,
    `Ограничение [${verdict.mainConstraint.kind}]: ${verdict.mainConstraint.text}`,
    `Проба: ${verdict.actionableProbe}`,
  ];

  const newlyAdded = Array.isArray(itemsSummary) ? itemsSummary : (itemsSummary.newlyAdded ?? []);
  const matchedExisting = Array.isArray(itemsSummary) ? [] : (itemsSummary.matchedExisting ?? []);

  if (matchedExisting.length > 0) {
    lines.push('', 'Узнано из твоего шкафа:', ...matchedExisting.map((s) => `• ${s}`));
  }

  if (newlyAdded.length > 0) {
    lines.push(
      '',
      'Добавлено в гардероб с фото (подтверди в 1 тап кнопками ниже):',
      ...newlyAdded.map((s) => `• ${s}`)
    );
  }

  return lines.join('\n');
}
