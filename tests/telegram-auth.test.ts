import { describe, expect, it } from 'vitest';
import { signMediaToken, verifyMediaToken, verifyTelegramInitData } from '../apps/api/src/telegram-auth.js';

async function buildSignedInitData(botToken: string, userId: number, authDate: number): Promise<string> {
  const userJson = JSON.stringify({ id: userId, first_name: 'Tester', language_code: 'ru' });
  const entries: Array<[string, string]> = [
    ['auth_date', String(authDate)],
    ['query_id', 'AAHdF6IQAAAAAN0XohDhrOrc'],
    ['user', userJson],
  ];
  entries.sort((a, b) => a[0].localeCompare(b[0]));
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n');

  const enc = new TextEncoder();
  const webAppKey = await crypto.subtle.importKey('raw', enc.encode('WebAppData'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const secretBytes = new Uint8Array(await crypto.subtle.sign('HMAC', webAppKey, enc.encode(botToken)));
  const finalKey = await crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const hashBytes = new Uint8Array(await crypto.subtle.sign('HMAC', finalKey, enc.encode(dataCheckString)));
  const hashHex = Array.from(hashBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const params = new URLSearchParams(entries);
  params.set('hash', hashHex);
  return params.toString();
}

describe('Telegram WebApp initData HMAC & Signed Media Token TTL', () => {
  it('accepts valid HMAC-SHA256 initData and rejects tampered or expired payloads', async () => {
    const botToken = '123456:TEST_BOT_TOKEN_SYNTHETIC';
    const now = 1_765_860_000;
    const valid = await buildSignedInitData(botToken, 998877, now - 60);

    const parsed = await verifyTelegramInitData(valid, botToken, now);
    expect(parsed?.id).toBe(998877);

    // Tampered hash
    expect(await verifyTelegramInitData(valid.replace('998877', '111111'), botToken, now)).toBeNull();
    // Expired (>24h old)
    const expired = await buildSignedInitData(botToken, 998877, now - 90_000);
    expect(await verifyTelegramInitData(expired, botToken, now)).toBeNull();
  });

  it('caps signed R2 media token TTL to <= 15 minutes and binds to tenantId + photoId', async () => {
    const now = 1_765_860_000;
    const secret = 'synthetic-media-secret';
    const tok = await signMediaToken({ tenantId: 'tnt_a', photoId: 'pho_1', secret, ttlSeconds: 99999, nowUnixSec: now });
    expect(tok.exp - now).toBeLessThanOrEqual(15 * 60);

    expect(await verifyMediaToken({ tenantId: 'tnt_a', photoId: 'pho_1', exp: tok.exp, sig: tok.sig, secret, nowUnixSec: now + 60 })).toBe(true);
    // Wrong tenant rejected
    expect(await verifyMediaToken({ tenantId: 'tnt_b', photoId: 'pho_1', exp: tok.exp, sig: tok.sig, secret, nowUnixSec: now + 60 })).toBe(false);
    // Expired rejected
    expect(await verifyMediaToken({ tenantId: 'tnt_a', photoId: 'pho_1', exp: tok.exp, sig: tok.sig, secret, nowUnixSec: tok.exp + 1 })).toBe(false);
  });
});
