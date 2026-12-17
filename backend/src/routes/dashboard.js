import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { query } from "../db/pool.js";

const router = Router();
router.use(requireAuth);

function fmtDate(d) { return d instanceof Date ? d.toISOString().slice(0, 10) : d; }

// GET /api/dashboard/summary — top-level metrics
router.get("/summary", async (_req, res) => {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const monthStart = today.slice(0, 8) + "01";
    const lastMonthEnd = new Date(new Date().getFullYear(), new Date().getMonth(), 0).toISOString().slice(0, 10);
    const lastMonthStart = lastMonthEnd.slice(0, 8) + "01";

    // This month totals
    const { rows: thisMonth } = await query(`
      SELECT type, SUM(amount) AS total, COUNT(*) AS entries FROM finance_entries
      WHERE active = TRUE AND date >= $1 AND date <= $2 GROUP BY type`, [monthStart, today]);

    // Last month totals
    const { rows: lastMonth } = await query(`
      SELECT type, SUM(amount) AS total FROM finance_entries
      WHERE active = TRUE AND date >= $1 AND date <= $2 GROUP BY type`, [lastMonthStart, lastMonthEnd]);

    // Today's income
    const { rows: todayRows } = await query(
      "SELECT SUM(amount) AS total, COUNT(*) AS entries FROM finance_entries WHERE active = TRUE AND type = 'income' AND date = $1", [today]
    );

    const tmIncome = parseFloat(thisMonth.find((r) => r.type === "income")?.total || 0);
    const tmExpense = parseFloat(thisMonth.find((r) => r.type === "expense")?.total || 0);
    const lmIncome = parseFloat(lastMonth.find((r) => r.type === "income")?.total || 0);
    const lmExpense = parseFloat(lastMonth.find((r) => r.type === "expense")?.total || 0);

    const incomeChange = lmIncome > 0 ? Math.round(((tmIncome - lmIncome) / lmIncome) * 100) : 0;
    const expenseChange = lmExpense > 0 ? Math.round(((tmExpense - lmExpense) / lmExpense) * 100) : 0;
    const profit = tmIncome - tmExpense;
    const lmProfit = lmIncome - lmExpense;
    const profitChange = lmProfit > 0 ? Math.round(((profit - lmProfit) / lmProfit) * 100) : 0;
    const margin = tmIncome > 0 ? Math.round(((tmIncome - tmExpense) / tmIncome) * 1000) / 10 : 0;
    const lmMargin = lmIncome > 0 ? Math.round(((lmIncome - lmExpense) / lmIncome) * 1000) / 10 : 0;

    // Customer + staff counts
    const { rows: custCount } = await query("SELECT COUNT(*) AS c FROM customers WHERE active = TRUE");
    const { rows: staffCount } = await query("SELECT COUNT(*) AS c FROM staff WHERE active = TRUE");

    // Low stock count
    const { rows: invItems } = await query("SELECT current_stock, min_stock FROM inventory_items WHERE active = TRUE");
    const lowStock = invItems.filter((i) => parseFloat(i.min_stock) > 0 && parseFloat(i.current_stock) <= parseFloat(i.min_stock)).length;

    res.json({
      todayRevenue: parseFloat(todayRows[0].total || 0),
      todayEntries: parseInt(todayRows[0].entries || 0),
      monthRevenue: Math.round(tmIncome * 100) / 100,
      monthExpenses: Math.round(tmExpense * 100) / 100,
      monthProfit: Math.round(profit * 100) / 100,
      profitMargin: margin,
      incomeChange, expenseChange, profitChange,
      marginChange: Math.round((margin - lmMargin) * 10) / 10,
      customers: parseInt(custCount[0].c),
      staffCount: parseInt(staffCount[0].c),
      lowStockItems: lowStock,
    });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// GET /api/dashboard/daily?from=...&to=... — daily revenue + expenses
router.get("/daily", async (req, res) => {
  try {
    const to = req.query.to || new Date().toISOString().slice(0, 10);
    const from = req.query.from || (() => { const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().slice(0, 10); })();

    const { rows } = await query(`
      SELECT date, type, SUM(amount) AS total FROM finance_entries
      WHERE active = TRUE AND date >= $1 AND date <= $2
      GROUP BY date, type ORDER BY date`, [from, to]);

    const dayMap = {};
    for (const r of rows) {
      const d = fmtDate(r.date);
      if (!dayMap[d]) dayMap[d] = { date: d, revenue: 0, costs: 0 };
      if (r.type === "income") dayMap[d].revenue = parseFloat(r.total);
      else dayMap[d].costs = parseFloat(r.total);
    }

    // Fill gaps with zero
    const result = [];
    const cur = new Date(from + "T12:00:00");
    const end = new Date(to + "T12:00:00");
    while (cur <= end) {
      const d = cur.toISOString().slice(0, 10);
      result.push(dayMap[d] || { date: d, revenue: 0, costs: 0 });
      cur.setDate(cur.getDate() + 1);
    }

    res.json(result);
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// GET /api/dashboard/weekly — last 7 days by day name
router.get("/weekly", async (_req, res) => {
  try {
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      days.push(d.toISOString().slice(0, 10));
    }

    const { rows } = await query(`
      SELECT date, type, SUM(amount) AS total FROM finance_entries
      WHERE active = TRUE AND date >= $1 AND date <= $2
      GROUP BY date, type`, [days[0], days[6]]);

    const dayMap = {};
    for (const r of rows) {
      const d = fmtDate(r.date);
      if (!dayMap[d]) dayMap[d] = { revenue: 0, costs: 0 };
      if (r.type === "income") dayMap[d].revenue = parseFloat(r.total);
      else dayMap[d].costs = parseFloat(r.total);
    }

    const result = days.map((d) => ({
      day: new Date(d + "T12:00:00").toLocaleDateString("en-AU", { weekday: "short" }),
      date: d,
      revenue: dayMap[d]?.revenue || 0,
      costs: dayMap[d]?.costs || 0,
    }));

    res.json(result);
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// GET /api/dashboard/monthly — monthly totals for the year
router.get("/monthly", async (_req, res) => {
  try {
    const year = new Date().getFullYear();
    const { rows } = await query(`
      SELECT to_char(date, 'YYYY-MM') AS month, type, SUM(amount) AS total
      FROM finance_entries WHERE active = TRUE AND EXTRACT(YEAR FROM date) = $1
      GROUP BY to_char(date, 'YYYY-MM'), type ORDER BY month`, [year]);

    const monthMap = {};
    for (const r of rows) {
      if (!monthMap[r.month]) monthMap[r.month] = { revenue: 0, expenses: 0 };
      if (r.type === "income") monthMap[r.month].revenue = parseFloat(r.total);
      else monthMap[r.month].expenses = parseFloat(r.total);
    }

    const result = Object.entries(monthMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, v]) => {
        const [y, m] = key.split("-");
        return {
          month: new Date(parseInt(y), parseInt(m) - 1).toLocaleDateString("en-AU", { month: "short" }),
          revenue: Math.round(v.revenue * 100) / 100,
          profit: Math.round((v.revenue - v.expenses) * 100) / 100,
        };
      });

    res.json(result);
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// GET /api/dashboard/by-category — income breakdown by category
router.get("/by-category", async (req, res) => {
  try {
    const monthStart = new Date().toISOString().slice(0, 8) + "01";
    const today = new Date().toISOString().slice(0, 10);

    const { rows } = await query(`
      SELECT category, SUM(amount) AS total FROM finance_entries
      WHERE active = TRUE AND type = 'income' AND date >= $1 AND date <= $2
      GROUP BY category ORDER BY total DESC`, [monthStart, today]);

    const COLORS = ["#3B82F6", "#8B5CF6", "#F59E0B", "#10B981", "#EF4444", "#EC4899"];
    const LABELS = {
      "sales-revenue": "Sales", "delivery-platform": "Delivery",
      catering: "Catering", "gift-cards-vouchers": "Gift Cards",
      "loyalty-program": "Loyalty", "other-income": "Other",
    };

    res.json(rows.map((r, i) => ({
      name: LABELS[r.category] || r.category,
      value: Math.round(parseFloat(r.total) * 100) / 100,
      color: COLORS[i % COLORS.length],
    })));
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// GET /api/dashboard/top-income — top subcategories by revenue
router.get("/top-income", async (_req, res) => {
  try {
    const monthStart = new Date().toISOString().slice(0, 8) + "01";
    const { rows } = await query(`
      SELECT subcategory, SUM(amount) AS total, COUNT(*) AS entries
      FROM finance_entries WHERE active = TRUE AND type = 'income' AND date >= $1
      GROUP BY subcategory ORDER BY total DESC LIMIT 5`, [monthStart]);

    const LABELS = {
      "coffee-hot-drinks": "Coffee & Hot Drinks", "food-meals": "Food & Meals",
      "cold-drinks-smoothies": "Cold Drinks", "uber-eats": "UberEats",
      "doordash": "DoorDash", merchandise: "Merchandise",
      "corporate-catering": "Catering", "other-sales": "Other",
    };

    res.json(rows.map((r) => ({
      name: LABELS[r.subcategory] || r.subcategory.replace(/-/g, " "),
      total: Math.round(parseFloat(r.total) * 100) / 100,
      entries: parseInt(r.entries),
    })));
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

export default router;
