/**
 * The profit-and-loss ledger.
 *
 *   GET    /api/finance/categories               chart of accounts
 *   GET    /api/finance/entries?type=&category=&subcategory=&from=&to=
 *   GET    /api/finance/entries/:id
 *   POST   /api/finance/entries                  record income or an expense by hand
 *   PUT    /api/finance/entries/:id              change a hand-entered line
 *   DELETE /api/finance/entries/:id
 *   GET    /api/finance/summary?from=&to=        totals, margins and GST position
 *
 * Lines posted from point-of-sale orders or from paying a supplier invoice
 * mirror another record and are read-only here.
 */
import { Router } from "express";
import { z } from "zod";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, isValidCategory } from "../data/financeCategories.js";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { dateString, idParams, money, optionalText, requiredText, validate } from "../middleware/validate.js";
import { badRequest, conflict, notFound } from "../utils/httpError.js";
import { percentOf, round2 } from "../utils/money.js";

const router = Router();
router.use(requireAuth);

export const FREQUENCIES = ["one-time", "daily", "weekly", "fortnightly", "monthly", "quarterly", "annually"];

const entryFields = z.object({
  type: z.enum(["income", "expense"], "type must be income or expense"),
  category: requiredText(50, "category"),
  subcategory: requiredText(50, "subcategory"),
  amount: money,
  date: dateString,
  frequency: z.enum(FREQUENCIES, `frequency must be one of: ${FREQUENCIES.join(", ")}`).default("one-time"),
  description: optionalText(500),
  notes: optionalText(1000),
  gstIncluded: z.boolean().default(true),
  taxDeductible: z.boolean().default(true),
});

const rangeFilter = {
  from: dateString.optional(),
  to: dateString.optional(),
};
const orderedRange = (range) => !range.from || !range.to || range.from <= range.to;
const rangeError = { message: "from must be on or before to", path: ["from"] };

const listQuery = z
  .object({
    type: z.enum(["income", "expense"]).optional(),
    category: z.string().trim().max(50).optional(),
    subcategory: z.string().trim().max(50).optional(),
    ...rangeFilter,
  })
  .refine(orderedRange, rangeError);

const summaryQuery = z.object(rangeFilter).refine(orderedRange, rangeError);

function assertClassified({ type, category, subcategory }) {
  if (!isValidCategory(type, category, subcategory)) {
    throw badRequest(
      `"${category} / ${subcategory}" is not ${type === "income" ? "an income" : "an expense"} category.`,
    );
  }
}

/** Entries posted from sales or invoices mirror another record; change that record instead. */
function assertEditable(entry) {
  if (entry.source === "pos") {
    throw conflict("This entry is posted automatically from point-of-sale orders and cannot be edited here.");
  }
  if (entry.source === "invoice") {
    throw conflict(
      "This entry comes from a supplier invoice. Change or void the invoice on the Invoices page.",
    );
  }
  if (entry.source === "payroll") {
    throw conflict("This entry is posted automatically from the roster and cannot be edited here.");
  }
}

function mapEntry(row) {
  return {
    id: row.id,
    type: row.type,
    category: row.category,
    subcategory: row.subcategory,
    description: row.description || "",
    amount: row.amount,
    date: row.date,
    frequency: row.frequency,
    gstIncluded: row.gst_included,
    taxDeductible: row.tax_deductible,
    notes: row.notes || "",
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function loadEntry(id) {
  const { rows } = await query("SELECT * FROM finance_entries WHERE id = $1 AND active", [id]);
  if (!rows.length) throw notFound("Entry not found.");
  return rows[0];
}

/** Build a `WHERE` clause from optional filters, binding every value. */
function filterClause(filters) {
  const conditions = ["active"];
  const params = [];
  const add = (value, condition) => {
    if (value === undefined) return;
    params.push(value);
    conditions.push(condition(`$${params.length}`));
  };
  add(filters.type, (p) => `type = ${p}`);
  add(filters.category, (p) => `category = ${p}`);
  add(filters.subcategory, (p) => `subcategory = ${p}`);
  add(filters.from, (p) => `date >= ${p}`);
  add(filters.to, (p) => `date <= ${p}`);
  return { where: conditions.join(" AND "), params };
}

router.get("/categories", (_req, res) => {
  res.json({ income: INCOME_CATEGORIES, expense: EXPENSE_CATEGORIES });
});

router.get("/entries", validate({ query: listQuery }), async (req, res) => {
  const { where, params } = filterClause(req.valid.query);
  const { rows } = await query(
    `SELECT * FROM finance_entries WHERE ${where} ORDER BY date DESC, created_at DESC, id`,
    params,
  );
  res.json(rows.map(mapEntry));
});

router.get("/entries/:id", validate({ params: idParams }), async (req, res) => {
  res.json(mapEntry(await loadEntry(req.valid.params.id)));
});

router.post("/entries", validate({ body: entryFields }), async (req, res) => {
  const body = req.valid.body;
  assertClassified(body);
  const { rows } = await query(
    `INSERT INTO finance_entries
       (type, category, subcategory, description, amount, date, frequency, gst_included, tax_deductible, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [
      body.type,
      body.category,
      body.subcategory,
      body.description,
      body.amount,
      body.date,
      body.frequency,
      body.gstIncluded,
      body.taxDeductible,
      body.notes,
    ],
  );
  res.status(201).json(mapEntry(rows[0]));
});

/** Only the fields sent are changed; the rest keep their stored values. */
const entryPatch = z.object({
  type: entryFields.shape.type.optional(),
  category: entryFields.shape.category.optional(),
  subcategory: entryFields.shape.subcategory.optional(),
  amount: money.optional(),
  date: dateString.optional(),
  frequency: z.enum(FREQUENCIES).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  gstIncluded: z.boolean().optional(),
  taxDeductible: z.boolean().optional(),
});

router.put("/entries/:id", validate({ params: idParams, body: entryPatch }), async (req, res) => {
  const { id } = req.valid.params;
  const body = req.valid.body;
  const existing = await loadEntry(id);
  assertEditable(existing);

  const next = {
    type: body.type ?? existing.type,
    category: body.category ?? existing.category,
    subcategory: body.subcategory ?? existing.subcategory,
    amount: body.amount ?? existing.amount,
    date: body.date ?? existing.date,
    frequency: body.frequency ?? existing.frequency,
    description: body.description !== undefined ? body.description || null : existing.description,
    notes: body.notes !== undefined ? body.notes || null : existing.notes,
    gstIncluded: body.gstIncluded ?? existing.gst_included,
    taxDeductible: body.taxDeductible ?? existing.tax_deductible,
  };
  assertClassified(next);

  const { rows } = await query(
    `UPDATE finance_entries
     SET type = $2, category = $3, subcategory = $4, description = $5, amount = $6, date = $7, frequency = $8,
         gst_included = $9, tax_deductible = $10, notes = $11
     WHERE id = $1 RETURNING *`,
    [
      id,
      next.type,
      next.category,
      next.subcategory,
      next.description,
      next.amount,
      next.date,
      next.frequency,
      next.gstIncluded,
      next.taxDeductible,
      next.notes,
    ],
  );
  res.json(mapEntry(rows[0]));
});

router.delete("/entries/:id", validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params;
  assertEditable(await loadEntry(id));
  await query("UPDATE finance_entries SET active = FALSE WHERE id = $1", [id]);
  res.json({ success: true });
});

/** Totals by category and subcategory, in the shape the overview page reads. */
function groupByCategory(rows) {
  const groups = {};
  for (const row of rows) {
    const group = (groups[row.category] ??= { total: 0, count: 0, subcategories: {} });
    const sub = (group.subcategories[row.subcategory] ??= { total: 0, count: 0 });
    group.total += row.total;
    group.count += row.count;
    sub.total += row.total;
    sub.count += row.count;
  }
  for (const group of Object.values(groups)) {
    group.total = round2(group.total);
    for (const sub of Object.values(group.subcategories)) sub.total = round2(sub.total);
  }
  return groups;
}

function monthlyTotals(rows) {
  const months = new Map();
  for (const row of rows) months.set(row.month, (months.get(row.month) ?? 0) + row.total);
  return [...months]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, total]) => ({ month, total: round2(total) }));
}

const sum = (rows, pick = () => true) =>
  rows.reduce((total, row) => (pick(row) ? total + row.total : total), 0);
const countOf = (rows) => rows.reduce((total, row) => total + row.count, 0);

router.get("/summary", validate({ query: summaryQuery }), async (req, res) => {
  const { where, params } = filterClause(req.valid.query);
  // One grouped pass over the ledger; everything below is arithmetic on its rows.
  const { rows } = await query(
    `SELECT type, category, subcategory, to_char(date, 'YYYY-MM') AS month, gst_included,
            SUM(amount)::float8 AS total, COUNT(*)::int AS count
     FROM finance_entries WHERE ${where}
     GROUP BY type, category, subcategory, month, gst_included`,
    params,
  );

  // Supplier invoices are expenses from the day they are raised. Those raised
  // in the period and not yet paid are already in the totals; this says how
  // much of the period's spending is still owed.
  const { from, to } = req.valid.query;
  const unpaid = await query(
    `SELECT COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::float8 AS amount FROM invoices
     WHERE status = 'pending' AND ($1::date IS NULL OR issue_date >= $1) AND ($2::date IS NULL OR issue_date <= $2)`,
    [from ?? null, to ?? null],
  );

  const income = rows.filter((row) => row.type === "income");
  const expenses = rows.filter((row) => row.type === "expense");
  const totalIncome = sum(income);
  const totalExpenses = sum(expenses);
  const netProfit = totalIncome - totalExpenses;

  const ratios = {};
  if (totalIncome > 0) {
    const costOfGoods = sum(expenses, (row) => row.category === "cogs");
    const labour = sum(expenses, (row) => row.category === "labour-costs");
    const rent = sum(expenses, (row) => row.category === "rent-occupancy");
    // Gross margin is what is left after the goods sold; net margin after everything.
    ratios.grossMargin = percentOf(totalIncome - costOfGoods, totalIncome);
    ratios.netMargin = percentOf(netProfit, totalIncome);
    ratios.labourPercent = percentOf(labour, totalIncome);
    ratios.cogsPercent = percentOf(costOfGoods, totalIncome);
    ratios.rentPercent = percentOf(rent, totalIncome);
    ratios.primeCost = percentOf(labour + costOfGoods, totalIncome);
  }

  // Amounts are GST-inclusive, so the tax is one eleventh of the taxable lines.
  const gstCollected = round2(sum(income, (row) => row.gst_included) / 11);
  const gstPaid = round2(sum(expenses, (row) => row.gst_included) / 11);

  res.json({
    totalIncome: round2(totalIncome),
    totalExpenses: round2(totalExpenses),
    netProfit: round2(netProfit),
    incomeByCategory: groupByCategory(income),
    expenseByCategory: groupByCategory(expenses),
    incomeMonthly: monthlyTotals(income),
    expenseMonthly: monthlyTotals(expenses),
    ratios,
    gst: { collected: gstCollected, paid: gstPaid, owing: round2(gstCollected - gstPaid) },
    entryCount: { income: countOf(income), expenses: countOf(expenses), total: countOf(rows) },
    payables: { count: unpaid.rows[0].count, amount: round2(unpaid.rows[0].amount) },
  });
});

export default router;
