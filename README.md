# Look Product (`Look Mini App`)

Detachable, multi-tenant AI stylist & passive digital wardrobe powered by **Telegram Bot + Telegram Mini App (React + Vite) + Cloudflare Workers / D1 / R2 + Provider-Agnostic AI Gateway**.

## Core Philosophy
- **Zero-chore onboarding:** Send one morning mirror selfie in Telegram → honest 4-line critique (**Critique 2.0**) in seconds + passive closet auto-extracted with 1-tap confirmation.
- **Radical honesty + customizable voice:** Direct, objective critique without flattery by default; users personalize tone, strictness, and aesthetic targets ("soften tone", "90s aesthetic", "sprezzatura") in free-form chat via a modular contextual layer (`user_style_overlay`) while keeping safety & anti-biometric invariants immutable.
- **Privacy & multi-tenant isolation:** Strict `tenant_id` scoping on every table, binary JPEG EXIF/GPS stripping before R2 storage, short-TTL (≤15 min) HMAC-signed media URLs, zero facial recognition, 1-click export and hard delete.
- **FinOps discipline:** 3-tier model cascade (Tier 0 deterministic code → Tier 1 fast vision/extraction → Tier 2 critique core), real commercial `real_cash_cost_usd` tracking per user/session (`≤ $0.05/session` cap), and 4-stage automatic budget Circuit Breaker (`50% / 75% / 90% / 100%`).

## Architecture
- `migrations/0001_init.sql` — Multi-tenant Cloudflare D1 (SQLite) schema.
- `packages/domain` — Pure TypeScript domain types, `TenantScopedRepo`, JPEG EXIF stripper, SHA-256 idempotency, Guardrails v1.0 evaluator.
- `packages/prompts` — 3-layer prompt engine (Layer 0 immutable kernel, Layer 1 Critique 2.0, Layer 2 `user_style_overlay`).
- `packages/ai-gateway` — Provider-agnostic AI Gateway (OpenAI adapter + deterministic MockProvider), commercial cash cost ledger, 4-stage Circuit Breaker.
- `apps/api` — Cloudflare Worker (Hono): Telegram webhook bot, HMAC `initData`-authenticated Mini App REST API, signed R2 media proxy, anonymized admin pulse.
- `apps/miniapp` — React + Vite SPA in the editorial "tailor's ledger" aesthetic, deployed via Cloudflare Workers Static Assets.

## Local Verification
```bash
npm install
npm run check   # typecheck + full Vitest suite (real SQLite D1) + Mini App production build
```

## Deployment Quickstart
1. Copy `apps/api/wrangler.example.toml` to `apps/api/wrangler.toml` (gitignored) and fill in your isolated D1 `database_id` and `MINIAPP_URL`.
2. Apply D1 migration: `npx wrangler d1 migrations apply look-product-db --remote`.
3. Set Worker secrets (`wrangler secret put`): `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `OPENAI_API_KEY`, `MEDIA_SIGNING_SECRET`, `ADMIN_SECRET`.
4. Build Mini App & deploy Worker: `npm run build:miniapp && npm --workspace @look-product/api run deploy`.
5. Register Telegram webhook pointing to `https://<your-worker-url>/webhook/telegram` with `secret_token`.
