-- Direct-to-PO anonymized user feedback channel (/feedback)
-- Stores tenant_id solely so 1-click /delete_me wipes feedback too;
-- admin/PO queries expose only anonymized tenant_hash prefix (zero PII, zero raw photos).

CREATE TABLE IF NOT EXISTS user_feedback (
  feedback_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  tenant_hash TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_feedback_created ON user_feedback(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_feedback_tenant ON user_feedback(tenant_id);
