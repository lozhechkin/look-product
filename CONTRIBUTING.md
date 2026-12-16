# Contributing to Look Product

Thank you for contributing! Look Product is an Open-Source (MIT) multi-tenant AI stylist, passive wardrobe, and autonomous PDLC (Discovery + Delivery) testbed.

## Core Tenets (please uphold in every PR)
1. **Unit-Cost Discipline:** Keep session real cash cost `<= $0.05/session` via tiered model routing and deterministic Tier 0 code.
2. **Hyper-personalization & Clean UX:** Simple entry (morning selfie), progressive disclosure via chat and modular `user_style_overlay`.
3. **Evolutionary Design:** Keep `packages/domain`, `packages/prompts`, `packages/ai-gateway`, `packages/discovery`, `apps/api`, and `apps/miniapp` cleanly decoupled.
4. **Privacy & Safety (Layer 0 Immutable):** Zero EXIF/GPS persistence, zero facial recognition/biometrics, strict `tenant_id` scoping, zero real user photos in git or tests.

## Development Workflow
```bash
npm install
npm run check          # typecheck + full Vitest suite (in-memory SQLite D1) + Mini App Vite build
npm run discovery:eval # zero-cost synthetic Critique 2.0 & overlay stress-test
```

Open a PR against `main`. All PRs must pass CI (`typecheck`, `vitest`, `build:miniapp`, `gitleaks`). Never commit `apps/api/wrangler.toml`, API keys, or real user photos.
