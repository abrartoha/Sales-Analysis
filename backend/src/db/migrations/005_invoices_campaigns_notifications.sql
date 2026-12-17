-- Supplier invoices, marketing campaigns and in-app notifications.

-- ═══════════════════ SUPPLIER INVOICES ═══════════════════

-- A bill from a supplier. "Overdue" is not stored: it is simply an unpaid
-- invoice whose due date has passed, so it is derived when read.
CREATE TABLE invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number VARCHAR(40) NOT NULL,
  supplier VARCHAR(200) NOT NULL,
  description VARCHAR(500),
  -- Expense classification used when the payment is posted to the ledger.
  category VARCHAR(50) NOT NULL DEFAULT 'cogs',
  subcategory VARCHAR(50) NOT NULL DEFAULT 'food-ingredients',
  amount NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  gst_included BOOLEAN NOT NULL DEFAULT TRUE,
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'void')),
  paid_on DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (due_date >= issue_date),
  CHECK ((status = 'paid') = (paid_on IS NOT NULL))
);

CREATE UNIQUE INDEX idx_invoices_supplier_number ON invoices (lower(supplier), lower(invoice_number));
CREATE INDEX idx_invoices_status_due ON invoices (status, due_date);
CREATE INDEX idx_invoices_issue_date ON invoices (issue_date DESC);

CREATE TRIGGER trg_invoices_updated BEFORE UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE SEQUENCE IF NOT EXISTS invoice_reference_seq START 1;

-- ═══════════════════ MARKETING CAMPAIGNS ═══════════════════

-- Reach figures (impressions, clicks, spend) are entered from the ad platform.
-- Conversions and revenue are measured: they are the orders that used the
-- campaign's promo code while it ran.
CREATE TABLE campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(200) NOT NULL,
  platform VARCHAR(30) NOT NULL
    CHECK (platform IN ('Instagram', 'Facebook', 'TikTok', 'Google', 'Email', 'SMS', 'In-store', 'Other')),
  objective VARCHAR(300),
  status VARCHAR(12) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'paused', 'completed')),
  start_date DATE NOT NULL,
  end_date DATE,
  budget NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (budget >= 0),
  spent NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (spent >= 0),
  impressions INTEGER NOT NULL DEFAULT 0 CHECK (impressions >= 0),
  clicks INTEGER NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  promo_code VARCHAR(40),
  discount_percent NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 100),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE UNIQUE INDEX idx_campaigns_promo_code ON campaigns (upper(promo_code)) WHERE promo_code IS NOT NULL;
CREATE INDEX idx_campaigns_status ON campaigns (status);

CREATE TRIGGER trg_campaigns_updated BEFORE UPDATE ON campaigns
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ═══════════════════ NOTIFICATIONS ═══════════════════

-- `dedupe_key` identifies the condition (e.g. "stock:<item>:critical:<date>")
-- so the alert engine can run repeatedly without raising the same alert twice.
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type VARCHAR(30) NOT NULL,
  severity VARCHAR(10) NOT NULL DEFAULT 'info'
    CHECK (severity IN ('info', 'success', 'warning', 'critical')),
  title VARCHAR(200) NOT NULL,
  message VARCHAR(500) NOT NULL,
  link VARCHAR(200),
  dedupe_key VARCHAR(200) NOT NULL UNIQUE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_created ON notifications (created_at DESC);
CREATE INDEX idx_notifications_unread ON notifications (created_at DESC) WHERE read_at IS NULL;
