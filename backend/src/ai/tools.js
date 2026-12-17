/**
 * The assistant's tools: read-only views of the business that the language
 * model (or the local analyst) can call to answer a question.
 *
 * Every tool validates its input, runs fixed parameterised queries, and
 * returns a small JSON summary. There is no tool that writes data or runs
 * free-form SQL, so nothing typed into the chat can change or exfiltrate
 * anything beyond these summaries.
 */
import { z } from "zod";
import { query } from "../db/pool.js";
import { DORMANT_AFTER_DAYS } from "../services/customerService.js";
import {
  getBranchComparison,
  getCategoryMix,
  getChannelMix,
  getForecast,
  getHourlyProfile,
  getSummary,
  getTimeseries,
  getTopProducts,
} from "../services/salesAnalytics.js";
import {
  PERIODS as REPORTING_PERIODS,
  addDays,
  isDateString,
  resolvePeriod,
  startOfWeek,
  today,
} from "../utils/dates.js";
import { percentOf, round1, round2 } from "../utils/money.js";
import { calculateShiftPay } from "../utils/penaltyRates.js";

const PERIODS = [...REPORTING_PERIODS, "custom"];

const periodProperty = {
  type: "string",
  enum: PERIODS,
  description: "Reporting period. Use 'custom' with from/to for specific dates.",
};
const fromProperty = { type: "string", description: "Start date YYYY-MM-DD (custom period only)" };
const toProperty = { type: "string", description: "End date YYYY-MM-DD (custom period only)" };

const periodInput = z.object({
  period: z.enum(PERIODS).default("this_month"),
  from: z.string().refine(isDateString).optional(),
  to: z.string().refine(isDateString).optional(),
});

function rangeOf(input) {
  const range = resolvePeriod(input.period, { from: input.from, to: input.to });
  return range.from <= range.to ? range : { from: range.to, to: range.from };
}

const describe = (range) => (range.from === range.to ? range.from : `${range.from} to ${range.to}`);

/* ═══════════════════ Tool implementations ═══════════════════ */

async function salesSummary(input) {
  const range = rangeOf(input);
  const [summary, daily] = await Promise.all([getSummary(range), getTimeseries(range, "day")]);
  const tradingDays = daily.filter((day) => day.orders > 0);
  const best = tradingDays.reduce((top, day) => (!top || day.revenue > top.revenue ? day : top), null);
  const worst = tradingDays.reduce((low, day) => (!low || day.revenue < low.revenue ? day : low), null);
  return {
    period: describe(range),
    comparedWith: describe(summary.previousRange),
    revenue: summary.revenue,
    orders: summary.orders,
    averageOrderValue: summary.avgOrderValue,
    averageDailyRevenue: summary.avgDailyRevenue,
    grossProfit: summary.grossProfit,
    grossMarginPercent: summary.grossMarginPct,
    changeVsPreviousPeriodPercent: summary.change,
    discountsGiven: summary.discounts,
    refunds: summary.refunds,
    bestDay: best && { date: best.date, revenue: best.revenue, orders: best.orders },
    quietestDay: worst && { date: worst.date, revenue: worst.revenue, orders: worst.orders },
    recentDays: daily
      .slice(-7)
      .map((day) => ({ date: day.date, day: day.day, revenue: day.revenue, orders: day.orders })),
  };
}

async function topSellers(input) {
  const range = rangeOf(input);
  const products = await getTopProducts(range, { limit: input.limit, sort: input.sort });
  return {
    period: describe(range),
    rankedBy: input.sort,
    products: products.map((product) => ({
      name: product.name,
      category: product.category,
      unitsSold: product.units,
      revenue: product.revenue,
      grossProfit: product.grossProfit,
      marginPercent: product.marginPct,
      shareOfSalesPercent: product.sharePct,
      unitsChangeVsPreviousPeriodPercent: product.unitsChangePct,
    })),
  };
}

async function salesByHour(input) {
  const range = rangeOf(input);
  const hours = await getHourlyProfile(range);
  const ranked = [...hours].sort((a, b) => b.sales - a.sales);
  return {
    period: describe(range),
    note: "Average per trading day",
    hours: hours.map((hour) => ({ time: hour.time, averageSales: hour.sales, averageOrders: hour.orders })),
    peakHours: ranked.slice(0, 3).map((hour) => hour.time),
    quietestHours: ranked
      .slice(-3)
      .reverse()
      .map((hour) => hour.time),
  };
}

async function salesBreakdown(input) {
  const range = rangeOf(input);
  const loaders = { channel: getChannelMix, category: getCategoryMix, branch: getBranchComparison };
  const rows = await loaders[input.by](range);
  return {
    period: describe(range),
    by: input.by,
    rows: rows.map((row) => ({
      name: row.name,
      revenue: row.revenue,
      orders: row.orders,
      units: row.units,
      averageOrderValue: row.avgOrderValue,
      shareOfSalesPercent: row.sharePct,
      marginPercent: row.marginPct,
      growthVsPreviousPeriodPercent: row.growthPct,
    })),
  };
}

async function salesForecast(input) {
  const forecast = await getForecast({ days: input.days });
  return {
    method: forecast.method,
    recentTrendPercent: forecast.trendPct,
    totalForecast: forecast.weekTotal,
    days: forecast.days.map((day) => ({
      date: day.date,
      day: day.day,
      forecastRevenue: day.predicted,
      likelyRange: [day.low, day.high],
      forecastOrders: day.predictedOrders,
      actualSoFar: day.actual,
      publicHoliday: day.holidayName,
    })),
  };
}

async function customerInsights(input) {
  const reference = today();
  const dormantBefore = addDays(reference, -DORMANT_AFTER_DAYS);
  const [overview, segments] = await Promise.all([
    query(
      `SELECT COUNT(*)::int AS total, COALESCE(SUM(total_spent), 0)::float8 AS lifetime_value,
              COALESCE(AVG(visits), 0)::float8 AS avg_visits,
              COUNT(*) FILTER (WHERE joined_on >= $1)::int AS joined_last_30_days,
              COUNT(*) FILTER (WHERE visits >= 3 AND last_visit < $2)::int AS lapsed
       FROM customers WHERE active`,
      [addDays(reference, -30), dormantBefore],
    ),
    query(
      `SELECT segment, COUNT(*)::int AS customers, COALESCE(SUM(total_spent), 0)::float8 AS spent
       FROM customers WHERE active GROUP BY segment ORDER BY spent DESC`,
    ),
  ]);
  const result = {
    totalMembers: overview.rows[0].total,
    lifetimeValue: round2(overview.rows[0].lifetime_value),
    averageVisits: round1(overview.rows[0].avg_visits),
    joinedLast30Days: overview.rows[0].joined_last_30_days,
    lapsedRegulars: overview.rows[0].lapsed,
    lapsedDefinition: `3+ visits and none in the last ${DORMANT_AFTER_DAYS} days`,
    tiers: segments.rows.map((row) => ({
      tier: row.segment,
      customers: row.customers,
      lifetimeSpend: round2(row.spent),
      shareOfSpendPercent: percentOf(row.spent, overview.rows[0].lifetime_value),
    })),
  };

  if (input.focus === "top" || input.focus === "lapsed") {
    const lapsed = input.focus === "lapsed";
    const { rows } = await query(
      `SELECT name, segment, visits, total_spent, last_visit, favorite FROM customers
       WHERE active ${lapsed ? "AND visits >= 3 AND last_visit < $2" : ""}
       ORDER BY total_spent DESC LIMIT $1`,
      lapsed ? [input.limit, dormantBefore] : [input.limit],
    );
    result[lapsed ? "lapsedCustomers" : "topCustomers"] = rows.map((row) => ({
      name: row.name,
      tier: row.segment,
      visits: row.visits,
      lifetimeSpend: row.total_spent,
      lastVisit: row.last_visit,
      favourite: row.favorite,
    }));
  }
  return result;
}

function stockStatus(current, minimum) {
  if (current <= 0) return "out-of-stock";
  if (minimum > 0 && current <= minimum * 0.5) return "critical";
  if (minimum > 0 && current <= minimum) return "low";
  return "ok";
}

async function inventoryStatus(input) {
  const params = [];
  let sql = "SELECT * FROM inventory_items WHERE active";
  if (input.category) {
    params.push(input.category);
    sql += ` AND category = $${params.length}`;
  }
  const { rows } = await query(`${sql} ORDER BY current_stock / NULLIF(min_stock, 0) NULLS LAST`, params);
  const items = rows.map((row) => ({
    name: row.name,
    category: row.category,
    onHand: row.current_stock,
    minimum: row.min_stock,
    unit: row.unit,
    status: stockStatus(row.current_stock, row.min_stock),
    supplier: row.supplier,
    stockValue: round2(row.current_stock * row.cost_per_unit),
  }));
  const counts = { "out-of-stock": 0, critical: 0, low: 0, ok: 0 };
  for (const item of items) counts[item.status] += 1;
  const filtered =
    input.filter === "all"
      ? items
      : input.filter === "attention"
        ? items.filter((item) => item.status !== "ok")
        : items.filter((item) => item.status === input.filter);
  return {
    totalItems: items.length,
    statusCounts: counts,
    totalStockValue: round2(items.reduce((sum, item) => sum + item.stockValue, 0)),
    items: filtered.slice(0, 25),
  };
}

async function stockMovements(input) {
  const since = addDays(today(), -input.days);
  const params = [since];
  let sql = "SELECT * FROM inventory_transactions WHERE active AND date >= $1";
  if (input.type !== "all") {
    params.push(input.type);
    sql += ` AND type = $${params.length}`;
  }
  const { rows } = await query(`${sql} ORDER BY date DESC, created_at DESC LIMIT 40`, params);
  const total = (type) =>
    round2(rows.filter((row) => row.type === type).reduce((sum, row) => sum + row.total_cost, 0));
  const waste = rows.filter((row) => ["waste-spoilage", "breakage", "theft-loss"].includes(row.reason));
  return {
    period: `Last ${input.days} days`,
    stockInValue: total("stock-in"),
    stockOutValue: total("stock-out"),
    wasteValue: round2(waste.reduce((sum, row) => sum + row.total_cost, 0)),
    movements: rows.slice(0, 20).map((row) => ({
      date: row.date,
      item: row.item_name,
      type: row.type,
      quantity: row.quantity,
      unit: row.unit,
      value: row.total_cost,
      reason: row.reason,
    })),
  };
}

async function staffOverview() {
  const monday = startOfWeek(today());
  const [staff, shifts] = await Promise.all([
    query(
      "SELECT id, name, role, employment_type, base_hourly_rate, branch FROM staff WHERE active = TRUE ORDER BY name",
    ),
    query(
      "SELECT staff_id, COUNT(*)::int AS shifts FROM roster_shifts WHERE date BETWEEN $1 AND $2 GROUP BY staff_id",
      [monday, addDays(monday, 6)],
    ),
  ]);
  const shiftsByStaff = new Map(shifts.rows.map((row) => [row.staff_id, row.shifts]));
  const byType = { "full-time": 0, "part-time": 0, casual: 0 };
  for (const member of staff.rows) byType[member.employment_type] += 1;
  return {
    totalStaff: staff.rows.length,
    byEmploymentType: byType,
    staff: staff.rows.map((member) => ({
      name: member.name,
      role: member.role,
      employment: member.employment_type,
      hourlyRate: member.base_hourly_rate,
      branch: member.branch,
      shiftsThisWeek: shiftsByStaff.get(member.id) ?? 0,
    })),
  };
}

async function rosterSummary(input) {
  const monday = addDays(startOfWeek(today()), input.week === "next" ? 7 : 0);
  const sunday = addDays(monday, 6);
  const { rows: rosters } = await query("SELECT id, branch, status FROM rosters WHERE week_start_date = $1", [
    monday,
  ]);
  if (!rosters.length) {
    return {
      week: `${monday} to ${sunday}`,
      exists: false,
      message: "No roster has been created for this week.",
    };
  }
  const { rows: shifts } = await query(
    `SELECT rs.*, s.base_hourly_rate, s.employment_type FROM roster_shifts rs
     JOIN staff s ON s.id = rs.staff_id
     WHERE rs.roster_id = ANY($1::uuid[]) ORDER BY rs.date, rs.start_time`,
    [rosters.map((roster) => roster.id)],
  );
  let hours = 0;
  let cost = 0;
  const byDay = {};
  for (const shift of shifts) {
    const pay = calculateShiftPay({
      date: shift.date,
      startTime: shift.start_time.slice(0, 5),
      endTime: shift.end_time.slice(0, 5),
      breakMinutes: shift.break_minutes || 0,
      baseHourlyRate: shift.base_hourly_rate,
      employmentType: shift.employment_type,
    });
    hours += pay.hoursWorked;
    cost += pay.grossPay;
    (byDay[shift.date] ??= []).push(
      `${shift.staff_name} ${shift.start_time.slice(0, 5)}–${shift.end_time.slice(0, 5)}`,
    );
  }
  return {
    week: `${monday} to ${sunday}`,
    exists: true,
    status: rosters.map((roster) => `${roster.branch}: ${roster.status}`).join(", "),
    totalShifts: shifts.length,
    totalHours: round1(hours),
    estimatedWages: round2(cost),
    staffRostered: new Set(shifts.map((shift) => shift.staff_id)).size,
    today: byDay[today()] ?? [],
    byDay,
  };
}

async function availabilityStatus(input) {
  const params = [];
  let sql = "SELECT * FROM availability_submissions WHERE TRUE";
  if (input.status !== "all") {
    params.push(input.status);
    sql += ` AND status = $${params.length}`;
  }
  const { rows } = await query(`${sql} ORDER BY submitted_at DESC LIMIT 20`, params);
  return {
    count: rows.length,
    requests: rows.map((row) => ({
      staff: row.staff_name,
      type: row.type,
      from: row.date_from,
      to: row.date_to,
      reason: row.reason,
      status: row.status,
    })),
  };
}

async function financeSummary(input) {
  const range = rangeOf(input);
  const { rows } = await query(
    `SELECT type, category, SUM(amount)::float8 AS total,
            SUM(amount) FILTER (WHERE gst_included)::float8 AS with_gst
     FROM finance_entries WHERE active AND date BETWEEN $1 AND $2 GROUP BY type, category`,
    [range.from, range.to],
  );
  const income = rows.filter((row) => row.type === "income");
  const expenses = rows.filter((row) => row.type === "expense");
  const sum = (list, key = "total") => list.reduce((total, row) => total + (row[key] ?? 0), 0);
  const totalIncome = sum(income);
  const totalExpenses = sum(expenses);
  const category = (key) => expenses.find((row) => row.category === key)?.total ?? 0;
  return {
    period: describe(range),
    income: round2(totalIncome),
    expenses: round2(totalExpenses),
    netProfit: round2(totalIncome - totalExpenses),
    netMarginPercent: percentOf(totalIncome - totalExpenses, totalIncome),
    costRatiosPercentOfIncome: {
      labour: percentOf(category("labour-costs"), totalIncome),
      costOfGoods: percentOf(category("cogs"), totalIncome),
      rent: percentOf(category("rent-occupancy"), totalIncome),
    },
    benchmarks: "Healthy cafes: labour 28–35%, cost of goods 25–35%, rent 10–15% of income",
    gst: {
      collectedOnSales: round2(sum(income, "with_gst") / 11),
      creditsOnPurchases: round2(sum(expenses, "with_gst") / 11),
      netPayable: round2((sum(income, "with_gst") - sum(expenses, "with_gst")) / 11),
    },
  };
}

async function expenseBreakdown(input) {
  const range = rangeOf(input);
  const params = [range.from, range.to];
  let sql = `SELECT category, subcategory, SUM(amount)::float8 AS total, COUNT(*)::int AS entries
             FROM finance_entries WHERE active AND type = 'expense' AND date BETWEEN $1 AND $2`;
  if (input.category) {
    params.push(input.category);
    sql += ` AND category = $${params.length}`;
  }
  const { rows } = await query(`${sql} GROUP BY category, subcategory ORDER BY total DESC LIMIT 25`, params);
  const total = rows.reduce((sum, row) => sum + row.total, 0);
  return {
    period: describe(range),
    totalExpenses: round2(total),
    lines: rows.map((row) => ({
      category: row.category,
      line: row.subcategory,
      amount: round2(row.total),
      shareOfExpensesPercent: percentOf(row.total, total),
    })),
  };
}

async function invoicesDue() {
  const reference = today();
  const { rows } = await query(
    `SELECT supplier, invoice_number, amount, due_date FROM invoices WHERE status = 'pending' ORDER BY due_date LIMIT 25`,
  );
  const overdue = rows.filter((row) => row.due_date < reference);
  return {
    unpaidCount: rows.length,
    unpaidTotal: round2(rows.reduce((sum, row) => sum + row.amount, 0)),
    overdueCount: overdue.length,
    overdueTotal: round2(overdue.reduce((sum, row) => sum + row.amount, 0)),
    invoices: rows.map((row) => ({
      supplier: row.supplier,
      number: row.invoice_number,
      amount: row.amount,
      dueDate: row.due_date,
      overdue: row.due_date < reference,
    })),
  };
}

async function campaignPerformance() {
  const { rows } = await query(
    `SELECT c.name, c.platform, c.status, c.start_date, c.end_date, c.spent, c.impressions, c.clicks, c.promo_code,
            COALESCE(r.conversions, 0)::int AS conversions, COALESCE(r.revenue, 0)::float8 AS revenue
     FROM campaigns c
     LEFT JOIN LATERAL (
       SELECT COUNT(*) AS conversions, SUM(o.total) AS revenue FROM orders o
       WHERE c.promo_code IS NOT NULL AND upper(o.promo_code) = upper(c.promo_code) AND o.status = 'completed'
         AND o.business_date >= c.start_date AND (c.end_date IS NULL OR o.business_date <= c.end_date)
     ) r ON TRUE
     ORDER BY c.start_date DESC LIMIT 12`,
  );
  return {
    campaigns: rows.map((row) => ({
      name: row.name,
      platform: row.platform,
      status: row.status,
      ran: `${row.start_date} to ${row.end_date ?? "ongoing"}`,
      spent: row.spent,
      impressions: row.impressions,
      clicks: row.clicks,
      ordersUsingPromoCode: row.conversions,
      revenueFromPromoCode: round2(row.revenue),
      returnOnAdSpend: row.spent > 0 ? round2(row.revenue / row.spent) : null,
    })),
  };
}

/* ═══════════════════ Registry ═══════════════════ */

const TOOLS = [
  {
    name: "get_sales_summary",
    description:
      "Revenue, order count, average order value, gross margin and the change against the previous period. Use for any question about how sales or the business are going.",
    properties: { period: periodProperty, from: fromProperty, to: toProperty },
    required: ["period"],
    schema: periodInput,
    run: salesSummary,
  },
  {
    name: "get_top_sellers",
    description:
      "Best-selling products ranked by revenue, units or profit, with margin and trend. Use for best sellers, popular items, what to promote, or which products make the most money.",
    properties: {
      period: periodProperty,
      from: fromProperty,
      to: toProperty,
      limit: { type: "integer", description: "How many products (default 8, max 20)" },
      sort: {
        type: "string",
        enum: ["revenue", "units", "profit"],
        description: "Ranking measure (default revenue)",
      },
    },
    required: ["period"],
    schema: periodInput.extend({
      limit: z.coerce.number().int().min(1).max(20).default(8),
      sort: z.enum(["revenue", "units", "profit"]).default("revenue"),
    }),
    run: topSellers,
  },
  {
    name: "get_sales_by_hour",
    description:
      "Average sales and orders for each hour of the trading day, with peak and quiet hours. Use for busiest times, slow periods, staffing by time of day.",
    properties: { period: periodProperty, from: fromProperty, to: toProperty },
    required: ["period"],
    schema: periodInput.extend({ period: z.enum(PERIODS).default("last_30_days") }),
    run: salesByHour,
  },
  {
    name: "get_sales_breakdown",
    description:
      "Sales split by channel (dine in, takeaway, delivery platforms), by product category, or by branch. Use for comparisons between branches, channels or categories.",
    properties: {
      by: { type: "string", enum: ["channel", "category", "branch"], description: "Dimension to split by" },
      period: periodProperty,
      from: fromProperty,
      to: toProperty,
    },
    required: ["by", "period"],
    schema: periodInput.extend({ by: z.enum(["channel", "category", "branch"]) }),
    run: salesBreakdown,
  },
  {
    name: "get_sales_forecast",
    description:
      "Projected revenue for the coming days, based on same-weekday history and the recent trend. Use for predictions, expectations for the weekend, or planning.",
    properties: { days: { type: "integer", description: "Days ahead including today (default 7, max 14)" } },
    required: [],
    schema: z.object({ days: z.coerce.number().int().min(1).max(14).default(7) }),
    run: salesForecast,
  },
  {
    name: "get_customer_insights",
    description:
      "Loyalty member counts, tiers, lifetime value, new sign-ups and lapsed regulars. Use focus 'top' for the best customers or 'lapsed' for customers who have stopped visiting.",
    properties: {
      focus: {
        type: "string",
        enum: ["overview", "top", "lapsed"],
        description: "What to include (default overview)",
      },
      limit: { type: "integer", description: "How many customers to list (default 10)" },
    },
    required: [],
    schema: z.object({
      focus: z.enum(["overview", "top", "lapsed"]).default("overview"),
      limit: z.coerce.number().int().min(1).max(20).default(10),
    }),
    run: customerInsights,
  },
  {
    name: "get_inventory_status",
    description:
      "Stock on hand against minimum levels. Use for what is running low, what to reorder, or stock value.",
    properties: {
      filter: {
        type: "string",
        enum: ["attention", "all", "low", "critical", "out-of-stock"],
        description: "'attention' returns everything at or below minimum (default)",
      },
      category: { type: "string", description: "Stock category key such as 'coffee-tea' or 'milk-dairy'" },
    },
    required: [],
    schema: z.object({
      filter: z.enum(["attention", "all", "low", "critical", "out-of-stock"]).default("attention"),
      category: z.string().trim().max(50).optional(),
    }),
    run: inventoryStatus,
  },
  {
    name: "get_stock_movements",
    description:
      "Recent stock deliveries, usage and waste. Use for consumption, wastage or delivery questions.",
    properties: {
      type: {
        type: "string",
        enum: ["all", "stock-in", "stock-out"],
        description: "Movement type (default all)",
      },
      days: { type: "integer", description: "Days to look back (default 7, max 90)" },
    },
    required: [],
    schema: z.object({
      type: z.enum(["all", "stock-in", "stock-out"]).default("all"),
      days: z.coerce.number().int().min(1).max(90).default(7),
    }),
    run: stockMovements,
  },
  {
    name: "get_staff_overview",
    description: "Team size, roles, employment types, pay rates and shifts this week.",
    properties: {},
    required: [],
    schema: z.object({}),
    run: staffOverview,
  },
  {
    name: "get_roster_summary",
    description:
      "Who is rostered this week or next, total hours and estimated wages including penalty rates.",
    properties: {
      week: { type: "string", enum: ["current", "next"], description: "Which week (default current)" },
    },
    required: [],
    schema: z.object({ week: z.enum(["current", "next"]).default("current") }),
    run: rosterSummary,
  },
  {
    name: "get_availability_status",
    description: "Staff leave and availability requests.",
    properties: {
      status: {
        type: "string",
        enum: ["pending", "approved", "rejected", "all"],
        description: "Default pending",
      },
    },
    required: [],
    schema: z.object({ status: z.enum(["pending", "approved", "rejected", "all"]).default("pending") }),
    run: availabilityStatus,
  },
  {
    name: "get_finance_summary",
    description:
      "Income, expenses, net profit, cost ratios against cafe benchmarks, and GST position. Use for profit, margins, GST or BAS questions.",
    properties: { period: periodProperty, from: fromProperty, to: toProperty },
    required: ["period"],
    schema: periodInput,
    run: financeSummary,
  },
  {
    name: "get_expense_breakdown",
    description:
      "Expenses by category and line. Use for where money is going or a specific cost such as labour or rent.",
    properties: {
      period: periodProperty,
      from: fromProperty,
      to: toProperty,
      category: {
        type: "string",
        description: "Expense category key, e.g. 'labour-costs', 'cogs', 'rent-occupancy'",
      },
    },
    required: ["period"],
    schema: periodInput.extend({ category: z.string().trim().max(50).optional() }),
    run: expenseBreakdown,
  },
  {
    name: "get_invoices_due",
    description: "Unpaid and overdue supplier invoices.",
    properties: {},
    required: [],
    schema: z.object({}),
    run: invoicesDue,
  },
  {
    name: "get_campaign_performance",
    description: "Marketing campaigns with spend, reach, promo-code orders and return on ad spend.",
    properties: {},
    required: [],
    schema: z.object({}),
    run: campaignPerformance,
  },
];

const TOOLS_BY_NAME = new Map(TOOLS.map((tool) => [tool.name, tool]));

/** Tool definitions in the shape the Messages API expects. */
export const TOOL_DEFINITIONS = TOOLS.map((tool) => ({
  name: tool.name,
  description: tool.description,
  input_schema: { type: "object", properties: tool.properties, required: tool.required },
}));

export const TOOL_NAMES = TOOLS.map((tool) => tool.name);

/**
 * Run a tool by name. Input is validated first; unknown tools and bad input
 * are reported as data so the model can recover, never thrown.
 */
export async function executeTool(name, input) {
  const tool = TOOLS_BY_NAME.get(name);
  if (!tool) return { error: `Unknown tool: ${name}` };
  const parsed = tool.schema.safeParse(input ?? {});
  if (!parsed.success) {
    return { error: `Invalid input: ${parsed.error.issues.map((issue) => issue.message).join("; ")}` };
  }
  return tool.run(parsed.data);
}
