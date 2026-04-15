/**
 * Chat Tools — Claude tool definitions + handlers that query real PostgreSQL data.
 * Each tool is a function Claude can call when a cafe owner asks a question.
 */

import { query } from "../data/db.js";

/* ═══════════════════ TOOL DEFINITIONS (sent to Claude) ═══════════════════ */

export const TOOL_DEFINITIONS = [
  {
    name: "get_sales_summary",
    description: "Get revenue and order totals for a date range. Use for questions about sales, revenue, income, how the business is doing financially. Returns total revenue, total orders, daily breakdown, and top days.",
    input_schema: {
      type: "object",
      properties: {
        period: { type: "string", enum: ["today", "yesterday", "this_week", "last_week", "this_month", "last_month", "last_30_days", "custom"], description: "Time period for the report" },
        from: { type: "string", description: "Start date YYYY-MM-DD (only for custom period)" },
        to: { type: "string", description: "End date YYYY-MM-DD (only for custom period)" },
      },
      required: ["period"],
    },
  },
  {
    name: "get_top_sellers",
    description: "Get the best-selling income categories and subcategories. Use when asked about top products, best sellers, what's selling well, popular items.",
    input_schema: {
      type: "object",
      properties: {
        period: { type: "string", enum: ["this_week", "this_month", "last_month", "last_30_days"], description: "Time period" },
        limit: { type: "integer", description: "Number of top items to return (default 5)" },
      },
      required: ["period"],
    },
  },
  {
    name: "get_inventory_status",
    description: "Get current stock levels, low stock alerts, and out-of-stock items. Use for questions about inventory, stock, what needs ordering, what's running low.",
    input_schema: {
      type: "object",
      properties: {
        filter: { type: "string", enum: ["all", "low", "critical", "out-of-stock"], description: "Filter by stock status (default: all)" },
        category: { type: "string", description: "Filter by category like 'coffee-tea', 'milk-dairy', etc." },
      },
    },
  },
  {
    name: "get_staff_overview",
    description: "Get staff count, employment types, roles, and weekly payroll estimate. Use for questions about staff, team, employees, payroll costs, who's working.",
    input_schema: {
      type: "object",
      properties: {
        include_shifts: { type: "boolean", description: "Include this week's shift count per staff member" },
      },
    },
  },
  {
    name: "get_roster_summary",
    description: "Get the current or upcoming week's roster — who is working when, total hours, labour cost estimate. Use for questions about shifts, schedule, roster, who's on today.",
    input_schema: {
      type: "object",
      properties: {
        week: { type: "string", enum: ["current", "next"], description: "Which week's roster (default: current)" },
      },
    },
  },
  {
    name: "get_finance_summary",
    description: "Get income vs expenses, net profit, cost ratios, and GST summary. Use for questions about profit, expenses, costs, margins, how much the business is spending, GST, BAS.",
    input_schema: {
      type: "object",
      properties: {
        period: { type: "string", enum: ["this_month", "last_month", "this_quarter", "this_year", "last_30_days", "custom"], description: "Time period" },
        from: { type: "string", description: "Start date YYYY-MM-DD (custom only)" },
        to: { type: "string", description: "End date YYYY-MM-DD (custom only)" },
      },
      required: ["period"],
    },
  },
  {
    name: "get_expense_breakdown",
    description: "Get detailed expense breakdown by category (labour, COGS, rent, utilities, etc). Use when asked about specific costs, where money is going, cost breakdown.",
    input_schema: {
      type: "object",
      properties: {
        period: { type: "string", enum: ["this_month", "last_month", "last_30_days", "this_year"], description: "Time period" },
        category: { type: "string", description: "Specific expense category to drill into (e.g. 'labour-costs', 'cogs', 'rent-occupancy')" },
      },
      required: ["period"],
    },
  },
  {
    name: "get_availability_status",
    description: "Get pending staff availability and leave requests. Use when asked about who's available, leave requests, upcoming absences.",
    input_schema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["pending", "approved", "all"], description: "Filter by status (default: pending)" },
      },
    },
  },
  {
    name: "get_stock_movements",
    description: "Get recent stock-in and stock-out transactions. Use when asked about stock usage, consumption, deliveries, waste, what was used today.",
    input_schema: {
      type: "object",
      properties: {
        type: { type: "string", enum: ["stock-in", "stock-out", "all"], description: "Transaction type filter" },
        days: { type: "integer", description: "Number of days to look back (default 7)" },
      },
    },
  },
];

/* ═══════════════════ DATE HELPERS ═══════════════════ */

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

function dateRange(period, from, to) {
  const today = new Date();
  const fmt = (d) => d.toISOString().slice(0, 10);

  switch (period) {
    case "today": return { from: fmt(today), to: fmt(today) };
    case "yesterday": { const d = new Date(today); d.setDate(d.getDate() - 1); return { from: fmt(d), to: fmt(d) }; }
    case "this_week": { const d = new Date(today); const day = d.getDay(); d.setDate(d.getDate() - (day === 0 ? 6 : day - 1)); return { from: fmt(d), to: fmt(today) }; }
    case "last_week": { const d = new Date(today); const day = d.getDay(); d.setDate(d.getDate() - (day === 0 ? 6 : day - 1) - 7); const end = new Date(d); end.setDate(end.getDate() + 6); return { from: fmt(d), to: fmt(end) }; }
    case "this_month": return { from: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-01`, to: fmt(today) };
    case "last_month": { const d = new Date(today.getFullYear(), today.getMonth() - 1, 1); const end = new Date(today.getFullYear(), today.getMonth(), 0); return { from: fmt(d), to: fmt(end) }; }
    case "last_30_days": { const d = new Date(today); d.setDate(d.getDate() - 30); return { from: fmt(d), to: fmt(today) }; }
    case "this_quarter": { const qStart = new Date(today.getFullYear(), Math.floor(today.getMonth() / 3) * 3, 1); return { from: fmt(qStart), to: fmt(today) }; }
    case "this_year": return { from: `${today.getFullYear()}-01-01`, to: fmt(today) };
    case "custom": return { from: from || fmt(today), to: to || fmt(today) };
    default: return { from: fmt(today), to: fmt(today) };
  }
}

/* ═══════════════════ TOOL HANDLERS ═══════════════════ */

export async function executeTool(toolName, input) {
  switch (toolName) {
    case "get_sales_summary": return getSalesSummary(input);
    case "get_top_sellers": return getTopSellers(input);
    case "get_inventory_status": return getInventoryStatus(input);
    case "get_staff_overview": return getStaffOverview(input);
    case "get_roster_summary": return getRosterSummary(input);
    case "get_finance_summary": return getFinanceSummary(input);
    case "get_expense_breakdown": return getExpenseBreakdown(input);
    case "get_availability_status": return getAvailabilityStatus(input);
    case "get_stock_movements": return getStockMovements(input);
    default: return { error: `Unknown tool: ${toolName}` };
  }
}

async function getSalesSummary({ period, from, to }) {
  const range = dateRange(period, from, to);
  const { rows } = await query(
    `SELECT date, type, category, subcategory, amount FROM finance_entries
     WHERE active = TRUE AND type = 'income' AND date >= $1 AND date <= $2 ORDER BY date`,
    [range.from, range.to]
  );

  const totalRevenue = rows.reduce((s, r) => s + parseFloat(r.amount), 0);
  const dailyMap = {};
  for (const r of rows) {
    const d = r.date instanceof Date ? r.date.toISOString().slice(0, 10) : r.date;
    dailyMap[d] = (dailyMap[d] || 0) + parseFloat(r.amount);
  }
  const dailyBreakdown = Object.entries(dailyMap).sort(([a], [b]) => b.localeCompare(a)).slice(0, 10);
  const topDay = dailyBreakdown.sort(([, a], [, b]) => b - a)[0];

  return {
    period: `${range.from} to ${range.to}`,
    totalRevenue: Math.round(totalRevenue * 100) / 100,
    totalEntries: rows.length,
    averageDailyRevenue: dailyBreakdown.length ? Math.round((totalRevenue / dailyBreakdown.length) * 100) / 100 : 0,
    topDay: topDay ? { date: topDay[0], revenue: Math.round(topDay[1] * 100) / 100 } : null,
    recentDays: dailyBreakdown.slice(0, 7).map(([date, total]) => ({ date, total: Math.round(total * 100) / 100 })),
  };
}

async function getTopSellers({ period, limit = 5 }) {
  const range = dateRange(period);
  const { rows } = await query(
    `SELECT category, subcategory, SUM(amount) AS total, COUNT(*) AS entries
     FROM finance_entries WHERE active = TRUE AND type = 'income' AND date >= $1 AND date <= $2
     GROUP BY category, subcategory ORDER BY total DESC LIMIT $3`,
    [range.from, range.to, limit]
  );
  return {
    period: `${range.from} to ${range.to}`,
    topSellers: rows.map((r) => ({
      category: r.category, subcategory: r.subcategory,
      total: Math.round(parseFloat(r.total) * 100) / 100, entries: parseInt(r.entries),
    })),
  };
}

async function getInventoryStatus({ filter = "all", category }) {
  let sql = "SELECT * FROM inventory_items WHERE active = TRUE";
  const params = [];
  if (category) { params.push(category); sql += ` AND category = $${params.length}`; }
  sql += " ORDER BY current_stock ASC";

  const { rows } = await query(sql, params);
  const items = rows.map((r) => {
    const cs = parseFloat(r.current_stock);
    const ms = parseFloat(r.min_stock);
    let status = "ok";
    if (cs <= 0) status = "out-of-stock";
    else if (ms > 0 && cs <= ms * 0.5) status = "critical";
    else if (ms > 0 && cs <= ms) status = "low";
    return { name: r.name, unit: r.unit, category: r.category, currentStock: cs, minStock: ms, status, costPerUnit: parseFloat(r.cost_per_unit), supplier: r.supplier };
  });

  const filtered = filter === "all" ? items : items.filter((i) => i.status === filter);
  const counts = { total: items.length, "out-of-stock": items.filter((i) => i.status === "out-of-stock").length, critical: items.filter((i) => i.status === "critical").length, low: items.filter((i) => i.status === "low").length, ok: items.filter((i) => i.status === "ok").length };

  return { statusCounts: counts, items: filtered.slice(0, 20) };
}

async function getStaffOverview({ include_shifts }) {
  const { rows: staff } = await query("SELECT id, name, role, employment_type, base_hourly_rate, branch FROM staff WHERE active = TRUE ORDER BY name");

  const byType = { "full-time": 0, "part-time": 0, casual: 0 };
  const estWeeklyPayroll = staff.reduce((s, m) => {
    byType[m.employment_type] = (byType[m.employment_type] || 0) + 1;
    const hrs = m.employment_type === "full-time" ? 38 : m.employment_type === "part-time" ? 25 : 20;
    return s + parseFloat(m.base_hourly_rate) * hrs;
  }, 0);

  const result = {
    totalStaff: staff.length,
    byEmploymentType: byType,
    estimatedWeeklyPayroll: Math.round(estWeeklyPayroll * 100) / 100,
    staff: staff.map((s) => ({ name: s.name, role: s.role, type: s.employment_type, rate: parseFloat(s.base_hourly_rate), branch: s.branch })),
  };

  if (include_shifts) {
    const today = new Date();
    const day = today.getDay();
    const monday = new Date(today); monday.setDate(today.getDate() - (day === 0 ? 6 : day - 1));
    const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6);
    const { rows: shifts } = await query(
      "SELECT staff_id, COUNT(*) AS shift_count FROM roster_shifts WHERE date >= $1 AND date <= $2 GROUP BY staff_id",
      [monday.toISOString().slice(0, 10), sunday.toISOString().slice(0, 10)]
    );
    const shiftMap = Object.fromEntries(shifts.map((s) => [s.staff_id, parseInt(s.shift_count)]));
    result.staff = result.staff.map((s) => {
      const match = staff.find((st) => st.name === s.name);
      return { ...s, shiftsThisWeek: match ? (shiftMap[match.id] || 0) : 0 };
    });
  }

  return result;
}

async function getRosterSummary({ week = "current" }) {
  const today = new Date();
  const day = today.getDay();
  const monday = new Date(today);
  monday.setDate(today.getDate() - (day === 0 ? 6 : day - 1));
  if (week === "next") monday.setDate(monday.getDate() + 7);
  const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6);

  const mondayStr = monday.toISOString().slice(0, 10);
  const sundayStr = sunday.toISOString().slice(0, 10);

  const { rows: rosters } = await query("SELECT * FROM rosters WHERE week_start_date = $1 LIMIT 1", [mondayStr]);
  if (!rosters.length) return { week: `${mondayStr} to ${sundayStr}`, exists: false, message: "No roster created for this week." };

  const roster = rosters[0];
  const { rows: shifts } = await query(
    `SELECT rs.*, s.base_hourly_rate, s.employment_type FROM roster_shifts rs
     JOIN staff s ON s.id = rs.staff_id WHERE rs.roster_id = $1 ORDER BY rs.date, rs.start_time`,
    [roster.id]
  );

  let totalHours = 0;
  let totalCost = 0;
  const byDay = {};
  for (const s of shifts) {
    const st = s.start_time.slice(0, 5).split(":").map(Number);
    const et = s.end_time.slice(0, 5).split(":").map(Number);
    const hrs = Math.max(0, ((et[0] * 60 + et[1]) - (st[0] * 60 + st[1]) - (s.break_minutes || 0)) / 60);
    totalHours += hrs;
    totalCost += hrs * parseFloat(s.base_hourly_rate);
    const d = s.date instanceof Date ? s.date.toISOString().slice(0, 10) : s.date;
    if (!byDay[d]) byDay[d] = [];
    byDay[d].push({ staff: s.staff_name, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5), hours: Math.round(hrs * 10) / 10 });
  }

  return {
    week: `${mondayStr} to ${sundayStr}`,
    status: roster.status,
    totalShifts: shifts.length,
    totalHours: Math.round(totalHours * 10) / 10,
    estimatedLabourCost: Math.round(totalCost * 100) / 100,
    uniqueStaff: new Set(shifts.map((s) => s.staff_id)).size,
    byDay,
  };
}

async function getFinanceSummary({ period, from, to }) {
  const range = dateRange(period, from, to);
  const { rows } = await query(
    "SELECT type, category, amount, gst_included FROM finance_entries WHERE active = TRUE AND date >= $1 AND date <= $2",
    [range.from, range.to]
  );

  const income = rows.filter((r) => r.type === "income");
  const expenses = rows.filter((r) => r.type === "expense");
  const totalIncome = income.reduce((s, r) => s + parseFloat(r.amount), 0);
  const totalExpenses = expenses.reduce((s, r) => s + parseFloat(r.amount), 0);
  const netProfit = totalIncome - totalExpenses;

  const labourCost = expenses.filter((r) => r.category === "labour-costs").reduce((s, r) => s + parseFloat(r.amount), 0);
  const cogsCost = expenses.filter((r) => r.category === "cogs").reduce((s, r) => s + parseFloat(r.amount), 0);
  const rentCost = expenses.filter((r) => r.category === "rent-occupancy").reduce((s, r) => s + parseFloat(r.amount), 0);

  const gstIncome = income.filter((r) => r.gst_included).reduce((s, r) => s + parseFloat(r.amount), 0);
  const gstExpenses = expenses.filter((r) => r.gst_included).reduce((s, r) => s + parseFloat(r.amount), 0);

  return {
    period: `${range.from} to ${range.to}`,
    totalIncome: Math.round(totalIncome * 100) / 100,
    totalExpenses: Math.round(totalExpenses * 100) / 100,
    netProfit: Math.round(netProfit * 100) / 100,
    profitMargin: totalIncome > 0 ? Math.round((netProfit / totalIncome) * 10000) / 100 : 0,
    ratios: totalIncome > 0 ? {
      labourPercent: Math.round((labourCost / totalIncome) * 10000) / 100,
      cogsPercent: Math.round((cogsCost / totalIncome) * 10000) / 100,
      rentPercent: Math.round((rentCost / totalIncome) * 10000) / 100,
    } : null,
    gst: {
      collected: Math.round((gstIncome / 11) * 100) / 100,
      paid: Math.round((gstExpenses / 11) * 100) / 100,
      owing: Math.round(((gstIncome - gstExpenses) / 11) * 100) / 100,
    },
  };
}

async function getExpenseBreakdown({ period, category }) {
  const range = dateRange(period);
  let sql = "SELECT category, subcategory, SUM(amount) AS total, COUNT(*) AS entries FROM finance_entries WHERE active = TRUE AND type = 'expense' AND date >= $1 AND date <= $2";
  const params = [range.from, range.to];
  if (category) { params.push(category); sql += ` AND category = $${params.length}`; }
  sql += " GROUP BY category, subcategory ORDER BY total DESC";

  const { rows } = await query(sql, params);
  const totalExpenses = rows.reduce((s, r) => s + parseFloat(r.total), 0);

  return {
    period: `${range.from} to ${range.to}`,
    totalExpenses: Math.round(totalExpenses * 100) / 100,
    breakdown: rows.map((r) => ({
      category: r.category, subcategory: r.subcategory,
      total: Math.round(parseFloat(r.total) * 100) / 100,
      entries: parseInt(r.entries),
      percent: totalExpenses > 0 ? Math.round((parseFloat(r.total) / totalExpenses) * 10000) / 100 : 0,
    })),
  };
}

async function getAvailabilityStatus({ status = "pending" }) {
  let sql = "SELECT * FROM availability_submissions WHERE 1=1";
  const params = [];
  if (status !== "all") { params.push(status); sql += ` AND status = $${params.length}`; }
  sql += " ORDER BY submitted_at DESC LIMIT 20";

  const { rows } = await query(sql, params);
  return {
    total: rows.length,
    submissions: rows.map((r) => ({
      staffName: r.staff_name, type: r.type,
      dateFrom: r.date_from instanceof Date ? r.date_from.toISOString().slice(0, 10) : r.date_from,
      dateTo: r.date_to instanceof Date ? r.date_to.toISOString().slice(0, 10) : r.date_to,
      reason: r.reason, status: r.status, notes: r.notes,
    })),
  };
}

async function getStockMovements({ type = "all", days = 7 }) {
  const since = new Date(); since.setDate(since.getDate() - days);
  let sql = "SELECT * FROM inventory_transactions WHERE active = TRUE AND date >= $1";
  const params = [since.toISOString().slice(0, 10)];
  if (type !== "all") { params.push(type); sql += ` AND type = $${params.length}`; }
  sql += " ORDER BY date DESC, created_at DESC LIMIT 30";

  const { rows } = await query(sql, params);
  const totalIn = rows.filter((r) => r.type === "stock-in").reduce((s, r) => s + parseFloat(r.total_cost), 0);
  const totalOut = rows.filter((r) => r.type === "stock-out").reduce((s, r) => s + parseFloat(r.total_cost), 0);

  return {
    period: `Last ${days} days`,
    totalStockInValue: Math.round(totalIn * 100) / 100,
    totalStockOutValue: Math.round(totalOut * 100) / 100,
    transactions: rows.map((r) => ({
      itemName: r.item_name, type: r.type, quantity: parseFloat(r.quantity), unit: r.unit,
      totalCost: parseFloat(r.total_cost), reason: r.reason,
      date: r.date instanceof Date ? r.date.toISOString().slice(0, 10) : r.date,
    })),
  };
}
