/**
 * The stockroom.
 *
 *   GET    /api/inventory/categories                 units, categories and movement reasons
 *   GET    /api/inventory/items?category=&status=&search=
 *   GET    /api/inventory/items/:id
 *   POST   /api/inventory/items
 *   PUT    /api/inventory/items/:id                  details only; stock changes through movements
 *   DELETE /api/inventory/items/:id
 *   GET    /api/inventory/transactions?itemId=&type=&reason=&from=&to=&limit=
 *   POST   /api/inventory/transactions               record a delivery or a usage
 *   DELETE /api/inventory/transactions/:id           reverse a movement
 *   GET    /api/inventory/summary
 *
 * A stock level is never set directly. Every change is a movement, written in
 * the same transaction that updates the level, so the history always explains
 * the number on the shelf.
 */
import { Router } from "express";
import { z } from "zod";
import {
  MOVEMENT_REASONS,
  STOCK_CATEGORIES,
  STOCK_CATEGORY_KEYS,
  STOCK_IN_REASONS,
  STOCK_OUT_REASONS,
  UNITS,
} from "../data/inventoryCatalog.js";
import { query, withTransaction } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import {
  dateString,
  idParams,
  money,
  optionalText,
  requiredText,
  uuid,
  validate,
} from "../middleware/validate.js";
import { today } from "../utils/dates.js";
import { badRequest, conflict, notFound } from "../utils/httpError.js";
import { round2 } from "../utils/money.js";

const router = Router();
router.use(requireAuth);

const STATUSES = ["out-of-stock", "critical", "low", "ok"];
const MOVEMENT_TYPES = ["stock-in", "stock-out"];
const DEFAULT_MOVEMENT_LIMIT = 500;

/** Quantities are kept to three decimal places (grams of a kilogram). */
const round3 = (value) => Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;
const quantity = z
  .number("must be a number")
  .finite()
  .min(0, "must not be negative")
  .max(1_000_000)
  .transform(round3);

const itemFields = {
  name: requiredText(200, "name"),
  unit: z.enum(UNITS, `unit must be one of: ${UNITS.join(", ")}`),
  category: z.enum(STOCK_CATEGORY_KEYS, "category is not a stock category"),
  minStock: quantity.default(0),
  costPerUnit: money.default(0),
  supplier: optionalText(200),
  notes: optionalText(500),
};
const newItem = z.object({ ...itemFields, currentStock: quantity.default(0) });

/** Only the fields sent are changed. The stock level is not one of them. */
const itemPatch = z.object({
  name: itemFields.name.optional(),
  unit: itemFields.unit.optional(),
  category: itemFields.category.optional(),
  minStock: quantity.optional(),
  costPerUnit: money.optional(),
  supplier: z.string().trim().max(200).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

const itemQuery = z.object({
  category: z.enum(STOCK_CATEGORY_KEYS).optional(),
  status: z.enum(STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
});

const movementBody = z
  .object({
    itemId: uuid,
    type: z.enum(MOVEMENT_TYPES, "type must be stock-in or stock-out"),
    quantity: quantity.refine((value) => value > 0, "quantity must be greater than zero"),
    date: dateString,
    reason: z
      .string()
      .trim()
      .max(50)
      .nullish()
      .transform((value) => value || null),
    costPerUnit: money.optional(),
    notes: optionalText(500),
  })
  .refine((body) => !body.reason || MOVEMENT_REASONS[body.type].includes(body.reason), {
    message: "reason is not valid for this kind of movement",
    path: ["reason"],
  });

const movementQuery = z
  .object({
    itemId: uuid.optional(),
    type: z.enum(MOVEMENT_TYPES).optional(),
    reason: z.string().trim().max(50).optional(),
    from: dateString.optional(),
    to: dateString.optional(),
    limit: z.coerce.number().int().min(1).max(2000).default(DEFAULT_MOVEMENT_LIMIT),
  })
  .refine((range) => !range.from || !range.to || range.from <= range.to, {
    message: "from must be on or before to",
    path: ["from"],
  });

function stockStatus(currentStock, minStock) {
  if (currentStock <= 0) return "out-of-stock";
  if (minStock > 0 && currentStock <= minStock * 0.5) return "critical";
  if (minStock > 0 && currentStock <= minStock) return "low";
  return "ok";
}

function mapItem(row) {
  return {
    id: row.id,
    name: row.name,
    unit: row.unit,
    category: row.category,
    currentStock: row.current_stock,
    minStock: row.min_stock,
    costPerUnit: row.cost_per_unit,
    supplier: row.supplier || "",
    notes: row.notes || "",
    status: stockStatus(row.current_stock, row.min_stock),
    lastStockIn: row.last_stock_in ?? null,
    lastStockOut: row.last_stock_out ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMovement(row) {
  return {
    id: row.id,
    itemId: row.item_id,
    itemName: row.item_name,
    type: row.type,
    quantity: row.quantity,
    unit: row.unit,
    previousStock: row.previous_stock,
    newStock: row.new_stock,
    costPerUnit: row.cost_per_unit,
    totalCost: row.total_cost,
    reason: row.reason || "",
    date: row.date,
    notes: row.notes || "",
    active: row.active,
    createdAt: row.created_at,
  };
}

async function assertNameFree(name, exceptId = null) {
  const { rows } = await query(
    "SELECT 1 FROM inventory_items WHERE lower(name) = lower($1) AND active AND ($2::uuid IS NULL OR id <> $2)",
    [name, exceptId],
  );
  if (rows.length) throw conflict("An item with this name already exists.");
}

/* ───────────────────────────── ITEMS ───────────────────────────── */

router.get("/categories", (_req, res) => {
  res.json({
    categories: STOCK_CATEGORIES,
    units: UNITS,
    stockInReasons: STOCK_IN_REASONS,
    stockOutReasons: STOCK_OUT_REASONS,
  });
});

router.get("/items", validate({ query: itemQuery }), async (req, res) => {
  const { category, status, search } = req.valid.query;
  const conditions = ["active"];
  const params = [];
  if (category) {
    params.push(category);
    conditions.push(`category = $${params.length}`);
  }
  if (search) {
    // Escape LIKE wildcards so the term is matched literally.
    params.push(`%${search.replace(/[\\%_]/g, "\\$&")}%`);
    conditions.push(`(name ILIKE $${params.length} OR supplier ILIKE $${params.length})`);
  }

  const { rows } = await query(
    `SELECT * FROM inventory_items WHERE ${conditions.join(" AND ")} ORDER BY name`,
    params,
  );
  const items = rows.map(mapItem);
  // Status is derived from two columns, so it is filtered after mapping.
  res.json(status ? items.filter((item) => item.status === status) : items);
});

router.get("/items/:id", validate({ params: idParams }), async (req, res) => {
  const { rows } = await query("SELECT * FROM inventory_items WHERE id = $1 AND active", [
    req.valid.params.id,
  ]);
  if (!rows.length) throw notFound("Item not found.");
  res.json(mapItem(rows[0]));
});

router.post("/items", validate({ body: newItem }), async (req, res) => {
  const body = req.valid.body;
  await assertNameFree(body.name);

  const item = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO inventory_items (name, unit, category, current_stock, min_stock, cost_per_unit, supplier, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [
        body.name,
        body.unit,
        body.category,
        body.currentStock,
        body.minStock,
        body.costPerUnit,
        body.supplier,
        body.notes,
      ],
    );
    // An opening balance is a movement like any other, so the history starts complete.
    if (body.currentStock > 0) {
      await client.query(
        `INSERT INTO inventory_transactions
           (item_id, item_name, type, quantity, unit, previous_stock, new_stock, cost_per_unit, total_cost, reason, date, notes)
         VALUES ($1, $2, 'stock-in', $3, $4, 0, $3, $5, $6, 'adjustment', $7, 'Opening balance')`,
        [
          rows[0].id,
          body.name,
          body.currentStock,
          body.unit,
          body.costPerUnit,
          round2(body.currentStock * body.costPerUnit),
          today(),
        ],
      );
    }
    return rows[0];
  });
  res.status(201).json(mapItem(item));
});

router.put("/items/:id", validate({ params: idParams, body: itemPatch }), async (req, res) => {
  const { id } = req.valid.params;
  const body = req.valid.body;
  if (body.name) await assertNameFree(body.name, id);

  const { rows } = await query(
    `UPDATE inventory_items SET
       name = COALESCE($2, name),
       unit = COALESCE($3, unit),
       category = COALESCE($4, category),
       min_stock = COALESCE($5, min_stock),
       cost_per_unit = COALESCE($6, cost_per_unit),
       supplier = CASE WHEN $7 THEN $8 ELSE supplier END,
       notes = CASE WHEN $9 THEN $10 ELSE notes END
     WHERE id = $1 AND active RETURNING *`,
    [
      id,
      body.name ?? null,
      body.unit ?? null,
      body.category ?? null,
      body.minStock ?? null,
      body.costPerUnit ?? null,
      body.supplier !== undefined,
      body.supplier || null,
      body.notes !== undefined,
      body.notes || null,
    ],
  );
  if (!rows.length) throw notFound("Item not found.");
  res.json(mapItem(rows[0]));
});

router.delete("/items/:id", validate({ params: idParams }), async (req, res) => {
  const result = await query("UPDATE inventory_items SET active = FALSE WHERE id = $1 AND active", [
    req.valid.params.id,
  ]);
  if (!result.rowCount) throw notFound("Item not found.");
  res.json({ success: true });
});

/* ───────────────────────────── MOVEMENTS ───────────────────────────── */

router.post("/transactions", validate({ body: movementBody }), async (req, res) => {
  const body = req.valid.body;
  if (body.date > today()) throw badRequest("date cannot be in the future.");

  const movement = await withTransaction(async (client) => {
    // Lock the item row so concurrent movements cannot both read the same stock level.
    const { rows: items } = await client.query(
      "SELECT * FROM inventory_items WHERE id = $1 AND active FOR UPDATE",
      [body.itemId],
    );
    if (!items.length) throw notFound("Item not found.");
    const item = items[0];

    const stockIn = body.type === "stock-in";
    if (!stockIn && body.quantity > item.current_stock) {
      throw badRequest(
        `Cannot take out ${body.quantity} ${item.unit}. Only ${item.current_stock} ${item.unit} available.`,
      );
    }
    const newStock = round3(item.current_stock + (stockIn ? body.quantity : -body.quantity));
    const costPerUnit = body.costPerUnit ?? item.cost_per_unit;

    const { rows } = await client.query(
      `INSERT INTO inventory_transactions
         (item_id, item_name, type, quantity, unit, previous_stock, new_stock, cost_per_unit, total_cost, reason, date, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
      [
        item.id,
        item.name,
        body.type,
        body.quantity,
        item.unit,
        item.current_stock,
        newStock,
        costPerUnit,
        round2(costPerUnit * body.quantity),
        body.reason,
        body.date,
        body.notes,
      ],
    );

    if (stockIn) {
      // A delivery priced differently from last time becomes the item's new unit cost.
      await client.query(
        `UPDATE inventory_items
         SET current_stock = $2, cost_per_unit = $3, last_stock_in = GREATEST(COALESCE(last_stock_in, $4), $4)
         WHERE id = $1`,
        [item.id, newStock, costPerUnit, body.date],
      );
    } else {
      await client.query(
        `UPDATE inventory_items
         SET current_stock = $2, last_stock_out = GREATEST(COALESCE(last_stock_out, $3), $3)
         WHERE id = $1`,
        [item.id, newStock, body.date],
      );
    }
    return rows[0];
  });

  res.status(201).json(mapMovement(movement));
});

router.get("/transactions", validate({ query: movementQuery }), async (req, res) => {
  const filters = req.valid.query;
  const conditions = ["active"];
  const params = [];
  const add = (value, condition) => {
    if (value === undefined) return;
    params.push(value);
    conditions.push(condition(`$${params.length}`));
  };
  add(filters.itemId, (p) => `item_id = ${p}`);
  add(filters.type, (p) => `type = ${p}`);
  add(filters.reason, (p) => `reason = ${p}`);
  add(filters.from, (p) => `date >= ${p}`);
  add(filters.to, (p) => `date <= ${p}`);
  params.push(filters.limit);

  const { rows } = await query(
    `SELECT * FROM inventory_transactions WHERE ${conditions.join(" AND ")}
     ORDER BY date DESC, created_at DESC, id LIMIT $${params.length}`,
    params,
  );
  res.json(rows.map(mapMovement));
});

router.delete("/transactions/:id", validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params;
  const newStock = await withTransaction(async (client) => {
    const { rows: movements } = await client.query(
      "SELECT * FROM inventory_transactions WHERE id = $1 AND active FOR UPDATE",
      [id],
    );
    if (!movements.length) throw notFound("Transaction not found.");
    const movement = movements[0];

    const { rows: items } = await client.query("SELECT * FROM inventory_items WHERE id = $1 FOR UPDATE", [
      movement.item_id,
    ]);
    if (!items.length) throw notFound("Related item not found.");

    // Reversing a movement applies the opposite change to the stock on hand.
    const delta = movement.type === "stock-in" ? -movement.quantity : movement.quantity;
    const reversed = round3(items[0].current_stock + delta);
    if (reversed < 0) {
      throw conflict("This delivery cannot be reversed: some of that stock has already been used.");
    }

    await client.query("UPDATE inventory_items SET current_stock = $2 WHERE id = $1", [
      movement.item_id,
      reversed,
    ]);
    await client.query("UPDATE inventory_transactions SET active = FALSE WHERE id = $1", [id]);
    return reversed;
  });

  res.json({ success: true, newStock });
});

/* ───────────────────────────── SUMMARY ───────────────────────────── */

router.get("/summary", async (_req, res) => {
  const [items, movements] = await Promise.all([
    query("SELECT current_stock, min_stock, cost_per_unit FROM inventory_items WHERE active"),
    query(
      `SELECT COALESCE(SUM(total_cost) FILTER (WHERE type = 'stock-in'), 0)::float8 AS stock_in,
              COALESCE(SUM(total_cost) FILTER (WHERE type = 'stock-out'), 0)::float8 AS stock_out,
              COUNT(*)::int AS count
       FROM inventory_transactions WHERE active AND date = $1`,
      [today()],
    ),
  ]);

  const statusCounts = Object.fromEntries(STATUSES.map((status) => [status, 0]));
  let totalValue = 0;
  for (const item of items.rows) {
    statusCounts[stockStatus(item.current_stock, item.min_stock)] += 1;
    totalValue += item.current_stock * item.cost_per_unit;
  }

  res.json({
    totalItems: items.rows.length,
    statusCounts,
    totalValue: round2(totalValue),
    today: {
      stockInValue: round2(movements.rows[0].stock_in),
      stockOutValue: round2(movements.rows[0].stock_out),
      transactions: movements.rows[0].count,
    },
  });
});

export default router;
