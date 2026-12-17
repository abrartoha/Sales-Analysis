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

-- A table made by hand may be missing columns, defaults, NOT NULLs or checks.
-- Bring it up to the shape above before anything else depends on it. On a new
-- database every statement in this block finds nothing to do.
ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS email VARCHAR(320),
  ADD COLUMN IF NOT EXISTS phone VARCHAR(30),
  ADD COLUMN IF NOT EXISTS visits INTEGER,
  ADD COLUMN IF NOT EXISTS total_spent NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS last_visit DATE,
  ADD COLUMN IF NOT EXISTS segment VARCHAR(20),
  ADD COLUMN IF NOT EXISTS favorite VARCHAR(200),
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS active BOOLEAN,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

UPDATE customers SET
  visits = GREATEST(COALESCE(visits, 0), 0),
  total_spent = GREATEST(COALESCE(total_spent, 0), 0),
  segment = CASE WHEN segment IN ('VIP', 'Regular', 'Normal', 'Low') THEN segment ELSE 'Normal' END,
  active = COALESCE(active, TRUE),
  created_at = COALESCE(created_at, NOW()),
  updated_at = COALESCE(updated_at, created_at, NOW())
WHERE visits IS NULL OR visits < 0
   OR total_spent IS NULL OR total_spent < 0
   OR segment IS NULL OR segment NOT IN ('VIP', 'Regular', 'Normal', 'Low')
   OR active IS NULL OR created_at IS NULL OR updated_at IS NULL;

ALTER TABLE customers
  ALTER COLUMN visits SET DEFAULT 0,
  ALTER COLUMN visits SET NOT NULL,
  ALTER COLUMN total_spent SET DEFAULT 0,
  ALTER COLUMN total_spent SET NOT NULL,
  ALTER COLUMN segment SET DEFAULT 'Normal',
  ALTER COLUMN segment SET NOT NULL,
  ALTER COLUMN active SET DEFAULT TRUE,
  ALTER COLUMN active SET NOT NULL,
  ALTER COLUMN created_at SET DEFAULT NOW(),
  ALTER COLUMN created_at SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT NOW(),
  ALTER COLUMN updated_at SET NOT NULL;

ALTER TABLE customers
  DROP CONSTRAINT IF EXISTS customers_visits_check,
  DROP CONSTRAINT IF EXISTS customers_total_spent_check,
  DROP CONSTRAINT IF EXISTS customers_segment_check;
ALTER TABLE customers
  ADD CONSTRAINT customers_visits_check CHECK (visits >= 0),
  ADD CONSTRAINT customers_total_spent_check CHECK (total_spent >= 0),
  ADD CONSTRAINT customers_segment_check CHECK (segment IN ('VIP', 'Regular', 'Normal', 'Low'));

ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN NOT NULL DEFAULT TRUE;

-- Customers who were already on file joined when their record was created,
-- not on the day this migration ran.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'customers' AND column_name = 'joined_on'
  ) THEN
    ALTER TABLE customers ADD COLUMN joined_on DATE;
    UPDATE customers SET joined_on = created_at::date;
    ALTER TABLE customers
      ALTER COLUMN joined_on SET DEFAULT CURRENT_DATE,
      ALTER COLUMN joined_on SET NOT NULL;
  END IF;
END $$;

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

-- The same for a visits table made by hand. A visit with no customer cannot be
-- shown anywhere, so it is not kept.
ALTER TABLE customer_visits
  ADD COLUMN IF NOT EXISTS amount_spent NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS notes TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ;

DELETE FROM customer_visits WHERE customer_id IS NULL;
UPDATE customer_visits SET
  amount_spent = GREATEST(COALESCE(amount_spent, 0), 0),
  created_at = COALESCE(created_at, NOW())
WHERE amount_spent IS NULL OR amount_spent < 0 OR created_at IS NULL;

ALTER TABLE customer_visits
  ALTER COLUMN customer_id SET NOT NULL,
  ALTER COLUMN amount_spent SET DEFAULT 0,
  ALTER COLUMN amount_spent SET NOT NULL,
  ALTER COLUMN created_at SET DEFAULT NOW(),
  ALTER COLUMN created_at SET NOT NULL;

ALTER TABLE customer_visits
  DROP CONSTRAINT IF EXISTS customer_visits_amount_spent_check,
  DROP CONSTRAINT IF EXISTS customer_visits_customer_id_fkey;
ALTER TABLE customer_visits
  ADD CONSTRAINT customer_visits_amount_spent_check CHECK (amount_spent >= 0),
  ADD CONSTRAINT customer_visits_customer_id_fkey
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_customer_visits_customer ON customer_visits (customer_id, visit_date DESC);
CREATE INDEX IF NOT EXISTS idx_customer_visits_date ON customer_visits (visit_date);

DROP TRIGGER IF EXISTS trg_customers_updated ON customers;
CREATE TRIGGER trg_customers_updated BEFORE UPDATE ON customers
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
