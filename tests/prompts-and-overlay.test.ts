import { describe, expect, it } from 'vitest';
import {
  composeCritiqueSystemPrompt,
  formatCritiqueForTelegram,
  heuristicParseOverlayInstruction,
  LAYER_0_IMMUTABLE_KERNEL,
  validateCritiqueVerdict,
} from '@sprezzo/prompts';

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

  it('distinguishes newly added garments from matched existing closet items in Telegram copy', () => {
    const verdict = validateCritiqueVerdict({
      status: 'complete',
      score: 8,
      confidence: 'high',
      comparison: 'Первая опорная точка.',
      whatWorks: 'Чистый баланс верха и низа.',
      mainConstraint: { kind: 'taste', text: 'Можно варьировать обувь.' },
      actionableProbe: 'Попробовать замшевые лоферы.',
      anchorLookIds: [],
    });

    const firstPhotoText = formatCritiqueForTelegram(verdict, {
      newlyAdded: ['TOPS-001: Голубая рубашка'],
      matchedExisting: [],
    });
    expect(firstPhotoText).toContain('Добавлено в гардероб с фото');
    expect(firstPhotoText).not.toContain('Найдено в гардеробе');
    expect(firstPhotoText).not.toContain('Узнано из твоего шкафа');

    const repeatPhotoText = formatCritiqueForTelegram(verdict, {
      newlyAdded: ['JCKT-001: Тёмно-синий пиджак'],
      matchedExisting: ['TOPS-001: Голубая рубашка'],
    });
    expect(repeatPhotoText).toContain('Узнано из твоего шкафа:');
    expect(repeatPhotoText).toContain('Добавлено в гардероб с фото');
  });
});
