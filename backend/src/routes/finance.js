import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { query } from "../db/pool.js";
import { uuidParam } from "../middleware/validate.js";
import { conflict } from "../utils/httpError.js";
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, isValidCategory } from "../data/financeCategories.js";

const router = Router();
router.param("id", uuidParam);
router.use(requireAuth);

const VALID_FREQUENCIES = ["one-time", "daily", "weekly", "fortnightly", "monthly", "quarterly", "annually"];

/* ───────────────────────────── HELPERS ───────────────────────────── */

function validateEntry(body) {
  const errors = [];
  const { type, category, subcategory, amount, date, frequency } = body;

  if (!type || !["income", "expense"].includes(type)) errors.push("type must be 'income' or 'expense'.");
  if (!category) errors.push("category is required.");
  if (!subcategory) errors.push("subcategory is required.");

  if (type === "income" && category && subcategory && !isValidCategory("income", category, subcategory)) {
    errors.push(`Invalid income category/subcategory: ${category}/${subcategory}`);
  }
  if (type === "expense" && category && subcategory && !isValidCategory("expense", category, subcategory)) {
    errors.push(`Invalid expense category/subcategory: ${category}/${subcategory}`);
  }

  if (amount === undefined || amount === null || amount === "") errors.push("amount is required.");
  else if (typeof amount !== "number" || isNaN(amount) || amount < 0)
    errors.push("amount must be a non-negative number.");

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push("date must be in YYYY-MM-DD format.");
  if (frequency && !VALID_FREQUENCIES.includes(frequency))
    errors.push(`frequency must be one of: ${VALID_FREQUENCIES.join(", ")}`);

  if (body.description && typeof body.description !== "string") errors.push("description must be a string.");
  if (body.notes && typeof body.notes !== "string") errors.push("notes must be a string.");

  return errors;
}

/** Entries posted from sales or invoices mirror another record; change that record instead. */
function assertEditable(entry) {
  if (entry.source === "pos") {
    throw conflict("This entry is posted automatically from point-of-sale orders and cannot be edited here.");
  }
  if (entry.source === "invoice") {
    throw conflict("This entry was created by paying a supplier invoice. Manage it from the Invoices page.");
  }
}

function mapEntry(row) {
  return {
    id: row.id,
    type: row.type,
    category: row.category,
    subcategory: row.subcategory,
    description: row.description || "",
    amount: parseFloat(row.amount),
    date: row.date,
    frequency: row.frequency || "one-time",
    gstIncluded: row.gst_included ?? true,
    taxDeductible: row.tax_deductible ?? true,
    notes: row.notes || "",
    source: row.source || "manual",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/* ───────────────────────────── ROUTES ───────────────────────────── */

router.get("/categories", (_req, res) => {
  res.json({ income: INCOME_CATEGORIES, expense: EXPENSE_CATEGORIES });
});

router.get("/entries", async (req, res) => {
  const { type, category, subcategory, from, to } = req.query;
  let sql = "SELECT * FROM finance_entries WHERE active = TRUE";
  const params = [];
  if (type) {
    params.push(type);
    sql += ` AND type = $${params.length}`;
  }
  if (category) {
    params.push(category);
    sql += ` AND category = $${params.length}`;
  }
  if (subcategory) {
    params.push(subcategory);
    sql += ` AND subcategory = $${params.length}`;
  }
  if (from) {
    params.push(from);
    sql += ` AND date >= $${params.length}`;
  }
  if (to) {
    params.push(to);
    sql += ` AND date <= $${params.length}`;
  }
  sql += " ORDER BY date DESC";
  const { rows } = await query(sql, params);
  res.json(rows.map(mapEntry));
});

router.get("/entries/:id", async (req, res) => {
  const { rows } = await query("SELECT * FROM finance_entries WHERE id = $1 AND active = TRUE", [
    req.params.id,
  ]);
  if (!rows.length) return res.status(404).json({ error: "Entry not found." });
  res.json(mapEntry(rows[0]));
});

router.post("/entries", async (req, res) => {
  const errors = validateEntry(req.body);
  if (errors.length) return res.status(400).json({ error: errors.join(" ") });

  const { rows } = await query(
    `
    INSERT INTO finance_entries (type, category, subcategory, description, amount, date, frequency, gst_included, tax_deductible, notes)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [
      req.body.type,
      req.body.category,
      req.body.subcategory,
      (req.body.description || "").slice(0, 500),
      Math.round(req.body.amount * 100) / 100,
      req.body.date,
      req.body.frequency || "one-time",
      req.body.gstIncluded ?? true,
      req.body.taxDeductible ?? true,
      (req.body.notes || "").slice(0, 1000),
    ],
  );
  res.status(201).json(mapEntry(rows[0]));
});

router.put("/entries/:id", async (req, res) => {
  const { rows: existing } = await query("SELECT * FROM finance_entries WHERE id = $1 AND active = TRUE", [
    req.params.id,
  ]);
  if (!existing.length) return res.status(404).json({ error: "Entry not found." });

  const e = existing[0];
  assertEditable(e);
  const merged = {
    type: req.body.type ?? e.type,
    category: req.body.category ?? e.category,
    subcategory: req.body.subcategory ?? e.subcategory,
    amount: req.body.amount ?? parseFloat(e.amount),
    date: req.body.date ?? e.date,
    frequency: req.body.frequency ?? e.frequency,
    description: req.body.description ?? e.description,
    notes: req.body.notes ?? e.notes,
  };
  const errors = validateEntry(merged);
  if (errors.length) return res.status(400).json({ error: errors.join(" ") });

  const { rows } = await query(
    `
    UPDATE finance_entries SET type=$2, category=$3, subcategory=$4, description=$5,
      amount=$6, date=$7, frequency=$8, gst_included=$9, tax_deductible=$10, notes=$11
    WHERE id=$1 RETURNING *`,
    [
      req.params.id,
      merged.type,
      merged.category,
      merged.subcategory,
      (merged.description || "").slice(0, 500),
      Math.round(merged.amount * 100) / 100,
      merged.date,
      merged.frequency || "one-time",
      req.body.gstIncluded ?? e.gst_included,
      req.body.taxDeductible ?? e.tax_deductible,
      (merged.notes || "").slice(0, 1000),
    ],
  );
  res.json(mapEntry(rows[0]));
});

router.delete("/entries/:id", async (req, res) => {
  const { rows: existing } = await query(
    "SELECT source FROM finance_entries WHERE id = $1 AND active = TRUE",
    [req.params.id],
  );
  if (!existing.length) return res.status(404).json({ error: "Entry not found." });
  assertEditable(existing[0]);
  await query("UPDATE finance_entries SET active = FALSE WHERE id = $1", [req.params.id]);
  res.json({ success: true });
});

router.get("/summary", async (req, res) => {
  const { from, to } = req.query;
  let sql = "SELECT * FROM finance_entries WHERE active = TRUE";
  const params = [];
  if (from) {
    params.push(from);
    sql += ` AND date >= $${params.length}`;
  }
  if (to) {
    params.push(to);
    sql += ` AND date <= $${params.length}`;
  }
  const { rows } = await query(sql, params);
  const entries = rows.map(mapEntry);

  const income = entries.filter((e) => e.type === "income");
  const expenses = entries.filter((e) => e.type === "expense");
  const totalIncome = income.reduce((s, e) => s + e.amount, 0);
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  const netProfit = totalIncome - totalExpenses;

  function groupByCategory(items) {
    const groups = {};
    for (const item of items) {
      if (!groups[item.category]) groups[item.category] = { total: 0, count: 0, subcategories: {} };
      groups[item.category].total += item.amount;
      groups[item.category].count += 1;
      if (!groups[item.category].subcategories[item.subcategory])
        groups[item.category].subcategories[item.subcategory] = { total: 0, count: 0 };
      groups[item.category].subcategories[item.subcategory].total += item.amount;
      groups[item.category].subcategories[item.subcategory].count += 1;
    }
    for (const cat of Object.values(groups)) {
      cat.total = Math.round(cat.total * 100) / 100;
      for (const sub of Object.values(cat.subcategories)) sub.total = Math.round(sub.total * 100) / 100;
    }
    return groups;
  }

  function monthlyBreakdown(items) {
    const months = {};
    for (const item of items) {
      const m = item.date.slice(0, 7);
      months[m] = (months[m] || 0) + item.amount;
    }
    return Object.entries(months)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, total]) => ({ month, total: Math.round(total * 100) / 100 }));
  }

  const ratios = {};
  if (totalIncome > 0) {
    ratios.grossMargin = Math.round(((totalIncome - totalExpenses) / totalIncome) * 10000) / 100;
    ratios.netMargin = Math.round((netProfit / totalIncome) * 10000) / 100;
    const labourTotal = expenses
      .filter((e) => e.category === "labour-costs")
      .reduce((s, e) => s + e.amount, 0);
    const cogsTotal = expenses.filter((e) => e.category === "cogs").reduce((s, e) => s + e.amount, 0);
    const rentTotal = expenses
      .filter((e) => e.category === "rent-occupancy")
      .reduce((s, e) => s + e.amount, 0);
    ratios.labourPercent = Math.round((labourTotal / totalIncome) * 10000) / 100;
    ratios.cogsPercent = Math.round((cogsTotal / totalIncome) * 10000) / 100;
    ratios.rentPercent = Math.round((rentTotal / totalIncome) * 10000) / 100;
    ratios.primeCost = Math.round(((labourTotal + cogsTotal) / totalIncome) * 10000) / 100;
  }

  const gstIncome = income.filter((e) => e.gstIncluded).reduce((s, e) => s + e.amount, 0);
  const gstExpenses = expenses.filter((e) => e.gstIncluded).reduce((s, e) => s + e.amount, 0);
  const gstCollected = Math.round((gstIncome / 11) * 100) / 100;
  const gstPaid = Math.round((gstExpenses / 11) * 100) / 100;

  res.json({
    totalIncome: Math.round(totalIncome * 100) / 100,
    totalExpenses: Math.round(totalExpenses * 100) / 100,
    netProfit: Math.round(netProfit * 100) / 100,
    incomeByCategory: groupByCategory(income),
    expenseByCategory: groupByCategory(expenses),
    incomeMonthly: monthlyBreakdown(income),
    expenseMonthly: monthlyBreakdown(expenses),
    ratios,
    gst: { collected: gstCollected, paid: gstPaid, owing: Math.round((gstCollected - gstPaid) * 100) / 100 },
    entryCount: { income: income.length, expenses: expenses.length, total: entries.length },
  });
});

export default router;
