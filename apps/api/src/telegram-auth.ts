/**
 * Strict HMAC-SHA256 verification for Telegram WebApp initData
 * and short-TTL (<=15 min) tenant-scoped signed R2 media tokens.
 */

const MAX_INIT_DATA_AGE_SECONDS = 24 * 60 * 60;
const DEFAULT_MEDIA_TTL_SECONDS = 15 * 60;

async function hmacSha256(keyBytes: Uint8Array, message: string): Promise<Uint8Array> {
  const keyCopy = new Uint8Array(keyBytes.byteLength);
  keyCopy.set(keyBytes);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyCopy.buffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const msgBytes = new TextEncoder().encode(message);
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, msgBytes);
  return new Uint8Array(sig);
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export interface VerifiedTelegramUser {
  id: number;
  firstName?: string;
  languageCode?: string;
}

export async function verifyTelegramInitData(
  initData: string,
  botToken: string,
  nowUnixSec = Math.floor(Date.now() / 1000)
): Promise<VerifiedTelegramUser | null> {
  if (!initData || !botToken) return null;

  const params = new URLSearchParams(initData);
  const providedHash = params.get('hash');
  if (!providedHash) return null;

  const authDate = Number(params.get('auth_date') ?? 0);
  if (!Number.isFinite(authDate) || authDate <= 0 || Math.abs(nowUnixSec - authDate) > MAX_INIT_DATA_AGE_SECONDS) {
    return null;
  }

  const pairs: string[] = [];
  params.forEach((value, key) => {
    if (key !== 'hash') pairs.push(`${key}=${value}`);
  });
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = await hmacSha256(new TextEncoder().encode('WebAppData'), botToken);
  const computedHash = toHex(await hmacSha256(secretKey, dataCheckString));
  if (!constantTimeEqual(computedHash, providedHash.toLowerCase())) {
    return null;
  }

  const userRaw = params.get('user');
  if (!userRaw) return null;
  try {
    const user = JSON.parse(userRaw) as { id?: number; first_name?: string; language_code?: string };
    if (typeof user.id !== 'number' || !Number.isInteger(user.id)) return null;
    return {
      id: user.id,
      firstName: user.first_name,
      languageCode: user.language_code,
    };
  } catch {
    return null;
  }
}

export async function signMediaToken(params: {
  tenantId: string;
  photoId: string;
  secret: string;
  ttlSeconds?: number;
  nowUnixSec?: number;
}): Promise<{ exp: number; sig: string }> {
  const now = params.nowUnixSec ?? Math.floor(Date.now() / 1000);
  const ttl = Math.min(params.ttlSeconds ?? DEFAULT_MEDIA_TTL_SECONDS, DEFAULT_MEDIA_TTL_SECONDS);
  const exp = now + ttl;
  const payload = `${params.tenantId}:${params.photoId}:${exp}`;
  const sig = toHex(await hmacSha256(new TextEncoder().encode(params.secret), payload));
  return { exp, sig };
}

export async function verifyMediaToken(params: {
  tenantId: string;
  photoId: string;
  exp: number;
  sig: string;
  secret: string;
  nowUnixSec?: number;
}): Promise<boolean> {
  const now = params.nowUnixSec ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(params.exp) || params.exp < now) return false;
  const payload = `${params.tenantId}:${params.photoId}:${params.exp}`;
  const expected = toHex(await hmacSha256(new TextEncoder().encode(params.secret), payload));
  return constantTimeEqual(expected, params.sig.toLowerCase());
}
