#!/usr/bin/env bash
set -euo pipefail

# One-command interactive bootstrap for Sprezzo on Cloudflare Workers + D1 + R2 + Telegram.
# Optional pre-filled env vars (skips prompts when provided):
#   D1_DATABASE_ID  - Cloudflare D1 database UUID
#   WORKER_URL      - Deployed Worker URL (e.g. https://sprezzo-api.<subdomain>.workers.dev)
# Secrets are entered hidden, uploaded via `wrangler secret put`, and never saved to git.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_DIR="$ROOT_DIR/apps/api"

cleanup() {
  unset TG_TOKEN OPENAI_KEY WEBHOOK_SECRET MEDIA_SECRET ADMIN_SECRET 2>/dev/null || true
}
trap cleanup EXIT

echo "=== Sprezzo — One-Command Cloudflare & Telegram Deploy ==="

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 22+ is required (brew install node)." >&2
  exit 1
fi

D1_UUID="${D1_DATABASE_ID:-}"
if [[ -z "$D1_UUID" ]]; then
  read -r -p "Cloudflare D1 database_id (from 'wrangler d1 create look-product-db'): " D1_UUID
fi
if [[ -z "$D1_UUID" ]]; then
  echo "Error: D1_DATABASE_ID is required." >&2
  exit 1
fi

TARGET_URL="${WORKER_URL:-}"
TARGET_URL="${TARGET_URL%/}"

echo "Checking Cloudflare Wrangler authentication..."
if ! (cd "$API_DIR" && npx --yes wrangler whoami >/dev/null 2>&1); then
  echo "Opening Cloudflare login in your browser..."
  (cd "$API_DIR" && npx --yes wrangler login)
fi

echo ""
echo "Tip: switch keyboard layout to English (EN) before pasting keys."
read -r -s -p "1/2 Paste TELEGRAM_BOT_TOKEN (from @BotFather, input hidden): " TG_TOKEN
echo ""
if [[ -z "$TG_TOKEN" ]]; then
  echo "Error: TELEGRAM_BOT_TOKEN is required." >&2
  exit 1
fi

read -r -s -p "2/2 Paste OPENAI_API_KEY (sk-proj-..., input hidden): " OPENAI_KEY
echo ""
if [[ -z "$OPENAI_KEY" ]]; then
  echo "Error: OPENAI_API_KEY is required." >&2
  exit 1
fi

cp "$API_DIR/wrangler.example.toml" "$API_DIR/wrangler.toml"
node -e '
  const fs = require("node:fs");
  const [p, uuid, url] = process.argv.slice(1);
  let text = fs.readFileSync(p, "utf8").replace("<YOUR_D1_DATABASE_UUID>", uuid);
  if (url) text = text.replace("https://<YOUR_WORKER_DOMAIN>", url);
  fs.writeFileSync(p, text, "utf8");
' "$API_DIR/wrangler.toml" "$D1_UUID" "$TARGET_URL"
echo "✓ Generated gitignored apps/api/wrangler.toml"

echo "Installing dependencies & building React Mini App..."
(cd "$ROOT_DIR" && npm install --no-audit --no-fund && npm run build:miniapp)

echo "Applying D1 migrations remotely (idempotent)..."
(cd "$API_DIR" && npx --yes wrangler d1 migrations apply look-product-db --remote)

echo "Deploying Sprezzo Worker + Mini App static assets..."
(cd "$API_DIR" && npx --yes wrangler deploy)

if [[ -z "$TARGET_URL" ]]; then
  read -r -p "Paste deployed Worker URL (e.g. https://sprezzo-api.your-sub.workers.dev): " TARGET_URL
  TARGET_URL="${TARGET_URL%/}"
  node -e '
    const fs = require("node:fs");
    const [p, url] = process.argv.slice(1);
    const text = fs.readFileSync(p, "utf8").replace("https://<YOUR_WORKER_DOMAIN>", url);
    fs.writeFileSync(p, text, "utf8");
  ' "$API_DIR/wrangler.toml" "$TARGET_URL"
  (cd "$API_DIR" && npx --yes wrangler deploy)
fi

echo "Generating random internal secrets & uploading all 5 Worker secrets..."
WEBHOOK_SECRET="$(openssl rand -hex 24)"
MEDIA_SECRET="$(openssl rand -hex 24)"
ADMIN_SECRET="$(openssl rand -hex 24)"

printf '%s' "$WEBHOOK_SECRET" | (cd "$API_DIR" && npx --yes wrangler secret put TELEGRAM_WEBHOOK_SECRET)
printf '%s' "$MEDIA_SECRET"   | (cd "$API_DIR" && npx --yes wrangler secret put MEDIA_SIGNING_SECRET)
printf '%s' "$ADMIN_SECRET"   | (cd "$API_DIR" && npx --yes wrangler secret put ADMIN_SECRET)
printf '%s' "$TG_TOKEN"       | (cd "$API_DIR" && npx --yes wrangler secret put TELEGRAM_BOT_TOKEN)
printf '%s' "$OPENAI_KEY"     | (cd "$API_DIR" && npx --yes wrangler secret put OPENAI_API_KEY)

echo "Registering Telegram webhook..."
curl -fsS -X POST "https://api.telegram.org/bot${TG_TOKEN}/setWebhook" \
  -H "Content-Type: application/json" \
  -d "{\"url\":\"${TARGET_URL}/webhook/telegram\",\"secret_token\":\"${WEBHOOK_SECRET}\"}"
echo ""

echo "Verifying live /health endpoint..."
curl -fsS "${TARGET_URL}/health"
echo ""

echo ""
echo "================================================================"
echo "✓ Sprezzo is LIVE at: ${TARGET_URL}"
echo "✓ Telegram webhook registered and verified!"
echo "  Optional ADMIN_SECRET (save to Bitwarden for /api/admin/pulse):"
echo "  ${ADMIN_SECRET}"
echo ""
echo "Final 10-second step in Telegram (@BotFather):"
echo "  /setmenubutton -> pick your bot -> URL: ${TARGET_URL} -> label: Гардероб"
echo "================================================================"
