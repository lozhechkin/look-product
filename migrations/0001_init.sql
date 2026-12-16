-- Look Product Multi-Tenant D1 Schema (SQLite)
-- Strict tenant_id isolation across every user-facing table.
-- Zero EXIF/GPS, zero biometrics, real commercial cash cost ledger.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS tenants (
  tenant_id TEXT PRIMARY KEY,
  tg_user_id_hash TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL DEFAULT 'tester',
  monthly_look_limit INTEGER NOT NULL DEFAULT 40,
  monthly_capsule_limit INTEGER NOT NULL DEFAULT 3,
  created_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS style_overlays (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  version INTEGER NOT NULL DEFAULT 1,
  raw_user_instruction TEXT NOT NULL DEFAULT '',
  compiled_rules_json TEXT NOT NULL DEFAULT '{}',
  tone_level TEXT NOT NULL DEFAULT 'direct',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS looks (
  look_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  occasion TEXT NOT NULL DEFAULT '',
  weather_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL CHECK (status IN ('complete', 'insufficient-evidence', 'mixed-variants')),
  score INTEGER,
  review_json TEXT NOT NULL,
  anchor_look_ids_json TEXT NOT NULL DEFAULT '[]',
  prompt_version TEXT NOT NULL,
  overlay_version INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_looks_tenant_created ON looks(tenant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS look_photos (
  photo_id TEXT PRIMARY KEY,
  look_id TEXT NOT NULL REFERENCES looks(look_id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  r2_key TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_look_photos_tenant_sha ON look_photos(tenant_id, sha256);
CREATE INDEX IF NOT EXISTS idx_look_photos_look ON look_photos(tenant_id, look_id);

CREATE TABLE IF NOT EXISTS wardrobe_items (
  item_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  fabric TEXT NOT NULL DEFAULT '',
  crop_r2_key TEXT,
  confirmed_by_user INTEGER NOT NULL DEFAULT 0,
  wear_count INTEGER NOT NULL DEFAULT 1,
  merged_into_item_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(tenant_id, code)
);
CREATE INDEX IF NOT EXISTS idx_wardrobe_tenant_active ON wardrobe_items(tenant_id, merged_into_item_id);

CREATE TABLE IF NOT EXISTS look_items (
  look_id TEXT NOT NULL REFERENCES looks(look_id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES wardrobe_items(item_id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  confidence REAL NOT NULL DEFAULT 0.5,
  match_source TEXT NOT NULL CHECK (match_source IN ('auto', 'user_confirmed')),
  PRIMARY KEY (look_id, item_id)
);
CREATE INDEX IF NOT EXISTS idx_look_items_tenant ON look_items(tenant_id, item_id);

CREATE TABLE IF NOT EXISTS llm_usage_ledger (
  event_id TEXT PRIMARY KEY,
  tenant_hash TEXT NOT NULL,
  session_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('tier0', 'tier1', 'tier2', 'tier3')),
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  cached_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  real_cash_cost_usd REAL NOT NULL DEFAULT 0.0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ledger_created ON llm_usage_ledger(created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_tenant_session ON llm_usage_ledger(tenant_hash, session_id);

CREATE TABLE IF NOT EXISTS product_events (
  event_id TEXT PRIMARY KEY,
  tenant_hash TEXT NOT NULL,
  event_name TEXT NOT NULL,
  prompt_version TEXT NOT NULL DEFAULT '',
  feature_flags_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_name_created ON product_events(event_name, created_at);
CREATE INDEX IF NOT EXISTS idx_events_tenant_created ON product_events(tenant_hash, created_at);

CREATE TABLE IF NOT EXISTS rate_limits (
  tenant_id TEXT NOT NULL,
  bucket_key TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, bucket_key)
);
