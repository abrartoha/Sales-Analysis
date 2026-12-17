/**
 * Customers (loyalty members).
 *
 *   GET    /api/customers?segment=&search=
 *   GET    /api/customers/stats        headline numbers and month-on-month growth
 *   GET    /api/customers/growth       new vs returning members by month
 *   GET    /api/customers/dormant      regulars who have stopped coming in
 *   GET    /api/customers/:id
 *   GET    /api/customers/:id/visits
 *   POST   /api/customers
 *   PUT    /api/customers/:id
 *   DELETE /api/customers/:id          soft delete
 *   POST   /api/customers/:id/visit    record a visit that did not go through the till
 */
import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import {
  dateString,
  email,
  idParams,
  money,
  optionalText,
  requiredText,
  validate,
} from "../middleware/validate.js";
import { DORMANT_AFTER_DAYS, SEGMENTS, mapCustomer, recordVisit } from "../services/customerService.js";
import { addDays, addMonths, formatDate, startOfMonth, today } from "../utils/dates.js";
import { badRequest, conflict, notFound } from "../utils/httpError.js";
import { round2 } from "../utils/money.js";

const router = Router();
router.use(requireAuth);

const listQuery = z.object({
  segment: z.enum(SEGMENTS).optional(),
  search: z.string().trim().max(100).optional(),
});

const customerBody = z.object({
  name: requiredText(200, "Name"),
  email: email.nullish().or(z.literal("").transform(() => null)),
  phone: optionalText(30),
  segment: z.enum(SEGMENTS, `Segment must be one of: ${SEGMENTS.join(", ")}`).optional(),
  favorite: optionalText(200),
  notes: optionalText(2000),
  marketingOptIn: z.boolean().optional(),
});

const visitBody = z.object({
  amount: z.coerce.number().pipe(money).default(0),
  date: dateString.optional(),
  notes: optionalText(500),
});

async function assertEmailFree(address, exceptId = null) {
  if (!address) return;
  const { rows } = await query(
    "SELECT 1 FROM customers WHERE lower(email) = $1 AND active AND ($2::uuid IS NULL OR id <> $2)",
    [address, exceptId],
  );
  if (rows.length) throw conflict("A customer with this email already exists.");
}

router.get("/", validate({ query: listQuery }), async (req, res) => {
  const { segment, search } = req.valid.query;
  const params = [];
  let sql = "SELECT * FROM customers WHERE active";
  if (segment) {
    params.push(segment);
    sql += ` AND segment = $${params.length}`;
  }
  if (search) {
    params.push(`%${search.replace(/[\\%_]/g, "\\$&")}%`);
    sql += ` AND (name ILIKE $${params.length} OR email ILIKE $${params.length})`;
  }
  sql += " ORDER BY total_spent DESC, visits DESC, name";
  const { rows } = await query(sql, params);
  res.json(rows.map(mapCustomer));
});

router.get("/stats", async (_req, res) => {
  const reference = today();
  const thisMonth = startOfMonth(reference);
  const lastMonth = addMonths(thisMonth, -1);
  const dormantBefore = addDays(reference, -DORMANT_AFTER_DAYS);

  const { rows } = await query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE segment = 'VIP')::int AS vip,
            COALESCE(SUM(total_spent), 0)::float8 AS total_spent,
            COALESCE(SUM(visits), 0)::int AS total_visits,
            COUNT(*) FILTER (WHERE joined_on >= $1)::int AS new_this_month,
            COUNT(*) FILTER (WHERE joined_on >= $2 AND joined_on < $1)::int AS new_last_month,
            COUNT(*) FILTER (WHERE visits >= 3 AND last_visit < $3)::int AS dormant
     FROM customers WHERE active`,
    [thisMonth, lastMonth, dormantBefore],
  );
  const stats = rows[0];
  res.json({
    totalCustomers: stats.total,
    vipCustomers: stats.vip,
    avgVisits: stats.total ? Math.round(stats.total_visits / stats.total) : 0,
    avgSpend: stats.total ? round2(stats.total_spent / stats.total) : 0,
    totalCLV: round2(stats.total_spent),
    newThisMonth: stats.new_this_month,
    newLastMonth: stats.new_last_month,
    dormantCustomers: stats.dormant,
  });
});

router.get("/growth", async (_req, res) => {
  const reference = today();
  const firstMonth = addMonths(startOfMonth(reference), -5);

  // "New" joined in the month; "returning" visited in a month after the one they joined.
  const { rows } = await query(
    `WITH months AS (
       SELECT generate_series($1::date, $2::date, INTERVAL '1 month')::date AS month
     ),
     joined AS (
       SELECT date_trunc('month', joined_on)::date AS month, COUNT(*)::int AS n
       FROM customers WHERE active AND joined_on >= $1 GROUP BY 1
     ),
     came_back AS (
       SELECT date_trunc('month', v.visit_date)::date AS month, COUNT(DISTINCT v.customer_id)::int AS n
       FROM customer_visits v JOIN customers c ON c.id = v.customer_id
       WHERE c.active AND v.visit_date >= $1
         AND date_trunc('month', v.visit_date) > date_trunc('month', c.joined_on)
       GROUP BY 1
     )
     SELECT m.month, COALESCE(j.n, 0) AS joined, COALESCE(r.n, 0) AS came_back
     FROM months m LEFT JOIN joined j ON j.month = m.month LEFT JOIN came_back r ON r.month = m.month
     ORDER BY m.month`,
    [firstMonth, startOfMonth(reference)],
  );
  res.json(
    rows.map((row) => ({
      month: formatDate(row.month, { month: "short" }),
      new: row.joined,
      returning: row.came_back,
    })),
  );
});

router.get("/dormant", async (_req, res) => {
  const { rows } = await query(
    `SELECT * FROM customers
     WHERE active AND visits >= 3 AND last_visit < $1
     ORDER BY total_spent DESC LIMIT 50`,
    [addDays(today(), -DORMANT_AFTER_DAYS)],
  );
  res.json(rows.map(mapCustomer));
});

router.get("/:id", validate({ params: idParams }), async (req, res) => {
  const { rows } = await query("SELECT * FROM customers WHERE id = $1 AND active", [req.valid.params.id]);
  if (!rows.length) throw notFound("Customer not found.");
  res.json(mapCustomer(rows[0]));
});

router.get("/:id/visits", validate({ params: idParams }), async (req, res) => {
  const { rows } = await query(
    `SELECT v.*, o.order_number, o.channel, o.item_count
     FROM customer_visits v LEFT JOIN orders o ON o.id = v.order_id
     WHERE v.customer_id = $1 ORDER BY v.visit_date DESC, v.created_at DESC LIMIT 50`,
    [req.valid.params.id],
  );
  res.json(
    rows.map((row) => ({
      id: row.id,
      visitDate: row.visit_date,
      amountSpent: row.amount_spent,
      notes: row.notes || "",
      orderNumber: row.order_number ?? null,
      channel: row.channel ?? null,
      itemCount: row.item_count ?? null,
      createdAt: row.created_at,
    })),
  );
});

router.post("/", validate({ body: customerBody }), async (req, res) => {
  const body = req.valid.body;
  await assertEmailFree(body.email);
  const { rows } = await query(
    `INSERT INTO customers (name, email, phone, segment, favorite, notes, marketing_opt_in, joined_on)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [
      body.name,
      body.email ?? null,
      body.phone,
      body.segment ?? "Low",
      body.favorite,
      body.notes,
      body.marketingOptIn ?? true,
      today(),
    ],
  );
  res.status(201).json(mapCustomer(rows[0]));
});

router.put("/:id", validate({ params: idParams, body: customerBody }), async (req, res) => {
  const { id } = req.valid.params;
  const body = req.valid.body;
  await assertEmailFree(body.email, id);
  const { rows } = await query(
    `UPDATE customers
     SET name = $2, email = $3, phone = $4, segment = COALESCE($5, segment), favorite = $6, notes = $7,
         marketing_opt_in = COALESCE($8, marketing_opt_in)
     WHERE id = $1 AND active RETURNING *`,
    [
      id,
      body.name,
      body.email ?? null,
      body.phone,
      body.segment ?? null,
      body.favorite,
      body.notes,
      body.marketingOptIn ?? null,
    ],
  );
  if (!rows.length) throw notFound("Customer not found.");
  res.json(mapCustomer(rows[0]));
});

router.delete("/:id", validate({ params: idParams }), async (req, res) => {
  const result = await query("UPDATE customers SET active = FALSE WHERE id = $1 AND active", [
    req.valid.params.id,
  ]);
  if (!result.rowCount) throw notFound("Customer not found.");
  res.json({ success: true });
});

router.post("/:id/visit", validate({ params: idParams, body: visitBody }), async (req, res) => {
  const { id } = req.valid.params;
  const { amount, notes } = req.valid.body;
  const date = req.valid.body.date ?? today();
  if (date > today()) throw badRequest("Visit date cannot be in the future.");

  const customer = await withTransaction(async (client) => {
    const { rows } = await client.query("SELECT id FROM customers WHERE id = $1 AND active FOR UPDATE", [id]);
    if (!rows.length) throw notFound("Customer not found.");
    return recordVisit(client, { customerId: id, date, amount, notes });
  });
  res.json(mapCustomer(customer));
});

export default router;
