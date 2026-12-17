-- Stock on hand, reorder levels and unit costs cannot be negative. The API has
-- always refused such values; these constraints make the database refuse them
-- too, whatever writes to it.

-- Impossible values left by older versions are brought to zero first so the
-- constraints can be added.
UPDATE inventory_items SET current_stock = 0 WHERE current_stock < 0;
UPDATE inventory_items SET min_stock = 0 WHERE min_stock < 0;
UPDATE inventory_items SET cost_per_unit = 0 WHERE cost_per_unit < 0;

ALTER TABLE inventory_items
  DROP CONSTRAINT IF EXISTS inventory_items_current_stock_check,
  DROP CONSTRAINT IF EXISTS inventory_items_min_stock_check,
  DROP CONSTRAINT IF EXISTS inventory_items_cost_per_unit_check;

ALTER TABLE inventory_items
  ADD CONSTRAINT inventory_items_current_stock_check CHECK (current_stock >= 0),
  ADD CONSTRAINT inventory_items_min_stock_check CHECK (min_stock >= 0),
  ADD CONSTRAINT inventory_items_cost_per_unit_check CHECK (cost_per_unit >= 0);
