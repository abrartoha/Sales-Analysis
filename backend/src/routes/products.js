/**
 * Product catalogue, with each product's sales performance for a period.
 *
 *   GET    /api/products?from=&to=     catalogue + units, revenue, margin, trend
 *   GET    /api/products/categories
 *   POST   /api/products
 *   PUT    /api/products/:id
 *   DELETE /api/products/:id           retire (history is kept)
 */
import { Router } from "express";
import { z } from "zod";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import {
  dateRangeQuery,
  resolveRange,
  idParams,
  money,
  optionalText,
  requiredText,
  validate,
} from "../middleware/validate.js";
import { comparisonRange } from "../services/salesAnalytics.js";
import { conflict, notFound } from "../utils/httpError.js";
import { percentChange, percentOf, round2 } from "../utils/money.js";

const router = Router();
router.use(requireAuth);

export const PRODUCT_CATEGORIES = ["Coffee", "Specialty", "Cold Drinks", "Pastry", "Food", "Retail"];

const productBody = z.object({
  name: requiredText(200, "name"),
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,40}$/, "sku may contain letters, digits and hyphens only")
    .optional(),
  category: z.enum(PRODUCT_CATEGORIES, `category must be one of: ${PRODUCT_CATEGORIES.join(", ")}`),
  price: money,
  cost: money.default(0),
  gstFree: z.boolean().default(false),
  description: optionalText(1000),
});

function mapProduct(row) {
  const netPrice = row.gst_free ? row.price : row.price / 1.1;
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    category: row.category,
    price: row.price,
    cost: row.cost,
    gstFree: row.gst_free,
    description: row.description || "",
    marginPct: percentOf(netPrice - row.cost, netPrice),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Derive a SKU such as `COF-FLAT-WHITE` when the caller does not supply one. */
async function nextSku(name, category) {
  const base = `${category.slice(0, 3)}-${name}`
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 34);
  const { rows } = await query("SELECT sku FROM products WHERE sku = $1 OR sku LIKE $2", [base, `${base}-%`]);
  if (!rows.length) return base;
  return `${base}-${rows.length + 1}`;
}

async function assertNameFree(name, exceptId = null) {
  const { rows } = await query(
    "SELECT 1 FROM products WHERE lower(name) = lower($1) AND active AND ($2::uuid IS NULL OR id <> $2)",
    [name, exceptId],
  );
  if (rows.length) throw conflict("A product with this name already exists.");
}

router.get("/categories", (_req, res) => {
  res.json(PRODUCT_CATEGORIES);
});

router.get("/", validate({ query: dateRangeQuery }), async (req, res) => {
  const range = resolveRange(req.valid.query);
  const previous = comparisonRange(range);

  const { rows } = await query(
    `WITH sales AS (
       SELECT oi.product_id,
              SUM(oi.quantity) FILTER (WHERE o.business_date BETWEEN $1 AND $2)::int AS units,
              SUM(oi.line_total * o.total / NULLIF(o.subtotal, 0))
                FILTER (WHERE o.business_date BETWEEN $1 AND $2)::float8 AS revenue,
              SUM((oi.line_total * o.total / NULLIF(o.subtotal, 0)) / (CASE WHEN oi.gst_free THEN 1 ELSE 1.1 END)
                  - oi.unit_cost * oi.quantity)
                FILTER (WHERE o.business_date BETWEEN $1 AND $2)::float8 AS profit,
              SUM(oi.quantity) FILTER (
                WHERE o.business_date BETWEEN $3 AND $4 AND ($5::timestamptz IS NULL OR o.ordered_at <= $5)
              )::int AS previous_units
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE o.status = 'completed' AND o.business_date BETWEEN $3 AND $2
       GROUP BY oi.product_id
     )
     SELECT p.*, COALESCE(s.units, 0) AS units, COALESCE(s.revenue, 0) AS revenue,
            COALESCE(s.profit, 0) AS profit, COALESCE(s.previous_units, 0) AS previous_units
     FROM products p LEFT JOIN sales s ON s.product_id = p.id
     WHERE p.active
     ORDER BY revenue DESC, p.name`,
    [range.from, range.to, previous.from, previous.to, previous.until],
  );

  res.json({
    range,
    previousRange: { from: previous.from, to: previous.to },
    products: rows.map((row) => {
      const change = percentChange(row.units, row.previous_units);
      return {
        ...mapProduct(row),
        sold: row.units,
        revenue: round2(row.revenue),
        profit: round2(row.profit),
        unitsChangePct: change,
        trend:
          change === null
            ? row.units > 0
              ? "up"
              : "stable"
            : change > 5
              ? "up"
              : change < -5
                ? "down"
                : "stable",
      };
    }),
  });
});

router.post("/", validate({ body: productBody }), async (req, res) => {
  const body = req.valid.body;
  await assertNameFree(body.name);
  const { rows } = await query(
    `INSERT INTO products (sku, name, category, price, cost, gst_free, description)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [
      body.sku ?? (await nextSku(body.name, body.category)),
      body.name,
      body.category,
      body.price,
      body.cost,
      body.gstFree,
      body.description,
    ],
  );
  res.status(201).json(mapProduct(rows[0]));
});

router.put(
  "/:id",
  validate({ params: idParams, body: productBody.omit({ sku: true }) }),
  async (req, res) => {
    const { id } = req.valid.params;
    const body = req.valid.body;
    await assertNameFree(body.name, id);
    // Past orders keep the price and cost they were sold at; only future sales change.
    const { rows } = await query(
      `UPDATE products SET name = $2, category = $3, price = $4, cost = $5, gst_free = $6, description = $7
     WHERE id = $1 AND active RETURNING *`,
      [id, body.name, body.category, body.price, body.cost, body.gstFree, body.description],
    );
    if (!rows.length) throw notFound("Product not found.");
    res.json(mapProduct(rows[0]));
  },
);

router.delete("/:id", validate({ params: idParams }), async (req, res) => {
  const result = await query("UPDATE products SET active = FALSE WHERE id = $1 AND active", [
    req.valid.params.id,
  ]);
  if (!result.rowCount) throw notFound("Product not found.");
  res.json({ success: true });
});

export default router;
