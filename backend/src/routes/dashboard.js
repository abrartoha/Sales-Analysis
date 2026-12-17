/**
 * Dashboard figures.
 *
 * Profit-and-loss numbers come from the ledger (`finance_entries`), which holds
 * every income and expense line including the day's posted sales. Trading
 * numbers (orders, average order value) come straight from the orders table.
 *
 *   GET /api/dashboard/summary       month to date vs the same days last month
 *   GET /api/dashboard/daily         revenue and costs per day (?from=&to=, default 30 days)
 *   GET /api/dashboard/weekly        the last seven days
 *   GET /api/dashboard/monthly       revenue and profit for the last twelve months
 *   GET /api/dashboard/by-category   this month's income by ledger category
 *   GET /api/dashboard/top-income    this month's largest income lines
 */
import { Router } from "express";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { dateRangeQuery, resolveRange, validate } from "../middleware/validate.js";
import {
  addDays,
  addMonths,
  eachDay,
  formatDate,
  startOfMonth,
  today,
  weekdayShort,
} from "../utils/dates.js";
import { percentChange, percentOf, round1, round2 } from "../utils/money.js";

const router = Router();
router.use(requireAuth);

const CATEGORY_LABELS = {
  "sales-revenue": "In-store sales",
  "delivery-platform": "Delivery & online",
  catering: "Catering",
  "gift-cards-vouchers": "Gift cards",
  "loyalty-program": "Loyalty",
  "other-income": "Other",
};

const SUBCATEGORY_LABELS = {
  "coffee-hot-drinks": "Coffee & Hot Drinks",
  "food-meals": "Food & Bakery",
  "cold-drinks-smoothies": "Cold Drinks",
  merchandise: "Retail & Merchandise",
  "uber-eats": "Uber Eats",
  doordash: "DoorDash",
  menulog: "Menulog",
  "own-delivery": "Online Orders",
  "corporate-catering": "Corporate Catering",
  "event-catering": "Event Catering",
  "other-sales": "Other Sales",
};

const CATEGORY_COLORS = ["#3B82F6", "#8B5CF6", "#F59E0B", "#10B981", "#EF4444", "#EC4899"];

const titleCase = (key) => key.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

/** Income and expense totals for a date range. */
async function ledgerTotals(from, to) {
  const { rows } = await query(
    `SELECT COALESCE(SUM(amount) FILTER (WHERE type = 'income'), 0)::float8 AS income,
            COALESCE(SUM(amount) FILTER (WHERE type = 'expense'), 0)::float8 AS expenses
     FROM finance_entries WHERE active AND date BETWEEN $1 AND $2`,
    [from, to],
  );
  const { income, expenses } = rows[0];
  return { income, expenses, profit: income - expenses, margin: percentOf(income - expenses, income) };
}

router.get("/summary", async (_req, res) => {
  const reference = today();
  const monthStart = startOfMonth(reference);
  // Compare like with like: the same number of days into last month.
  const lastMonthStart = addMonths(monthStart, -1);
  const lastMonthSameDay = addMonths(reference, -1);

  const [current, previous, todayLedger, trading, counts] = await Promise.all([
    ledgerTotals(monthStart, reference),
    ledgerTotals(lastMonthStart, lastMonthSameDay),
    ledgerTotals(reference, reference),
    query(
      `SELECT COUNT(*) FILTER (WHERE business_date = $1)::int AS orders_today,
              COALESCE(SUM(total) FILTER (WHERE business_date = $1), 0)::float8 AS sales_today,
              COUNT(*) FILTER (WHERE business_date >= $2)::int AS orders_month,
              COALESCE(SUM(total) FILTER (WHERE business_date >= $2), 0)::float8 AS sales_month,
              COUNT(*) FILTER (WHERE business_date BETWEEN $3 AND $4)::int AS orders_last_month
       FROM orders WHERE status = 'completed' AND business_date BETWEEN $3 AND $1`,
      [reference, monthStart, lastMonthStart, lastMonthSameDay],
    ),
    query(
      `SELECT (SELECT COUNT(*) FROM customers WHERE active)::int AS customers,
              (SELECT COUNT(*) FROM staff WHERE active = TRUE)::int AS staff,
              (SELECT COUNT(*) FROM inventory_items
                 WHERE active AND min_stock > 0 AND current_stock <= min_stock)::int AS low_stock`,
    ),
  ]);

  const sales = trading.rows[0];
  res.json({
    asOf: reference,
    todayRevenue: round2(todayLedger.income),
    todayOrders: sales.orders_today,
    monthRevenue: round2(current.income),
    monthExpenses: round2(current.expenses),
    monthProfit: round2(current.profit),
    profitMargin: current.margin,
    incomeChange: percentChange(current.income, previous.income) ?? 0,
    expenseChange: percentChange(current.expenses, previous.expenses) ?? 0,
    profitChange: previous.profit > 0 ? percentChange(current.profit, previous.profit) : 0,
    marginChange: previous.income > 0 ? round1(current.margin - previous.margin) : 0,
    monthOrders: sales.orders_month,
    ordersChange: percentChange(sales.orders_month, sales.orders_last_month) ?? 0,
    avgOrderValue: sales.orders_month ? round2(sales.sales_month / sales.orders_month) : 0,
    customers: counts.rows[0].customers,
    staffCount: counts.rows[0].staff,
    lowStockItems: counts.rows[0].low_stock,
  });
});

/** Revenue and costs for each day in a range, with empty days filled in. */
async function dailySeries(from, to) {
  const { rows } = await query(
    `SELECT date,
            COALESCE(SUM(amount) FILTER (WHERE type = 'income'), 0)::float8 AS revenue,
            COALESCE(SUM(amount) FILTER (WHERE type = 'expense'), 0)::float8 AS costs
     FROM finance_entries WHERE active AND date BETWEEN $1 AND $2
     GROUP BY date`,
    [from, to],
  );
  const byDate = new Map(rows.map((row) => [row.date, row]));
  return eachDay(from, to).map((date) => ({
    date,
    day: weekdayShort(date),
    revenue: round2(byDate.get(date)?.revenue ?? 0),
    costs: round2(byDate.get(date)?.costs ?? 0),
  }));
}

router.get("/daily", validate({ query: dateRangeQuery }), async (req, res) => {
  const { from, to } = resolveRange(req.valid.query);
  res.json(await dailySeries(from, to));
});

router.get("/weekly", async (_req, res) => {
  const reference = today();
  res.json(await dailySeries(addDays(reference, -6), reference));
});

router.get("/monthly", async (_req, res) => {
  const reference = today();
  const firstMonth = addMonths(startOfMonth(reference), -11);
  const { rows } = await query(
    `SELECT date_trunc('month', date)::date AS month,
            COALESCE(SUM(amount) FILTER (WHERE type = 'income'), 0)::float8 AS revenue,
            COALESCE(SUM(amount) FILTER (WHERE type = 'expense'), 0)::float8 AS expenses
     FROM finance_entries WHERE active AND date BETWEEN $1 AND $2
     GROUP BY 1 ORDER BY 1`,
    [firstMonth, reference],
  );
  res.json(
    rows.map((row) => ({
      key: row.month.slice(0, 7),
      month: formatDate(row.month, { month: "short" }),
      label: formatDate(row.month, { month: "short", year: "2-digit" }),
      revenue: round2(row.revenue),
      expenses: round2(row.expenses),
      profit: round2(row.revenue - row.expenses),
    })),
  );
});

router.get("/by-category", async (_req, res) => {
  const reference = today();
  const { rows } = await query(
    `SELECT category, SUM(amount)::float8 AS total
     FROM finance_entries WHERE active AND type = 'income' AND date BETWEEN $1 AND $2
     GROUP BY category ORDER BY total DESC`,
    [startOfMonth(reference), reference],
  );
  res.json(
    rows.map((row, index) => ({
      name: CATEGORY_LABELS[row.category] ?? titleCase(row.category),
      value: round2(row.total),
      color: CATEGORY_COLORS[index % CATEGORY_COLORS.length],
    })),
  );
});

router.get("/top-income", async (_req, res) => {
  const reference = today();
  const { rows } = await query(
    `SELECT subcategory, SUM(amount)::float8 AS total, COUNT(*)::int AS entries
     FROM finance_entries WHERE active AND type = 'income' AND date BETWEEN $1 AND $2
     GROUP BY subcategory ORDER BY total DESC LIMIT 6`,
    [startOfMonth(reference), reference],
  );
  res.json(
    rows.map((row) => ({
      name: SUBCATEGORY_LABELS[row.subcategory] ?? titleCase(row.subcategory),
      total: round2(row.total),
      entries: row.entries,
    })),
  );
});

export default router;
