-- Branches, the product catalogue, and point-of-sale orders.

-- ═══════════════════ BRANCHES ═══════════════════

-- `code` is the short label already stored on staff.branch and rosters.branch.
CREATE TABLE branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  address VARCHAR(200),
  suburb VARCHAR(80),
  state VARCHAR(10) NOT NULL DEFAULT 'VIC',
  postcode VARCHAR(10),
  phone VARCHAR(30),
  opened_on DATE,
  seats INTEGER CHECK (seats IS NULL OR seats >= 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_branches_updated BEFORE UPDATE ON branches
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- One roster per branch per week.
CREATE UNIQUE INDEX IF NOT EXISTS idx_rosters_week_branch_unique ON rosters (week_start_date, branch);

-- ═══════════════════ PRODUCTS ═══════════════════

CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  category VARCHAR(40) NOT NULL
    CHECK (category IN ('Coffee', 'Specialty', 'Cold Drinks', 'Pastry', 'Food', 'Retail')),
  -- Shelf price as the customer pays it (GST-inclusive unless gst_free).
  price NUMERIC(8,2) NOT NULL CHECK (price >= 0),
  -- Ingredient and packaging cost per unit sold.
  cost NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  -- e.g. retail coffee beans, which the ATO treats as GST-free.
  gst_free BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX idx_products_name_active ON products (lower(name)) WHERE active;
CREATE INDEX idx_products_category ON products (category);

CREATE TRIGGER trg_products_updated BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ═══════════════════ ORDERS ═══════════════════

-- `business_date` and `business_hour` are the trading day and hour in the
-- cafe's own time zone, stored at write time so reports group by them
-- directly instead of converting `ordered_at` on every query.
CREATE TABLE orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number VARCHAR(30) NOT NULL UNIQUE,
  branch_id UUID NOT NULL REFERENCES branches(id),
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  ordered_at TIMESTAMPTZ NOT NULL,
  business_date DATE NOT NULL,
  business_hour SMALLINT NOT NULL CHECK (business_hour BETWEEN 0 AND 23),
  channel VARCHAR(20) NOT NULL
    CHECK (channel IN ('in-store', 'takeaway', 'online', 'uber-eats', 'doordash', 'menulog')),
  payment_method VARCHAR(20) NOT NULL
    CHECK (payment_method IN ('card', 'mobile-wallet', 'cash', 'gift-card')),
  status VARCHAR(12) NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'refunded')),
  item_count INTEGER NOT NULL CHECK (item_count > 0),
  subtotal NUMERIC(10,2) NOT NULL CHECK (subtotal >= 0),
  discount_total NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (discount_total >= 0),
  surcharge_total NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (surcharge_total >= 0),
  total NUMERIC(10,2) NOT NULL CHECK (total >= 0),
  gst_total NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (gst_total >= 0),
  cost_total NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (cost_total >= 0),
  promo_code VARCHAR(40),
  source VARCHAR(12) NOT NULL DEFAULT 'pos' CHECK (source IN ('pos', 'manual', 'import')),
  notes VARCHAR(300),
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  refunded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_orders_business_date ON orders (business_date);
CREATE INDEX idx_orders_branch_date ON orders (branch_id, business_date);
CREATE INDEX idx_orders_ordered_at ON orders (ordered_at DESC);
CREATE INDEX idx_orders_customer ON orders (customer_id, business_date DESC) WHERE customer_id IS NOT NULL;
CREATE INDEX idx_orders_promo ON orders (promo_code) WHERE promo_code IS NOT NULL;

-- Line items keep their own copy of the name, category, price and cost so
-- history stays correct after a product is repriced, renamed or retired.
CREATE TABLE order_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  product_name VARCHAR(200) NOT NULL,
  category VARCHAR(40) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(8,2) NOT NULL CHECK (unit_price >= 0),
  unit_cost NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  line_total NUMERIC(10,2) NOT NULL CHECK (line_total >= 0),
  gst_free BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX idx_order_items_order ON order_items (order_id);
CREATE INDEX idx_order_items_product ON order_items (product_id);

-- A customer visit can now point at the sale that produced it.
ALTER TABLE customer_visits
  ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES orders(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_customer_visits_order ON customer_visits (order_id) WHERE order_id IS NOT NULL;

ALTER TABLE customers
  ADD COLUMN IF NOT EXISTS home_branch_id UUID REFERENCES branches(id) ON DELETE SET NULL;

-- Human-friendly order numbers for sales keyed in by hand.
CREATE SEQUENCE IF NOT EXISTS manual_order_number_seq START 1;
