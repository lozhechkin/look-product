import { describe, expect, it } from 'vitest';
import {
  buildDeterministicTravelCapsule,
  suggestDailyOutfits,
  TenantScopedRepo,
  type WardrobeItem,
} from '@look-product/domain';
import { MockModelProvider, ProductAIGateway } from '@look-product/ai-gateway';
import { DISCOVERY_OPPORTUNITY_TREE, runAutonomousDiscoveryEval } from '@look-product/discovery';
import { handleTelegramUpdate, type TelegramClient } from '../apps/api/src/telegram-bot.js';
import type { WorkerEnv } from '../apps/api/src/env.js';
import { createInMemoryR2, createSqliteD1 } from './helpers/sqlite-d1.js';

describe('Autonomous Discovery Cycle #1: Evals, Tier 0 Capsule & Privacy Receipt', () => {
  it('passes all 11 zero-cost Autonomous Discovery stress-test evals and has H-01..H-07 tree', () => {
    expect(DISCOVERY_OPPORTUNITY_TREE.length).toBeGreaterThanOrEqual(7);
    const report = runAutonomousDiscoveryEval();
    expect(report.failed).toBe(0);
    expect(report.passed).toBe(report.total);
    expect(report.total).toBe(11);
  });

  it('builds a deterministic Tier 0 ($0) travel capsule with <=2 shoes and explicit wardrobe gaps', () => {
    const wardrobe: WardrobeItem[] = [
      { itemId: '1', tenantId: 't', code: 'SHOE-001', category: 'shoes', title: 'Лоферы', color: 'коричневый', fabric: 'замша', cropR2Key: null, confirmedByUser: true, wearCount: 5, mergedIntoItemId: null, createdAt: '2026-12-01', updatedAt: '2026-12-01' },
      { itemId: '2', tenantId: 't', code: 'SHOE-002', category: 'shoes', title: 'Кроссовки', color: 'белый', fabric: 'кожа', cropR2Key: null, confirmedByUser: true, wearCount: 3, mergedIntoItemId: null, createdAt: '2026-12-01', updatedAt: '2026-12-01' },
      { itemId: '3', tenantId: 't', code: 'SHOE-003', category: 'shoes', title: 'Дерби', color: 'чёрный', fabric: 'кожа', cropR2Key: null, confirmedByUser: false, wearCount: 1, mergedIntoItemId: null, createdAt: '2026-12-01', updatedAt: '2026-12-01' },
      { itemId: '4', tenantId: 't', code: 'PANT-001', category: 'bottom', title: 'Чиносы', color: 'бежевый', fabric: 'хлопок', cropR2Key: null, confirmedByUser: true, wearCount: 4, mergedIntoItemId: null, createdAt: '2026-12-01', updatedAt: '2026-12-01' },
      { itemId: '5', tenantId: 't', code: 'TOPS-001', category: 'top', title: 'Белая рубашка', color: 'белый', fabric: 'хлопок', cropR2Key: null, confirmedByUser: true, wearCount: 6, mergedIntoItemId: null, createdAt: '2026-12-01', updatedAt: '2026-12-01' },
    ];
    const capsule = buildDeterministicTravelCapsule(wardrobe, { days: 4, occasion: 'командировка', rainyOrCold: true });
    expect(capsule.selectedItems.filter((i) => i.category === 'shoes').length).toBe(2);
    expect(capsule.dayPlans.length).toBe(4);
    expect(capsule.gaps.some((g) => g.includes('верхняя одежда'))).toBe(true);

    const daily = suggestDailyOutfits(wardrobe, 'офис');
    expect(daily.options.length).toBeGreaterThanOrEqual(1);
    expect(daily.note).toContain('$0');
  });

  it('delivers Privacy Proof Receipt on first photo and handles /outfit and /capsule at $0 API cost', async () => {
    const db = createSqliteD1();
    const repo = new TenantScopedRepo(db);
    const gateway = new ProductAIGateway(new MockModelProvider(), repo);
    const media = createInMemoryR2();
    const sent: string[] = [];
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9]);

    const tg: TelegramClient = {
      async sendMessage(_chatId, text) {
        sent.push(text);
      },
      async answerCallbackQuery() {},
      async downloadPhotoBytes() {
        return jpeg;
      },
    };
    const env: WorkerEnv = {
      DB: db,
      MEDIA: media,
      TELEGRAM_BOT_TOKEN: 'test-token',
      TELEGRAM_WEBHOOK_SECRET: 'test-secret',
      OPENAI_API_KEY: 'test-key',
      MEDIA_SIGNING_SECRET: 'media-secret',
      ADMIN_SECRET: 'admin-secret',
      MONTHLY_WORKING_CAP_USD: '300',
      MINIAPP_URL: 'https://example.workers.dev',
    };

    // 1. /start mentions Privacy Proof & /outfit + /capsule
    await handleTelegramUpdate({
      update: { update_id: 1, message: { message_id: 1, from: { id: 777 }, chat: { id: 777 }, text: '/start' } },
      env,
      repo,
      gateway,
      media,
      tg,
      nowIso: '2026-12-16T08:00:00Z',
    });
    expect(sent[0]).toContain('EXIF/GPS вырезаются');
    expect(sent[0]).toContain('/outfit');
    expect(sent[0]).toContain('/capsule');

    // 2. First photo returns explicit Privacy Proof Receipt
    await handleTelegramUpdate({
      update: {
        update_id: 2,
        message: {
          message_id: 2,
          from: { id: 777 },
          chat: { id: 777 },
          photo: [{ file_id: 'f1', width: 800, height: 1200, file_size: 1000 }],
          caption: 'офис',
        },
      },
      env,
      repo,
      gateway,
      media,
      tg,
      nowIso: '2026-12-16T08:01:00Z',
    });
    expect(sent[1]).toContain('Privacy receipt: EXIF/GPS вырезан');
    const costAfterPhoto = await repo.getMtdRealApiSpendUsd('2026-12');

    // 3. /outfit and /capsule use Tier 0 ($0 API cost!)
    const outfitRes = await handleTelegramUpdate({
      update: { update_id: 3, message: { message_id: 3, from: { id: 777 }, chat: { id: 777 }, text: '/outfit встреча' } },
      env,
      repo,
      gateway,
      media,
      tg,
      nowIso: '2026-12-16T08:02:00Z',
    });
    expect(outfitRes.action).toBe('outfit_suggested');
    expect(sent[2]).toContain('$0');

    const capsuleRes = await handleTelegramUpdate({
      update: { update_id: 4, message: { message_id: 4, from: { id: 777 }, chat: { id: 777 }, text: '/capsule 3 командировка дождь' } },
      env,
      repo,
      gateway,
      media,
      tg,
      nowIso: '2026-12-16T08:03:00Z',
    });
    expect(capsuleRes.action).toBe('capsule_built');
    expect(sent[3]).toContain('Капсула на 3 дн.');

    const digestRes = await handleTelegramUpdate({
      update: { update_id: 5, message: { message_id: 5, from: { id: 777 }, chat: { id: 777 }, text: '/digest' } },
      env,
      repo,
      gateway,
      media,
      tg,
      nowIso: '2026-12-16T08:04:00Z',
    });
    expect(digestRes.action).toBe('digest_sent');
    expect(sent[4]).toContain('Еженедельный дайджест гардероба');

    // Verify $0 added to API ledger by /outfit, /capsule, and /digest
    const costAfterTier0 = await repo.getMtdRealApiSpendUsd('2026-12');
    expect(costAfterTier0).toBe(costAfterPhoto);
  });
});
