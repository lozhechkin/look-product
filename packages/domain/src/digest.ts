import type { LookRecord, WardrobeItem } from './types.js';
import { suggestDailyOutfits } from './capsule.js';

export interface WeeklyDigestCombo {
  title: string;
  score: number | null;
  source: 'history' | 'closet';
  detail: string;
}

export interface WeeklyWardrobeDigest {
  generatedAt: string;
  totalActiveItems: number;
  confirmedItems: number;
  looksLast7Days: number;
  avgScoreLast7Days: number | null;
  topCombos: WeeklyDigestCombo[];
  workhorses: WardrobeItem[];
  underwornGems: WardrobeItem[];
  summaryText: string;
}

/**
 * Deterministic Tier 0 ($0) Weekly Wardrobe Digest (Discovery H-07 — D7 Retention driver).
 * Surfaces top real combos, most-worn workhorses, and underworn items strictly from user's own closet.
 */
export function buildWeeklyWardrobeDigest(
  wardrobe: WardrobeItem[],
  looks: LookRecord[],
  nowIso: string = new Date().toISOString()
): WeeklyWardrobeDigest {
  const active = wardrobe.filter((w) => !w.mergedIntoItemId);
  const confirmed = active.filter((w) => w.confirmedByUser);
  const nowMs = Date.parse(nowIso);
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

  const recent7d = looks.filter((l) => {
    const t = Date.parse(l.createdAt);
    return Number.isFinite(t) && nowMs - t <= sevenDaysMs && nowMs - t >= -86400000;
  });

  const scored7d = recent7d.filter((l) => typeof l.score === 'number');
  const avgScoreLast7Days =
    scored7d.length > 0
      ? Number((scored7d.reduce((acc, l) => acc + (l.score ?? 0), 0) / scored7d.length).toFixed(1))
      : null;

  const topFromHistory: WeeklyDigestCombo[] = [...looks]
    .filter((l) => l.status === 'complete' && typeof l.score === 'number')
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 3)
    .map((l, idx) => ({
      title: `Топ-${idx + 1} образ (${l.occasion || l.createdAt.slice(0, 10)})`,
      score: l.score,
      source: 'history',
      detail: l.review.whatWorks,
    }));

  const topCombos: WeeklyDigestCombo[] = [...topFromHistory];
  if (topCombos.length < 3 && active.length >= 2) {
    const suggested = suggestDailyOutfits(active, 'на неделю');
    for (const opt of suggested.options) {
      if (topCombos.length >= 3) break;
      topCombos.push({
        title: opt.title,
        score: null,
        source: 'closet',
        detail: opt.items.map((i) => `${i.code} ${i.title}`).join(' + '),
      });
    }
  }

  const workhorses = [...active]
    .filter((w) => w.wearCount > 0)
    .sort((a, b) => b.wearCount - a.wearCount || Number(b.confirmedByUser) - Number(a.confirmedByUser))
    .slice(0, 3);

  const underwornGems = [...active]
    .filter((w) => w.wearCount <= 1)
    .sort((a, b) => Number(b.confirmedByUser) - Number(a.confirmedByUser) || a.wearCount - b.wearCount)
    .slice(0, 3);

  const lines: string[] = [
    'Еженедельный дайджест гардероба (Tier 0 · $0):',
    `• Вещей в шкафу: ${active.length} (подтверждено: ${confirmed.length})`,
    `• Разборов за 7 дней: ${recent7d.length}${avgScoreLast7Days !== null ? ` · средняя оценка ${avgScoreLast7Days}/10` : ''}`,
  ];

  if (topCombos.length > 0) {
    lines.push('', 'Топ-комбо недели:');
    for (const combo of topCombos) {
      const badge = combo.score !== null ? ` [${combo.score}/10]` : '';
      lines.push(`• ${combo.title}${badge}: ${combo.detail}`);
    }
  } else {
    lines.push('', 'Пришли 1–2 утренних селфи, и здесь появятся лучшие реальные комбо недели.');
  }

  if (workhorses.length > 0) {
    lines.push('', `Основа недели: ${workhorses.map((w) => `${w.code} ${w.title} (${w.wearCount}x)`).join(', ')}`);
  }

  if (underwornGems.length > 0) {
    lines.push(`Залежались в шкафу (пора вернуть в ротацию): ${underwornGems.map((w) => `${w.code} ${w.title}`).join(', ')}`);
  }

  return {
    generatedAt: nowIso,
    totalActiveItems: active.length,
    confirmedItems: confirmed.length,
    looksLast7Days: recent7d.length,
    avgScoreLast7Days,
    topCombos,
    workhorses,
    underwornGems,
    summaryText: lines.join('\n'),
  };
}
