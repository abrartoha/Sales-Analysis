-- Rows of the kind the first version could leave behind. Deliberately awkward:
-- each group exercises something the current schema no longer allows.

-- Customers lived in two tables made by hand, with no NOT NULLs, defaults on
-- only some columns, and none of the later columns.
CREATE TABLE customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(200) NOT NULL,
  email VARCHAR(320),
  phone VARCHAR(30),
  visits INTEGER DEFAULT 0,
  total_spent NUMERIC(12,2) DEFAULT 0,
  last_visit DATE,
  segment VARCHAR(20) DEFAULT 'Normal',
  favorite VARCHAR(200),
  notes TEXT,
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE customer_visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES customers(id),
  visit_date DATE NOT NULL,
  amount_spent NUMERIC(10,2) DEFAULT 0,
  notes TEXT
);

INSERT INTO customers (id, name, email, phone, visits, total_spent, last_visit, segment, favorite, created_at) VALUES
  ('dddddddd-0000-4000-8000-000000000001', 'Legacy Regular', 'regular@example.com', '0491 570 006', 12, 164.50, '2026-06-09', 'Regular', 'Flat White', '2026-03-02 12:00+00'),
  ('dddddddd-0000-4000-8000-000000000002', 'No Details', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  ('dddddddd-0000-4000-8000-000000000003', 'Odd Values', NULL, NULL, -3, -20.00, NULL, 'Platinum', NULL, '2026-04-01 12:00+00');
INSERT INTO customer_visits (customer_id, visit_date, amount_spent) VALUES
  ('dddddddd-0000-4000-8000-000000000001', '2026-06-09', 14.50),
  ('dddddddd-0000-4000-8000-000000000001', '2026-06-02', NULL),
  (NULL, '2026-06-03', 9.00);

-- Branch was free text: one spelt two ways, one the current version never had.
INSERT INTO staff (id, name, email, phone, role, employment_type, base_hourly_rate, start_date, tfn_last_four, branch, active) VALUES
  ('11111111-1111-4111-8111-111111111111', 'Old Barista', 'old.barista@example.com', '0491 570 156', 'barista', 'casual', 18.50, '2025-01-10', '1234', 'CBD', TRUE),
  ('22222222-2222-4222-8222-222222222222', 'Richmond Manager', 'manager@example.com', NULL, 'manager', 'full-time', 38.00, NULL, NULL, 'Richmond', TRUE),
  ('33333333-3333-4333-8333-333333333333', 'Gone Cleaner', 'gone@example.com', NULL, 'cleaner', 'part-time', 0, NULL, NULL, 'cbd ', FALSE);

-- Two rosters for the same branch and week, the same person rostered twice on
-- one day, and a shift that ends before it starts with a negative break.
INSERT INTO rosters (id, week_start_date, week_end_date, branch, status, note, created_at) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', '2026-06-08', '2026-06-14', 'CBD', 'sent', 'first', '2026-06-01 09:00+10'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '2026-06-08', '2026-06-14', 'CBD', 'draft', 'second', '2026-06-02 09:00+10'),
  ('aaaaaaaa-0000-4000-8000-000000000003', '2026-06-15', '2026-06-21', 'Richmond', 'published', NULL, '2026-06-03 09:00+10');
INSERT INTO roster_shifts (roster_id, staff_id, staff_name, date, start_time, end_time, break_minutes, created_at) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Old Barista', '2026-06-09', '07:00', '15:00', 30, '2026-06-01 09:05+10'),
  ('aaaaaaaa-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Old Barista', '2026-06-09', '16:00', '18:00', 0, '2026-06-01 09:06+10'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'Old Barista', '2026-06-09', '09:00', '12:00', 0, '2026-06-02 09:05+10'),
  ('aaaaaaaa-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'Richmond Manager', '2026-06-10', '15:00', '09:00', -15, '2026-06-02 09:06+10'),
  ('aaaaaaaa-0000-4000-8000-000000000003', '33333333-3333-4333-8333-333333333333', 'Gone Cleaner', '2026-06-16', '06:00', '10:00', 0, '2026-06-03 09:05+10');

-- Stock that went below zero, with a negative reorder level and cost.
INSERT INTO inventory_items (id, name, unit, category, current_stock, min_stock, cost_per_unit, supplier) VALUES
  ('bbbbbbbb-0000-4000-8000-000000000001', 'Mystery Syrup', 'bottle', 'weird-category', -4.5, -1, -2.00, NULL),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'Coffee Beans', 'kg', 'coffee', 12, 5, 28.50, 'Roaster');
INSERT INTO inventory_transactions (item_id, item_name, type, quantity, unit, previous_stock, new_stock, cost_per_unit, total_cost, reason, date) VALUES
  ('bbbbbbbb-0000-4000-8000-000000000001', 'Mystery Syrup', 'stock-out', 6, 'bottle', 1.5, -4.5, 2, 12, 'gave it away', '2026-06-01'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'Coffee Beans', 'stock-in', 12, 'kg', 0, 12, 28.50, 342, NULL, '2026-05-20');

-- The ledger was typed in by hand, including a category that never existed.
INSERT INTO finance_entries (type, category, subcategory, description, amount, date, frequency) VALUES
  ('income', 'sales-revenue', 'dine-in', 'Daily takings', 1830.40, '2026-06-10', 'daily'),
  ('income', 'made-up-category', 'whatever', NULL, 100, '2026-06-11', 'one-time'),
  ('expense', 'rent-occupancy', 'rent-lease', 'Rent', 4200, '2026-06-01', 'monthly'),
  ('expense', 'cogs', 'coffee-beans-tea', 'Beans', 640.25, '2026-06-05', 'weekly');

-- Availability links were stored as the token itself, and the same person
-- could be asked about the same week any number of times.
INSERT INTO availability_requests (staff_id, staff_name, staff_email, requested_week, week_end_date, token, token_expiry, status, availability, created_at) VALUES
  ('11111111-1111-4111-8111-111111111111', 'Old Barista', 'old.barista@example.com', '2026-06-22', '2026-06-28', 'plain-token-one', '2026-06-20 09:00+10', 'pending', NULL, '2026-06-12 09:00+10'),
  ('11111111-1111-4111-8111-111111111111', 'Old Barista', 'old.barista@example.com', '2026-06-22', '2026-06-28', 'plain-token-two', '2026-06-20 09:00+10', 'submitted', '{"monday": {"available": true}}', '2026-06-12 10:00+10'),
  ('11111111-1111-4111-8111-111111111111', 'Old Barista', 'old.barista@example.com', '2026-06-22', '2026-06-28', 'plain-token-three', '2026-06-20 09:00+10', 'pending', NULL, '2026-06-12 11:00+10'),
  ('22222222-2222-4222-8222-222222222222', 'Richmond Manager', 'manager@example.com', '2026-06-22', '2026-06-28', 'plain-token-four', '2026-06-20 09:00+10', 'pending', NULL, '2026-06-12 09:00+10'),
  ('22222222-2222-4222-8222-222222222222', 'Richmond Manager', 'manager@example.com', '2026-06-22', '2026-06-28', 'plain-token-five', '2026-06-20 09:00+10', 'pending', NULL, '2026-06-13 09:00+10'),
  ('22222222-2222-4222-8222-222222222222', 'Richmond Manager', 'manager@example.com', '2026-06-15', '2026-06-21', 'plain-token-six', '2026-06-13 09:00+10', 'expired', NULL, '2026-06-05 09:00+10');
INSERT INTO availability_submissions (staff_id, staff_name, type, date_from, date_to, reason, status) VALUES
  ('11111111-1111-4111-8111-111111111111', 'Old Barista', 'unavailable', '2026-06-24', '2026-06-26', 'personal', 'pending'),
  ('22222222-2222-4222-8222-222222222222', 'Richmond Manager', 'available', '2026-06-28', '2026-06-28', NULL, 'approved');

-- Insight tables, two of which no longer exist.
INSERT INTO ai_triggers (id, trigger_type, severity, title, details) VALUES
  ('cccccccc-0000-4000-8000-000000000001', 'inventory_alert', 'high', '1 item low', '{"items": []}');
INSERT INTO ai_suggestions (trigger_id, suggestion_type, title, description, status) VALUES
  ('cccccccc-0000-4000-8000-000000000001', 'reorder', 'Reorder syrup', 'Old suggestion', 'pending');
INSERT INTO ai_hourly_snapshots (hour, day_of_week, date, total_sales, total_orders) VALUES (9, 2, '2026-06-09', 420, 38);
INSERT INTO ai_historical_averages (day_of_week, hour, avg_sales, avg_orders, sample_count) VALUES (2, 9, 400, 36, 4);
