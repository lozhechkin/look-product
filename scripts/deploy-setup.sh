#!/usr/bin/env bash
set -euo pipefail

# One-command interactive bootstrap for Look Product on Cloudflare Workers + D1 + R2 + Telegram.
# Secrets are entered via `wrangler secret put` and never saved into git or wrangler.toml.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_DIR="$ROOT_DIR/apps/api"

echo "=== Look Product — Cloudflare & Telegram Bootstrap ==="
echo "Tip: switch keyboard layout to English before entering tokens."
read -r -p "Cloudflare D1 database_id (from 'wrangler d1 create look-product-db'): " D1_UUID
if [[ -z "${D1_UUID}" ]]; then
  echo "Error: database_id is required." >&2
  exit 1
fi

cp "$API_DIR/wrangler.example.toml" "$API_DIR/wrangler.toml"
python3 - "$API_DIR/wrangler.toml" "$D1_UUID" <<'PY'
import sys
path, uuid = sys.argv[1], sys.argv[2]
text = open(path, encoding="utf-8").read().replace("<YOUR_D1_DATABASE_UUID>", uuid)
open(path, "w", encoding="utf-8").write(text)
PY
echo "✓ Created gitignored apps/api/wrangler.toml"

echo "Building Mini App production bundle..."
(cd "$ROOT_DIR" && npm install && npm run build:miniapp)

echo "Applying D1 migrations remotely..."
(cd "$API_DIR" && npx wrangler d1 migrations apply look-product-db --remote)

echo "Generating internal random secrets (store copies in Bitwarden if needed)..."
WEBHOOK_SECRET="$(openssl rand -hex 24)"
MEDIA_SECRET="$(openssl rand -hex 24)"
ADMIN_SECRET="$(openssl rand -hex 24)"

printf '%s' "$WEBHOOK_SECRET" | (cd "$API_DIR" && npx wrangler secret put TELEGRAM_WEBHOOK_SECRET)
printf '%s' "$MEDIA_SECRET"   | (cd "$API_DIR" && npx wrangler secret put MEDIA_SIGNING_SECRET)
printf '%s' "$ADMIN_SECRET"   | (cd "$API_DIR" && npx wrangler secret put ADMIN_SECRET)

echo ""
echo "Now enter your Telegram Bot Token (from @BotFather):"
(cd "$API_DIR" && npx wrangler secret put TELEGRAM_BOT_TOKEN)

echo ""
echo "Now enter your project-scoped OpenAI API Key (with billing cap set in OpenAI console):"
(cd "$API_DIR" && npx wrangler secret put OPENAI_API_KEY)

echo ""
echo "Deploying Cloudflare Worker + Mini App static assets..."
(cd "$API_DIR" && npx wrangler deploy)

echo ""
read -r -p "Paste the deployed Worker URL (e.g. https://look-product-api.your-sub.workers.dev): " WORKER_URL
WORKER_URL="${WORKER_URL%/}"

python3 - "$API_DIR/wrangler.toml" "$WORKER_URL" <<'PY'
import sys
path, url = sys.argv[1], sys.argv[2]
text = open(path, encoding="utf-8").read().replace("https://<YOUR_WORKER_DOMAIN>", url)
open(path, "w", encoding="utf-8").write(text)
PY
(cd "$API_DIR" && npx wrangler deploy)

echo ""
read -r -s -p "Re-enter TELEGRAM_BOT_TOKEN once (hidden) to register webhook: " TG_TOKEN
echo ""
curl -fsS -X POST "https://api.telegram.org/bot${TG_TOKEN}/setWebhook" \
  -H "Content-Type: application/json" \
  -d "{\"url\":\"${WORKER_URL}/webhook/telegram\",\"secret_token\":\"${WEBHOOK_SECRET}\"}"
echo ""
echo "✓ Deployment & Telegram webhook complete!"
echo "Next: in @BotFather run /setmenubutton -> set URL to ${WORKER_URL} (label: Гардероб)"
echo "Save ADMIN_SECRET to Bitwarden for /api/admin/pulse checks."
