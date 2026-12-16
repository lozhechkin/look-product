import type { GarmentCategory, WardrobeItem } from './types.js';

export interface CapsuleRequest {
  days: number;
  occasion: string;
  rainyOrCold?: boolean;
}

export interface CapsuleDayPlan {
  day: number;
  items: WardrobeItem[];
  note: string;
}

export interface CapsulePlan {
  days: number;
  occasion: string;
  selectedItems: WardrobeItem[];
  dayPlans: CapsuleDayPlan[];
  gaps: string[];
}

/**
 * Deterministic Tier 0 ($0) Travel Capsule & Daily Outfit planner grounded strictly
 * in the user's real passive wardrobe (Constitution v1.0: Unit-Cost Discipline + zero purchase pushing).
 */
export function buildDeterministicTravelCapsule(
  wardrobe: WardrobeItem[],
  req: CapsuleRequest
): CapsulePlan {
  const days = Math.max(1, Math.min(14, Math.round(req.days || 3)));
  const active = wardrobe.filter((w) => !w.mergedIntoItemId);
  const byCat = (cats: GarmentCategory[]) =>
    active
      .filter((w) => cats.includes(w.category))
      .sort((a, b) => Number(b.confirmedByUser) - Number(a.confirmedByUser) || b.wearCount - a.wearCount);

  const shoes = byCat(['shoes']).slice(0, 2);
  const bottoms = byCat(['bottom']).slice(0, Math.min(3, Math.max(1, Math.ceil(days / 2))));
  const jackets = byCat(['jacket']).slice(0, 2);
  const outerwear = req.rainyOrCold ? byCat(['outerwear']).slice(0, 1) : byCat(['outerwear']).slice(0, 1);
  const topsNeeded = Math.min(days, Math.max(2, days));
  const tops = byCat(['top', 'knit']).slice(0, topsNeeded);
  const dresses = byCat(['dress']).slice(0, Math.ceil(days / 2));
  const accessories = byCat(['accessory']).slice(0, 2);

  const selectedItems: WardrobeItem[] = [
    ...shoes,
    ...outerwear,
    ...jackets,
    ...bottoms,
    ...tops,
    ...dresses,
    ...accessories,
  ];

  const gaps: string[] = [];
  if (shoes.length === 0) gaps.push('В гардеробе пока не зафиксирована обувь (пришли кадр в полный рост).');
  if (bottoms.length === 0 && dresses.length === 0) gaps.push('Нет зафиксированного низа/платьев для базовой ротации.');
  if (tops.length < Math.min(days, 3) && dresses.length === 0) {
    gaps.push(`Для ${days} дн. в пассивном шкафу найдено только ${tops.length} верха/трикотажа.`);
  }
  if (req.rainyOrCold && outerwear.length === 0) {
    gaps.push('Указана прохладная/дождливая погода, но верхняя одежда в шкафу пока не размечена.');
  }

  const dayPlans: CapsuleDayPlan[] = [];
  for (let d = 1; d <= days; d++) {
    const dayItems: WardrobeItem[] = [];
    const top = tops[(d - 1) % Math.max(1, tops.length)];
    const bottom = bottoms[(d - 1) % Math.max(1, bottoms.length)];
    const dress = !bottom && dresses.length > 0 ? dresses[(d - 1) % dresses.length] : undefined;
    const jacket = jackets.length > 0 ? jackets[(d - 1) % jackets.length] : undefined;
    const shoe = shoes.length > 0 ? shoes[(d - 1) % shoes.length] : undefined;
    const acc = accessories[0];

    if (dress) dayItems.push(dress);
    else {
      if (top) dayItems.push(top);
      if (bottom) dayItems.push(bottom);
    }
    if (jacket) dayItems.push(jacket);
    if (req.rainyOrCold && outerwear[0]) dayItems.push(outerwear[0]);
    if (shoe) dayItems.push(shoe);
    if (acc) dayItems.push(acc);

    dayPlans.push({
      day: d,
      items: dayItems,
      note: dayItems.length > 0 ? `Собрано из реальных вещей шкафа (${req.occasion || 'поездка'})` : 'Недостаточно вещей в шкафу',
    });
  }

  return { days, occasion: req.occasion, selectedItems, dayPlans, gaps };
}

export function suggestDailyOutfits(
  wardrobe: WardrobeItem[],
  occasion: string
): { options: Array<{ title: string; items: WardrobeItem[] }>; note: string } {
  const active = wardrobe.filter((w) => !w.mergedIntoItemId);
  const tops = active.filter((w) => w.category === 'top' || w.category === 'knit');
  const bottoms = active.filter((w) => w.category === 'bottom');
  const jackets = active.filter((w) => w.category === 'jacket' || w.category === 'outerwear');
  const shoes = active.filter((w) => w.category === 'shoes');

  if (active.length < 2) {
    return {
      options: [],
      note: 'В пассивном гардеробе пока меньше 2 вещей. Пришли 1–2 утренних селфи, и я соберу варианты из твоих реальных вещей.',
    };
  }

  const options: Array<{ title: string; items: WardrobeItem[] }> = [];
  const count = Math.min(3, Math.max(1, tops.length, bottoms.length));
  for (let i = 0; i < count; i++) {
    const combo: WardrobeItem[] = [];
    if (jackets[i % Math.max(1, jackets.length)]) combo.push(jackets[i % jackets.length]!);
    if (tops[i % Math.max(1, tops.length)]) combo.push(tops[i % tops.length]!);
    if (bottoms[i % Math.max(1, bottoms.length)]) combo.push(bottoms[i % bottoms.length]!);
    if (shoes[i % Math.max(1, shoes.length)]) combo.push(shoes[i % shoes.length]!);
    if (combo.length > 0) {
      options.push({ title: `Вариант ${i + 1} (${occasion || 'на день'})`, items: combo });
    }
  }

  return {
    options,
    note: 'Подобрано детерминированно (Tier 0, $0) строго из твоего пассивного гардероба.',
  };
}
