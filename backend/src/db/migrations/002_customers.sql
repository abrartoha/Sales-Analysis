-- Customers and their visit history.
--
-- Written defensively (IF NOT EXISTS) because early development databases
-- created these two tables by hand before migrations existed.

CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(200) NOT NULL,
  email VARCHAR(320),
  phone VARCHAR(30),
  visits INTEGER NOT NULL DEFAULT 0 CHECK (visits >= 0),
  total_spent NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total_spent >= 0),
  last_visit DATE,
  segment VARCHAR(20) NOT NULL DEFAULT 'Normal'
    CHECK (segment IN ('VIP', 'Regular', 'Normal', 'Low')),
  favorite VARCHAR(200),
  notes TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS joined_on DATE NOT NULL DEFAULT CURRENT_DATE;

CREATE INDEX IF NOT EXISTS idx_customers_segment ON customers (segment) WHERE active;
CREATE INDEX IF NOT EXISTS idx_customers_last_visit ON customers (last_visit) WHERE active;
CREATE INDEX IF NOT EXISTS idx_customers_joined ON customers (joined_on);
CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_email_active
  ON customers (lower(email)) WHERE active AND email IS NOT NULL;

CREATE TABLE IF NOT EXISTS customer_visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  visit_date DATE NOT NULL,
  amount_spent NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (amount_spent >= 0),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_visits_customer ON customer_visits (customer_id, visit_date DESC);
CREATE INDEX IF NOT EXISTS idx_customer_visits_date ON customer_visits (visit_date);

DROP TRIGGER IF EXISTS trg_customers_updated ON customers;
CREATE TRIGGER trg_customers_updated BEFORE UPDATE ON customers
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
