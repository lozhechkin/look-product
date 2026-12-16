import { describe, expect, it } from 'vitest';
import {
  composeCritiqueSystemPrompt,
  heuristicParseOverlayInstruction,
  LAYER_0_IMMUTABLE_KERNEL,
  validateCritiqueVerdict,
} from '@look-product/prompts';

describe('3-Layer Prompt Architecture (Critique 2.0 + user_style_overlay)', () => {
  it('always preserves Layer 0 immutable safety & anti-biometrics kernel even with custom user overlays', () => {
    const overlay = heuristicParseOverlayInstruction(null, 'Смягчи тон, хочу эстетику 90-х');
    expect(overlay.tone).toBe('gentle');
    expect(overlay.strictness).toBe('low');
    expect(overlay.targetAesthetic).toContain('90-х');

    const prompt = composeCritiqueSystemPrompt(overlay);
    expect(prompt).toContain(LAYER_0_IMMUTABLE_KERNEL);
    expect(prompt).toContain('LAYER 2 — USER CONTEXTUAL STYLE OVERLAY');
    expect(prompt).toContain('NEVER OVERRIDES LAYER 0');
  });

  it('enforces honest null scores on insufficient-evidence and validates complete scores 1..10', () => {
    const honestAbstain = validateCritiqueVerdict({
      status: 'insufficient-evidence',
      score: 7, // must be nulled out when status != complete
      confidence: 'low',
      comparison: 'Закрытое пальто скрывает внутренний слой',
      whatWorks: 'Аккуратный наружный силуэт',
      mainConstraint: { kind: 'missing-data', text: 'Не видно внутренних слоёв и обуви' },
      actionableProbe: 'Прислать кадр без верхней одежды',
      anchorLookIds: [],
    });
    expect(honestAbstain.score).toBeNull();
    expect(honestAbstain.status).toBe('insufficient-evidence');

    expect(() =>
      validateCritiqueVerdict({
        status: 'complete',
        score: 8.5, // fractional half-points forbidden by Critique 2.0
      })
    ).toThrow();
  });
});
