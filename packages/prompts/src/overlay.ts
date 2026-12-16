import type { StyleOverlayRules } from '@look-product/domain';
import { DEFAULT_OVERLAY_RULES } from '@look-product/domain';

export const OVERLAY_COMPILER_PROMPT = [
  'Convert the user\'s free-form styling instruction into a JSON StyleOverlayRules object.',
  'Never disable honesty, safety, or anti-biometric rules.',
  'Schema: {"tone":"gentle|direct|strict|custom","strictness":"low|medium|high","targetAesthetic":"string","hardPreferences":["..."],"customRules":["..."]}',
  'Return strictly valid JSON only.',
].join('\n');

/**
 * Deterministic fast-path fallback / local sanitizer for free-form Telegram style updates
 * (e.g. "смягчи тон", "будь жёстче", "хочу эстетику 90-х", "ориентир sprezzatura").
 */
export function mergeOverlayRules(base: StyleOverlayRules | null, patch: Partial<StyleOverlayRules>): StyleOverlayRules {
  const prev = base ?? DEFAULT_OVERLAY_RULES;
  const tone =
    patch.tone === 'gentle' || patch.tone === 'direct' || patch.tone === 'strict' || patch.tone === 'custom'
      ? patch.tone
      : prev.tone;
  const strictness =
    patch.strictness === 'low' || patch.strictness === 'medium' || patch.strictness === 'high'
      ? patch.strictness
      : prev.strictness;

  const targetAesthetic =
    typeof patch.targetAesthetic === 'string' && patch.targetAesthetic.trim()
      ? patch.targetAesthetic.trim()
      : prev.targetAesthetic;

  const hardPreferences = Array.from(
    new Set([...prev.hardPreferences, ...(Array.isArray(patch.hardPreferences) ? patch.hardPreferences.map(String) : [])])
  ).slice(0, 12);

  const customRules = Array.from(
    new Set([...prev.customRules, ...(Array.isArray(patch.customRules) ? patch.customRules.map(String) : [])])
  ).slice(0, 12);

  return { tone, strictness, targetAesthetic, hardPreferences, customRules };
}

export function heuristicParseOverlayInstruction(
  base: StyleOverlayRules | null,
  instruction: string
): StyleOverlayRules {
  const text = instruction.trim();
  const lower = text.toLowerCase();
  const patch: Partial<StyleOverlayRules> = { customRules: [text] };

  if (lower.includes('смягч') || lower.includes('мягч') || lower.includes('бережно') || lower.includes('gentle')) {
    patch.tone = 'gentle';
    patch.strictness = 'low';
  } else if (lower.includes('жёстч') || lower.includes('жестч') || lower.includes('критич') || lower.includes('strict')) {
    patch.tone = 'strict';
    patch.strictness = 'high';
  } else if (lower.includes('сброс') || lower.includes('дефолт') || lower.includes('reset')) {
    return { ...DEFAULT_OVERLAY_RULES };
  }

  if (lower.includes('90') || lower.includes('sprezzatura') || lower.includes('олд мани') || lower.includes('streetwear') || lower.includes('минимал')) {
    patch.targetAesthetic = text;
    patch.tone = patch.tone ?? 'custom';
  }

  return mergeOverlayRules(base, patch);
}
