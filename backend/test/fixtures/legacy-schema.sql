-- The schema of the first version of InsightBrew, exactly as its schema.sql
-- created it. Kept only so the upgrade test can rebuild a database of that
-- vintage; the application itself never reads this file.

-- InsightBrew PostgreSQL Schema
-- Run: psql -d insightbrew -f schema.sql

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ═══════════════════ USERS (admin accounts) ═══════════════════

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(200) NOT NULL,
  email VARCHAR(320) NOT NULL UNIQUE,
  password_hash VARCHAR(200) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'admin' CHECK (role IN ('admin', 'user')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ═══════════════════ STAFF ═══════════════════

CREATE TABLE staff (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(200) NOT NULL,
  email VARCHAR(320) NOT NULL UNIQUE,
  phone VARCHAR(30),
  role VARCHAR(30) NOT NULL DEFAULT 'barista'
    CHECK (role IN ('barista','senior-barista','cashier','kitchen','supervisor','manager','cleaner')),
  employment_type VARCHAR(20) NOT NULL DEFAULT 'casual'
    CHECK (employment_type IN ('full-time','part-time','casual')),
  base_hourly_rate NUMERIC(8,2) NOT NULL CHECK (base_hourly_rate >= 0),
  start_date DATE,
  tfn_last_four VARCHAR(4),
  emergency_contact_name VARCHAR(200),
  emergency_contact_phone VARCHAR(30),
  notes TEXT,
  branch VARCHAR(100) NOT NULL DEFAULT 'CBD',
  password_hash VARCHAR(200),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  deactivated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_staff_active ON staff (active) WHERE active = TRUE;
CREATE INDEX idx_staff_email ON staff (email);
CREATE INDEX idx_staff_branch ON staff (branch);

-- ═══════════════════ ROSTERS ═══════════════════

CREATE TABLE rosters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start_date DATE NOT NULL,
  week_end_date DATE NOT NULL,
  branch VARCHAR(100) NOT NULL DEFAULT 'CBD',
  status VARCHAR(20) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','published','sent')),
  note TEXT,
  sent_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_rosters_week ON rosters (week_start_date, branch);

CREATE TABLE roster_shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  roster_id UUID NOT NULL REFERENCES rosters(id) ON DELETE CASCADE,
  staff_id UUID NOT NULL REFERENCES staff(id),
  staff_name VARCHAR(200) NOT NULL,
  date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  break_minutes INTEGER NOT NULL DEFAULT 0,
  is_public_holiday BOOLEAN NOT NULL DEFAULT FALSE,
  holiday_name VARCHAR(200),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_shifts_roster ON roster_shifts (roster_id);
CREATE INDEX idx_shifts_staff ON roster_shifts (staff_id);
CREATE INDEX idx_shifts_date ON roster_shifts (date);

-- ═══════════════════ INVENTORY ═══════════════════

CREATE TABLE inventory_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(200) NOT NULL,
  unit VARCHAR(20) NOT NULL,
  category VARCHAR(50) NOT NULL,
  current_stock NUMERIC(12,3) NOT NULL DEFAULT 0,
  min_stock NUMERIC(12,3) NOT NULL DEFAULT 0,
  cost_per_unit NUMERIC(10,2) NOT NULL DEFAULT 0,
  supplier VARCHAR(200),
  notes TEXT,
  last_stock_in DATE,
  last_stock_out DATE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_inv_name_active ON inventory_items (lower(name)) WHERE active = TRUE;
CREATE INDEX idx_inv_category ON inventory_items (category);

CREATE TABLE inventory_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID NOT NULL REFERENCES inventory_items(id),
  item_name VARCHAR(200) NOT NULL,
  type VARCHAR(10) NOT NULL CHECK (type IN ('stock-in', 'stock-out')),
  quantity NUMERIC(12,3) NOT NULL CHECK (quantity > 0),
  unit VARCHAR(20) NOT NULL,
  previous_stock NUMERIC(12,3) NOT NULL,
  new_stock NUMERIC(12,3) NOT NULL,
  cost_per_unit NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  reason VARCHAR(50),
  date DATE NOT NULL,
  notes TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_inv_txn_item ON inventory_transactions (item_id);
CREATE INDEX idx_inv_txn_date ON inventory_transactions (date);
CREATE INDEX idx_inv_txn_type ON inventory_transactions (type);

-- ═══════════════════ FINANCE ═══════════════════

CREATE TABLE finance_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type VARCHAR(10) NOT NULL CHECK (type IN ('income', 'expense')),
  category VARCHAR(50) NOT NULL,
  subcategory VARCHAR(50) NOT NULL,
  description VARCHAR(500),
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  date DATE NOT NULL,
  frequency VARCHAR(20) NOT NULL DEFAULT 'one-time'
    CHECK (frequency IN ('one-time','daily','weekly','fortnightly','monthly','quarterly','annually')),
  gst_included BOOLEAN NOT NULL DEFAULT TRUE,
  tax_deductible BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_fin_type ON finance_entries (type);
CREATE INDEX idx_fin_date ON finance_entries (date);
CREATE INDEX idx_fin_category ON finance_entries (category);

-- ═══════════════════ AVAILABILITY ═══════════════════

CREATE TABLE availability_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID NOT NULL REFERENCES staff(id),
  staff_name VARCHAR(200) NOT NULL,
  staff_email VARCHAR(320) NOT NULL,
  requested_week DATE NOT NULL,
  week_end_date DATE NOT NULL,
  token VARCHAR(128) NOT NULL UNIQUE,
  token_expiry TIMESTAMPTZ NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','submitted','expired','cancelled')),
  submitted_at TIMESTAMPTZ,
  availability JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_avail_req_token ON availability_requests (token);
CREATE INDEX idx_avail_req_staff ON availability_requests (staff_id);

CREATE TABLE availability_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id UUID NOT NULL REFERENCES staff(id),
  staff_name VARCHAR(200) NOT NULL,
  type VARCHAR(15) NOT NULL CHECK (type IN ('available', 'unavailable')),
  date_from DATE NOT NULL,
  date_to DATE NOT NULL,
  reason VARCHAR(30),
  notes TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','cancelled')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_avail_sub_staff ON availability_submissions (staff_id);
CREATE INDEX idx_avail_sub_status ON availability_submissions (status);

-- ═══════════════════ SETTINGS (key-value) ═══════════════════

CREATE TABLE settings (
  key VARCHAR(100) PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Insert defaults
INSERT INTO settings (key, value) VALUES
  ('surcharges', '{"enabled": true, "weekendRate": 10, "publicHolidayRate": 15, "disclosedOnMenu": true}'),
  ('deliveryPlatforms', '[
    {"id": "uber-eats", "name": "Uber Eats", "commissionRate": 30, "enabled": true, "monthlyOrders": 0, "monthlyRevenue": 0},
    {"id": "doordash", "name": "DoorDash", "commissionRate": 30, "enabled": true, "monthlyOrders": 0, "monthlyRevenue": 0},
    {"id": "menulog", "name": "Menulog", "commissionRate": 35, "enabled": true, "monthlyOrders": 0, "monthlyRevenue": 0}
  ]');

-- ═══════════════════ AI AGENT ═══════════════════

CREATE TABLE ai_triggers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_type VARCHAR(40) NOT NULL
    CHECK (trigger_type IN ('sales_drop','inventory_alert','dormant_customer','slow_period_prediction')),
  severity VARCHAR(10) NOT NULL DEFAULT 'medium'
    CHECK (severity IN ('low','medium','high','critical')),
  title VARCHAR(300) NOT NULL,
  details JSONB NOT NULL DEFAULT '{}',
  resolved BOOLEAN NOT NULL DEFAULT FALSE,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ai_triggers_type ON ai_triggers (trigger_type);
CREATE INDEX idx_ai_triggers_detected ON ai_triggers (detected_at DESC);

CREATE TABLE ai_suggestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_id UUID REFERENCES ai_triggers(id) ON DELETE SET NULL,
  suggestion_type VARCHAR(30) NOT NULL,
  title VARCHAR(300) NOT NULL,
  description TEXT,
  action_items JSONB DEFAULT '[]',
  reasoning TEXT,
  expected_impact VARCHAR(200),
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected','expired')),
  rejection_feedback TEXT,
  approved_at TIMESTAMPTZ,
  rejected_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ai_sugg_status ON ai_suggestions (status);
CREATE INDEX idx_ai_sugg_created ON ai_suggestions (created_at DESC);
CREATE INDEX idx_ai_sugg_expires ON ai_suggestions (expires_at);

CREATE TABLE ai_hourly_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  date DATE NOT NULL,
  total_sales NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_orders INTEGER NOT NULL DEFAULT 0,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (date, hour)
);

CREATE TABLE ai_historical_averages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  hour INTEGER NOT NULL CHECK (hour BETWEEN 0 AND 23),
  avg_sales NUMERIC(10,2) NOT NULL DEFAULT 0,
  avg_orders NUMERIC(10,2) NOT NULL DEFAULT 0,
  sample_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (day_of_week, hour)
);

-- ═══════════════════ UPDATED_AT TRIGGER ═══════════════════

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_staff_updated BEFORE UPDATE ON staff FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_rosters_updated BEFORE UPDATE ON rosters FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_inv_items_updated BEFORE UPDATE ON inventory_items FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_inv_txn_updated BEFORE UPDATE ON inventory_transactions FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_fin_entries_updated BEFORE UPDATE ON finance_entries FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_avail_req_updated BEFORE UPDATE ON availability_requests FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_avail_sub_updated BEFORE UPDATE ON availability_submissions FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_settings_updated BEFORE UPDATE ON settings FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_ai_sugg_updated BEFORE UPDATE ON ai_suggestions FOR EACH ROW EXECUTE FUNCTION update_updated_at();
