import { describe, expect, it } from 'vitest';
import { TenantScopedRepo } from '@look-product/domain';
import { createSqliteD1 } from './helpers/sqlite-d1.js';

describe('Multi-tenant strict isolation (TenantScopedRepo)', () => {
  it('prevents Tenant B from reading, confirming, merging, or deleting Tenant A data', async () => {
    const db = createSqliteD1();
    const repo = new TenantScopedRepo(db);

    const { tenant: alice } = await repo.getOrCreateTenantByHash('hash_alice');
    const { tenant: bob } = await repo.getOrCreateTenantByHash('hash_bob');

    const saved = await repo.saveLookWithPhotoAndItems({
      tenantId: alice.tenantId,
      occasion: 'офис',
      verdict: {
        status: 'complete',
        score: 8,
        confidence: 'high',
        comparison: 'Сильная база',
        whatWorks: 'Чистые пропорции',
        mainConstraint: { kind: 'taste', text: 'Спокойный акцент' },
        actionableProbe: 'Сохранить сочетание',
        anchorLookIds: [],
      },
      promptVersion: 'critique-2.0.0',
      overlayVersion: 0,
      photo: { r2Key: `tenants/${alice.tenantId}/photos/a1.jpg`, sha256: 'sha_alice_1', width: 800, height: 1200 },
      detectedGarments: [
        { category: 'jacket', title: 'Пиджак', color: 'синий', fabric: 'шерсть', matchedItemId: null, confidence: 0.9 },
        { category: 'bottom', title: 'Брюки', color: 'серый', fabric: 'фланель', matchedItemId: null, confidence: 0.85 },
      ],
    });

    const aliceItem1 = saved.items[0]!;
    const aliceItem2 = saved.items[1]!;

    // Bob sees ZERO looks, items, overlays, or photos belonging to Alice
    expect(await repo.listLooks(bob.tenantId)).toHaveLength(0);
    expect(await repo.getLook(bob.tenantId, saved.look.lookId)).toBeNull();
    expect(await repo.listWardrobe(bob.tenantId)).toHaveLength(0);
    expect(await repo.getPhotoR2Key(bob.tenantId, saved.photoId)).toBeNull();
    expect(await repo.confirmWardrobeItem(bob.tenantId, aliceItem1.itemId)).toBe(false);
    expect(await repo.mergeWardrobeItems(bob.tenantId, aliceItem1.itemId, aliceItem2.itemId)).toBe(false);
    expect(await repo.deleteWardrobeItem(bob.tenantId, aliceItem1.itemId)).toBe(false);

    // Alice still owns intact data and can confirm + merge her own items
    expect(await repo.listLooks(alice.tenantId)).toHaveLength(1);
    expect(await repo.confirmWardrobeItem(alice.tenantId, aliceItem1.itemId)).toBe(true);
    expect(await repo.mergeWardrobeItems(alice.tenantId, aliceItem2.itemId, aliceItem1.itemId)).toBe(true);
    const aliceWardrobe = await repo.listWardrobe(alice.tenantId);
    expect(aliceWardrobe).toHaveLength(1);
    expect(aliceWardrobe[0]!.wearCount).toBe(2);
    expect(aliceWardrobe[0]!.confirmedByUser).toBe(true);
  });
});
