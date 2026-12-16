---
title: Look Product
kind: code
status: active
sensitivity: personal
updated: 2026-12-16
repo: https://github.com/lozhechkin/look-product
next: Применить миграцию D1, задать секреты Telegram/OpenAI в Cloudflare и запустить F&F dogfooding (Спринт 1)
tags: [ai, look, product, multi-tenant, finops]
links: []
---
# Look Product

## Цель
Отчуждаемый масштабируемый multi-tenant AI-стилист и пассивный гардероб (`Look Mini App`: Telegram Bot + React/Vite Mini App + Cloudflare Workers/D1/R2 + Product AI Gateway) и полигон автономного Discovery + Delivery цикла AI Workspace.

## Текущее состояние
- **2026-12-16 · Спринт 1 собран (`S1-01..S1-06`):** реализованы схема D1 с `TenantScopedRepo`, бинарная очистка EXIF/GPS и SHA-256 дедуп, 3-слойный промпт-движок («Критика 2.0» + `user_style_overlay`), провайдеронезависимый Product AI Gateway (OpenAI adapter + 4-ступенчатый Circuit Breaker + `real_cash_cost_usd` ledger), Cloudflare Worker (Telegram Bot + Mini App API + signed R2 URLs + Guardrails pulse) и React+Vite Mini App («tailor's ledger»).
- Созданы изолированные ресурсы Cloudflare: D1 `look-product-db` и приватный R2-бакет `look-product-media` (полная изоляция от персонального Look).
- Все проверки (`typecheck`, `vitest` на реальном SQLite, `vite build`, `gitleaks`) зелёные.

## Действующие решения
- **2026-12-16 (Конституция v1.0):** 5 принципов (Unit-Cost Discipline, Гиперперсонализация, Чистый UX + Progressive Disclosure, Evolutionary Design, Непрерывный автономный Discovery); бюджет Phase 1 — рабочий потолок API `$300/мес` (внутри `$500` кредита OpenAI, hard cap `≤$450`), реальный `Unit-Cost ≤ $0,05/сессия`; Guardrails — Onboarding `>50%`, `D7 >= 20%`, авто-откат при падении `D3 > 10%`.
- **2026-12-16 (Open-Source готовность):** репозиторий стартует приватным до финального решения владельца о лицензии; в коде нет секретов, личных данных и ID аккаунтов (`wrangler.toml` в `.gitignore`).

## Следующие шаги
1. Задать секреты Worker (`TELEGRAM_BOT_TOKEN`, `OPENAI_API_KEY`, `TELEGRAM_WEBHOOK_SECRET`, `MEDIA_SIGNING_SECRET`, `ADMIN_SECRET`) и выкатить Worker + Mini App в Cloudflare.
2. Зарегистрировать webhook Telegram и пройти dogfooding (10–20 тестовых образов) с замером реального `real_cash_cost_usd/session`.
3. Принять решение уровня B об открытии исходного кода (MIT/Apache-2.0 vs AGPL vs Private) и географии первой волны F&F.

## Бэклог
| Что | Кто | Уровень | Статус | Дата |
| :---- | :---- | :---- | :---- | :---- |
| Завести бота в `@BotFather` и project-scoped OpenAI API-ключ (кап `≤$450/мес`) | владелец | C | ждёт | 2026-12-16 |
| Деплой Worker + Mini App и регистрация Telegram webhook | владелец | C | ждёт | 2026-12-16 |
| Подтвердить лицензию Open Source и географию F&F-когорты | владелец | B | открыто | 2026-12-16 |
| Бенчмарк 20 тестовых кейсов на живом OpenAI API (замер `$/session` и качества) | агент | A | открыто | 2026-12-16 |

## Карта файлов
- `migrations/0001_init.sql` — мультитенантная схема D1.
- `packages/domain`, `packages/prompts`, `packages/ai-gateway` — домен, 3-слойные промпты и AI Gateway.
- `apps/api`, `apps/miniapp` — Cloudflare Worker и React+Vite Telegram Mini App.
- `tests/` — полный набор тестов изоляции, EXIF, FinOps, HMAC и e2e.
