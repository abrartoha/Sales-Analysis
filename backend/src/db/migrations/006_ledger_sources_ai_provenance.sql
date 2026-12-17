-- Ledger provenance, AI suggestion provenance, and new default settings.

-- ═══════════════════ LEDGER PROVENANCE ═══════════════════

-- Most income is not typed in by hand: each trading day's sales are posted to
-- the ledger from the orders table. `source` says where an entry came from and
-- `source_ref` makes that posting idempotent (re-posting a day updates the
-- same rows instead of adding new ones).
ALTER TABLE finance_entries
  ADD COLUMN IF NOT EXISTS source VARCHAR(12) NOT NULL DEFAULT 'manual'
    CHECK (source IN ('manual', 'pos', 'invoice', 'payroll')),
  ADD COLUMN IF NOT EXISTS source_ref VARCHAR(160);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fin_source_ref
  ON finance_entries (source, source_ref) WHERE source_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_active_date ON finance_entries (date, type) WHERE active;

-- ═══════════════════ AI PROVENANCE ═══════════════════

-- Suggestions are written by the language model when an API key is configured
-- and by the built-in playbook otherwise. Record which, so the UI can say so.
ALTER TABLE ai_suggestions
  ADD COLUMN IF NOT EXISTS generated_by VARCHAR(10) NOT NULL DEFAULT 'ai'
    CHECK (generated_by IN ('ai', 'rules'));

CREATE INDEX IF NOT EXISTS idx_ai_triggers_unresolved ON ai_triggers (trigger_type, detected_at DESC) WHERE NOT resolved;

-- ═══════════════════ SETTINGS ═══════════════════

INSERT INTO settings (key, value) VALUES
  ('weeklyReport', '{"enabled": false, "recipients": [], "weekday": 1, "hour": 7}')
ON CONFLICT (key) DO NOTHING;
