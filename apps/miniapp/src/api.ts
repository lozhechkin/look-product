export interface MiniAppLook {
  lookId: string;
  createdAt: string;
  occasion: string;
  status: 'complete' | 'insufficient-evidence' | 'mixed-variants';
  score: number | null;
  photoUrls: string[];
  review: {
    confidence: string;
    comparison: string;
    whatWorks: string;
    mainConstraint: { kind: string; text: string };
    actionableProbe: string;
  };
}

export interface MiniAppItem {
  itemId: string;
  code: string;
  category: string;
  title: string;
  color: string;
  fabric: string;
  confirmedByUser: boolean;
  wearCount: number;
}

export interface MiniAppOverlay {
  version: number;
  rawUserInstruction: string;
  toneLevel: string;
  compiledRules: {
    tone: string;
    strictness: string;
    targetAesthetic: string;
    customRules: string[];
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        ready?: () => void;
        expand?: () => void;
      };
    };
  }
}

export function getTelegramInitData(): string {
  return window.Telegram?.WebApp?.initData ?? '';
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const initData = getTelegramInitData();
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(initData ? { 'X-Telegram-Init-Data': initData } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new Error(`API ${res.status}`);
  }
  return (await res.json()) as T;
}

export const miniAppApi = {
  listLooks: () => apiFetch<{ looks: MiniAppLook[] }>('/api/me/looks'),
  listWardrobe: () => apiFetch<{ items: MiniAppItem[] }>('/api/me/wardrobe'),
  confirmItem: (itemId: string) => apiFetch<{ ok: true }>(`/api/me/wardrobe/${encodeURIComponent(itemId)}/confirm`, { method: 'POST' }),
  mergeItems: (sourceItemId: string, targetItemId: string) =>
    apiFetch<{ ok: true }>('/api/me/wardrobe/merge', {
      method: 'POST',
      body: JSON.stringify({ sourceItemId, targetItemId }),
    }),
  deleteItem: (itemId: string) => apiFetch<{ ok: true }>(`/api/me/wardrobe/${encodeURIComponent(itemId)}`, { method: 'DELETE' }),
  getStyle: () => apiFetch<{ overlay: MiniAppOverlay | null }>('/api/me/style'),
  updateStyle: (instruction: string) =>
    apiFetch<{ overlay: MiniAppOverlay }>('/api/me/style', {
      method: 'POST',
      body: JSON.stringify({ instruction }),
    }),
  resetStyle: () => apiFetch<{ ok: true }>('/api/me/style', { method: 'DELETE' }),
  exportData: () => apiFetch<Record<string, unknown>>('/api/me/export'),
  deleteAccount: () => apiFetch<{ ok: true }>('/api/me/account', { method: 'DELETE' }),
};
