/**
 * Branches and how each one is trading.
 *
 *   GET  /api/branches?from=&to=   branch details with revenue, orders, growth, staff
 *   POST /api/branches             (admin)
 *   PUT  /api/branches/:id         (admin)
 */
import { Router } from "express";
import { z } from "zod";
import { query } from "../db/pool.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import {
  dateRangeQuery,
  resolveRange,
  dateString,
  idParams,
  optionalText,
  requiredText,
  validate,
} from "../middleware/validate.js";
import { getBranchComparison } from "../services/salesAnalytics.js";
import { conflict, notFound } from "../utils/httpError.js";

const router = Router();
router.use(requireAuth);

const branchBody = z.object({
  code: requiredText(100, "code"),
  name: requiredText(120, "name"),
  address: optionalText(200),
  suburb: optionalText(80),
  postcode: optionalText(10),
  phone: optionalText(30),
  openedOn: dateString.nullish(),
  seats: z.number().int().min(0).max(1000).nullish(),
});

function mapBranch(row) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    address: row.address || "",
    suburb: row.suburb || "",
    state: row.state,
    postcode: row.postcode || "",
    phone: row.phone || "",
    openedOn: row.opened_on,
    seats: row.seats,
    status: row.active ? "open" : "closed",
  };
}

router.get("/", validate({ query: dateRangeQuery }), async (req, res) => {
  const range = resolveRange(req.valid.query, "this_month");

  const [branches, performance, staff] = await Promise.all([
    query("SELECT * FROM branches WHERE active ORDER BY name"),
    getBranchComparison(range),
    query("SELECT branch, COUNT(*)::int AS count FROM staff WHERE active = TRUE GROUP BY branch"),
  ]);
  const performanceById = new Map(performance.map((row) => [row.branchId, row]));
  const staffByCode = new Map(staff.rows.map((row) => [row.branch, row.count]));

  res.json({
    range,
    branches: branches.rows.map((row) => {
      const stats = performanceById.get(row.id);
      return {
        ...mapBranch(row),
        revenue: stats?.revenue ?? 0,
        orders: stats?.orders ?? 0,
        avgOrderValue: stats?.avgOrderValue ?? 0,
        sharePct: stats?.sharePct ?? 0,
        growthPct: stats?.growthPct ?? null,
        staff: staffByCode.get(row.code) ?? 0,
      };
    }),
  });
});

router.post("/", requireRole("admin"), validate({ body: branchBody }), async (req, res) => {
  const body = req.valid.body;
  const existing = await query("SELECT 1 FROM branches WHERE lower(code) = lower($1)", [body.code]);
  if (existing.rows.length) throw conflict("A branch with this code already exists.");
  const { rows } = await query(
    `INSERT INTO branches (code, name, address, suburb, postcode, phone, opened_on, seats)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [
      body.code,
      body.name,
      body.address,
      body.suburb,
      body.postcode,
      body.phone,
      body.openedOn ?? null,
      body.seats ?? null,
    ],
  );
  res.status(201).json(mapBranch(rows[0]));
});

router.put(
  "/:id",
  requireRole("admin"),
  validate({ params: idParams, body: branchBody.omit({ code: true }) }),
  async (req, res) => {
    const body = req.valid.body;
    // The code is the key staff and rosters refer to, so it is fixed once created.
    const { rows } = await query(
      `UPDATE branches SET name = $2, address = $3, suburb = $4, postcode = $5, phone = $6, opened_on = $7, seats = $8
       WHERE id = $1 AND active RETURNING *`,
      [
        req.valid.params.id,
        body.name,
        body.address,
        body.suburb,
        body.postcode,
        body.phone,
        body.openedOn ?? null,
        body.seats ?? null,
      ],
    );
    if (!rows.length) throw notFound("Branch not found.");
    res.json(mapBranch(rows[0]));
  },
);

export default router;
