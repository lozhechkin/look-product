import type { SqlDatabase } from '@sprezzo/domain';

export interface MediaBucket {
  put(key: string, value: Uint8Array | ArrayBuffer | string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ body: ReadableStream | Uint8Array; httpMetadata?: { contentType?: string } } | null>;
  delete(keys: string | string[]): Promise<void>;
}

export interface WorkerEnv {
  DB: SqlDatabase;
  MEDIA: MediaBucket;
  ASSETS?: { fetch(request: Request): Promise<Response> };
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  OPENAI_API_KEY?: string;
  GEMINI_API_KEY?: string;
  AI_PROVIDER?: string;
  MEDIA_SIGNING_SECRET: string;
  ADMIN_SECRET?: string;
  WORKING_MONTHLY_API_CAP_USD?: string;
  MAX_SESSION_COST_USD?: string;
  HOURLY_PHOTO_LIMIT?: string;
  TIER1_MODEL?: string;
  TIER2_MODEL?: string;
  GEMINI_TIER1_MODEL?: string;
  GEMINI_TIER2_MODEL?: string;
  MINIAPP_URL?: string;
  USE_MOCK_AI?: string;
}
