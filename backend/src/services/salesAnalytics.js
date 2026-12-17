/**
 * Read-side sales analytics, computed from completed orders.
 *
 * Every function takes an inclusive `{ from, to }` range of trading days and an
 * optional branch. Revenue is what customers paid (GST-inclusive); profit
 * figures are worked out on the GST-exclusive amount.
 */
import { query } from "../db/pool.js";
import {
  addDays,
  businessDateTimeToInstant,
  businessParts,
  dayOfWeek,
  eachDay,
  formatDate,
  hourLabel,
  previousRange,
  today,
  weekdayShort,
} from "../utils/dates.js";
import { isPublicHoliday } from "../utils/holidays.js";
import { percentChange, percentOf, round1, round2 } from "../utils/money.js";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const CHANNEL_LABELS = {
  "in-store": "Dine in",
  takeaway: "Takeaway",
  online: "Online order",
  "uber-eats": "Uber Eats",
  doordash: "DoorDash",
  menulog: "Menulog",
};

export const PAYMENT_LABELS = {
  card: "Card",
  "mobile-wallet": "Mobile wallet",
  cash: "Cash",
  "gift-card": "Gift card",
};

/**
 * The period to compare a range against.
 *
 * When the range ends today, today is still in progress, so the comparison
 * period stops at the same time of day on its own last day. Without that,
 * every morning would show sales "down 60%" against a full day.
 *
 * @param {{ from: string, to: string }} range
 * @returns {{ from: string, to: string, until: Date|null }}
 */
export function comparisonRange(range) {
  const previous = previousRange(range);
  const now = businessParts();
  const until = range.to === now.date ? businessDateTimeToInstant(previous.to, now.hour, now.minute) : null;
  return { ...previous, until };
}

/** WHERE clause shared by every query: completed orders in range, optionally one branch. */
function scope({ from, to, until = null }, branchId) {
  const params = [from, to];
  let sql = "o.status = 'completed' AND o.business_date BETWEEN $1 AND $2";
  if (until) {
    params.push(until.toISOString());
    sql += ` AND o.ordered_at <= $${params.length}`;
  }
  if (branchId) {
    params.push(branchId);
    sql += ` AND o.branch_id = $${params.length}`;
  }
  return { sql, params };
}

/** A line's share of what the customer actually paid, after order-level discounts and surcharges. */
const NET_LINE = "oi.line_total * o.total / NULLIF(o.subtotal, 0)";
/** GST-exclusive value of a line. */
const NET_LINE_EX_GST = `(${NET_LINE}) / (CASE WHEN oi.gst_free THEN 1 ELSE 1.1 END)`;

async function totals(range, branchId) {
  const { sql, params } = scope(range, branchId);
  const { rows } = await query(
    `SELECT COUNT(*)::int AS orders,
            COALESCE(SUM(o.total), 0)::float8 AS revenue,
            COALESCE(SUM(o.item_count), 0)::int AS items,
            COALESCE(SUM(o.cost_total), 0)::float8 AS cost,
            COALESCE(SUM(o.gst_total), 0)::float8 AS gst,
            COALESCE(SUM(o.discount_total), 0)::float8 AS discounts,
            COALESCE(SUM(o.surcharge_total), 0)::float8 AS surcharges,
            COUNT(*) FILTER (WHERE o.customer_id IS NOT NULL)::int AS member_orders,
            COUNT(DISTINCT o.customer_id)::int AS members,
            COUNT(DISTINCT o.business_date)::int AS trading_days
     FROM orders o WHERE ${sql}`,
    params,
  );
  const row = rows[0];
  const netRevenue = row.revenue - row.gst;
  const grossProfit = netRevenue - row.cost;
  return {
    revenue: round2(row.revenue),
    orders: row.orders,
    itemsSold: row.items,
    avgOrderValue: row.orders ? round2(row.revenue / row.orders) : 0,
    itemsPerOrder: row.orders ? round2(row.items / row.orders) : 0,
    costOfGoods: round2(row.cost),
    gst: round2(row.gst),
    grossProfit: round2(grossProfit),
    grossMarginPct: percentOf(grossProfit, netRevenue),
    discounts: round2(row.discounts),
    surcharges: round2(row.surcharges),
    memberOrders: row.member_orders,
    memberOrderPct: percentOf(row.member_orders, row.orders),
    activeMembers: row.members,
    tradingDays: row.trading_days,
    avgDailyRevenue: row.trading_days ? round2(row.revenue / row.trading_days) : 0,
  };
}

/** Headline numbers for a period, with the change against the period before it. */
export async function getSummary(range, branchId) {
  const previous = comparisonRange(range);
  const refundScope = scope(range, branchId);
  const [current, prior, refunds] = await Promise.all([
    totals(range, branchId),
    totals(previous, branchId),
    query(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(o.total), 0)::float8 AS amount
       FROM orders o WHERE ${refundScope.sql.replace("o.status = 'completed'", "o.status = 'refunded'")}`,
      refundScope.params,
    ),
  ]);
  return {
    range,
    previousRange: { from: previous.from, to: previous.to },
    // True when today is in the range and the comparison stops at the same time of day.
    comparedToSameTimeOfDay: Boolean(previous.until),
    ...current,
    refunds: { count: refunds.rows[0].count, amount: round2(refunds.rows[0].amount) },
    change: {
      revenue: percentChange(current.revenue, prior.revenue),
      orders: percentChange(current.orders, prior.orders),
      avgOrderValue: percentChange(current.avgOrderValue, prior.avgOrderValue),
      grossProfit: percentChange(current.grossProfit, prior.grossProfit),
      grossMarginPts:
        prior.orders && current.orders ? round1(current.grossMarginPct - prior.grossMarginPct) : null,
    },
    previous: { revenue: prior.revenue, orders: prior.orders, avgOrderValue: prior.avgOrderValue },
  };
}

function seriesPoint(row) {
  const netRevenue = row.revenue - row.gst;
  return {
    revenue: round2(row.revenue),
    orders: row.orders,
    avgOrderValue: row.orders ? round2(row.revenue / row.orders) : 0,
    costs: round2(row.cost),
    grossProfit: round2(netRevenue - row.cost),
  };
}

const EMPTY_POINT = { revenue: 0, orders: 0, avgOrderValue: 0, costs: 0, grossProfit: 0 };

/**
 * Revenue over time.
 * @param {"day"|"week"|"month"} interval
 */
export async function getTimeseries(range, interval = "day", branchId) {
  const { sql, params } = scope(range, branchId);
  const bucket = {
    day: "o.business_date",
    week: "date_trunc('week', o.business_date)::date",
    month: "date_trunc('month', o.business_date)::date",
  }[interval];

  const { rows } = await query(
    `SELECT ${bucket} AS period, COUNT(*)::int AS orders, SUM(o.total)::float8 AS revenue,
            SUM(o.cost_total)::float8 AS cost, SUM(o.gst_total)::float8 AS gst
     FROM orders o WHERE ${sql} GROUP BY 1 ORDER BY 1`,
    params,
  );

  if (interval === "day") {
    // Days with no sales still appear, as zeros.
    const byDate = new Map(rows.map((row) => [row.period, row]));
    return eachDay(range.from, range.to).map((date) => ({
      period: date,
      date,
      day: weekdayShort(date),
      label: formatDate(date, { day: "numeric", month: "short" }),
      ...(byDate.has(date) ? seriesPoint(byDate.get(date)) : EMPTY_POINT),
    }));
  }

  return rows.map((row) => ({
    period: interval === "month" ? row.period.slice(0, 7) : row.period,
    label:
      interval === "month"
        ? formatDate(row.period, { month: "short", year: "2-digit" })
        : `w/c ${formatDate(row.period, { day: "numeric", month: "short" })}`,
    month: formatDate(row.period, { month: "short" }),
    ...seriesPoint(row),
  }));
}

/** Average revenue and orders for each hour of the trading day. */
export async function getHourlyProfile(range, branchId) {
  const { sql, params } = scope(range, branchId);
  const { rows } = await query(
    `SELECT o.business_hour AS hour, SUM(o.total)::float8 AS revenue, COUNT(*)::int AS orders,
            (SELECT COUNT(DISTINCT o.business_date) FROM orders o WHERE ${sql})::int AS days
     FROM orders o WHERE ${sql} GROUP BY 1 ORDER BY 1`,
    params,
  );
  if (!rows.length) return [];
  const days = rows[0].days || 1;
  const byHour = new Map(rows.map((row) => [row.hour, row]));
  const first = rows[0].hour;
  const last = rows[rows.length - 1].hour;
  const profile = [];
  for (let hour = first; hour <= last; hour += 1) {
    const row = byHour.get(hour);
    profile.push({
      hour,
      time: hourLabel(hour),
      sales: row ? round2(row.revenue / days) : 0,
      orders: row ? round1(row.orders / days) : 0,
      totalSales: row ? round2(row.revenue) : 0,
      totalOrders: row ? row.orders : 0,
    });
  }
  return profile;
}

/** Average revenue for every weekday × hour cell — the "when are we busy" view. */
export async function getHeatmap(range, branchId) {
  const { sql, params } = scope(range, branchId);
  const { rows } = await query(
    `WITH days AS (
       SELECT EXTRACT(DOW FROM o.business_date)::int AS dow, COUNT(DISTINCT o.business_date)::int AS n
       FROM orders o WHERE ${sql} GROUP BY 1
     )
     SELECT EXTRACT(DOW FROM o.business_date)::int AS dow, o.business_hour AS hour,
            (SUM(o.total) / MAX(days.n))::float8 AS revenue, (COUNT(*)::float8 / MAX(days.n)) AS orders
     FROM orders o JOIN days ON days.dow = EXTRACT(DOW FROM o.business_date)::int
     WHERE ${sql} GROUP BY 1, 2 ORDER BY 1, 2`,
    params,
  );
  return rows.map((row) => ({
    dayOfWeek: row.dow,
    day: WEEKDAYS[row.dow],
    hour: row.hour,
    time: hourLabel(row.hour),
    revenue: round2(row.revenue),
    orders: round1(row.orders),
  }));
}

function withShare(rows, total) {
  return rows.map((row) => ({ ...row, sharePct: percentOf(row.revenue, total) }));
}

/** Revenue, units and margin by menu category, with growth on the comparison period. */
export async function getCategoryMix(range, branchId) {
  const { sql, params } = scope(range, branchId);
  const previous = scope(comparisonRange(range), branchId);
  const [{ rows }, prior] = await Promise.all([
    query(
      `SELECT oi.category, SUM(${NET_LINE})::float8 AS revenue, SUM(oi.quantity)::int AS units,
              SUM(${NET_LINE_EX_GST})::float8 AS net, SUM(oi.unit_cost * oi.quantity)::float8 AS cost
       FROM orders o JOIN order_items oi ON oi.order_id = o.id
       WHERE ${sql} GROUP BY 1 ORDER BY 2 DESC`,
      params,
    ),
    query(
      `SELECT oi.category, SUM(${NET_LINE})::float8 AS revenue
       FROM orders o JOIN order_items oi ON oi.order_id = o.id
       WHERE ${previous.sql} GROUP BY 1`,
      previous.params,
    ),
  ]);
  const priorRevenue = new Map(prior.rows.map((row) => [row.category, row.revenue]));
  const total = rows.reduce((sum, row) => sum + row.revenue, 0);
  return withShare(
    rows.map((row) => ({
      category: row.category,
      name: row.category,
      revenue: round2(row.revenue),
      value: round2(row.revenue),
      units: row.units,
      grossProfit: round2(row.net - row.cost),
      marginPct: percentOf(row.net - row.cost, row.net),
      growthPct: percentChange(row.revenue, priorRevenue.get(row.category) ?? 0),
    })),
    total,
  );
}

async function mixBy(column, labels, range, branchId) {
  const { sql, params } = scope(range, branchId);
  const { rows } = await query(
    `SELECT ${column} AS key, SUM(o.total)::float8 AS revenue, COUNT(*)::int AS orders
     FROM orders o WHERE ${sql} GROUP BY 1 ORDER BY 2 DESC`,
    params,
  );
  const total = rows.reduce((sum, row) => sum + row.revenue, 0);
  return withShare(
    rows.map((row) => ({
      key: row.key,
      name: labels[row.key] ?? row.key,
      revenue: round2(row.revenue),
      orders: row.orders,
      avgOrderValue: row.orders ? round2(row.revenue / row.orders) : 0,
    })),
    total,
  );
}

export const getChannelMix = (range, branchId) => mixBy("o.channel", CHANNEL_LABELS, range, branchId);
export const getPaymentMix = (range, branchId) => mixBy("o.payment_method", PAYMENT_LABELS, range, branchId);

/**
 * Product league table.
 * @param {{ limit?: number, sort?: "revenue"|"units"|"profit", branchId?: string, category?: string }} options
 */
export async function getTopProducts(range, { limit = 10, sort = "revenue", branchId, category } = {}) {
  const current = scope(range, branchId);
  const previous = scope(comparisonRange(range), branchId);
  const orderBy = { revenue: "revenue", units: "units", profit: "profit" }[sort] ?? "revenue";
  const categoryClause = category ? ` AND oi.category = $${current.params.length + 1}` : "";
  const params = category ? [...current.params, category] : current.params;

  const [rows, prior] = await Promise.all([
    query(
      `SELECT oi.product_id, oi.product_name AS name, MAX(oi.category) AS category,
              SUM(oi.quantity)::int AS units, SUM(${NET_LINE})::float8 AS revenue,
              SUM(${NET_LINE_EX_GST})::float8 AS net, SUM(oi.unit_cost * oi.quantity)::float8 AS cost,
              (SUM(${NET_LINE_EX_GST}) - SUM(oi.unit_cost * oi.quantity))::float8 AS profit
       FROM orders o JOIN order_items oi ON oi.order_id = o.id
       WHERE ${current.sql}${categoryClause}
       GROUP BY oi.product_id, oi.product_name
       ORDER BY ${orderBy} DESC NULLS LAST LIMIT ${Number(limit)}`,
      params,
    ),
    query(
      `SELECT oi.product_name AS name, SUM(oi.quantity)::int AS units
       FROM orders o JOIN order_items oi ON oi.order_id = o.id
       WHERE ${previous.sql} GROUP BY 1`,
      previous.params,
    ),
  ]);

  const priorUnits = new Map(prior.rows.map((row) => [row.name, row.units]));
  const totalRevenue = rows.rows.reduce((sum, row) => sum + row.revenue, 0);
  return rows.rows.map((row) => {
    const change = percentChange(row.units, priorUnits.get(row.name) ?? 0);
    return {
      productId: row.product_id,
      name: row.name,
      category: row.category,
      units: row.units,
      revenue: round2(row.revenue),
      grossProfit: round2(row.profit),
      marginPct: percentOf(row.profit, row.net),
      sharePct: percentOf(row.revenue, totalRevenue),
      unitsChangePct: change,
      trend: change === null ? "new" : change > 5 ? "up" : change < -5 ? "down" : "stable",
    };
  });
}

/** Revenue, orders and growth for every branch. */
export async function getBranchComparison(range) {
  const previous = comparisonRange(range);
  const { rows } = await query(
    `SELECT b.id, b.code, b.name,
            COALESCE(SUM(o.total) FILTER (WHERE o.business_date BETWEEN $1 AND $2), 0)::float8 AS revenue,
            COUNT(o.id) FILTER (WHERE o.business_date BETWEEN $1 AND $2)::int AS orders,
            COALESCE(SUM(o.total) FILTER (
              WHERE o.business_date BETWEEN $3 AND $4 AND ($5::timestamptz IS NULL OR o.ordered_at <= $5)
            ), 0)::float8 AS previous_revenue
     FROM branches b
     LEFT JOIN orders o ON o.branch_id = b.id AND o.status = 'completed' AND o.business_date BETWEEN $3 AND $2
     WHERE b.active GROUP BY b.id ORDER BY revenue DESC`,
    [range.from, range.to, previous.from, previous.to, previous.until],
  );
  const total = rows.reduce((sum, row) => sum + row.revenue, 0);
  return rows.map((row) => ({
    branchId: row.id,
    code: row.code,
    name: row.name,
    revenue: round2(row.revenue),
    orders: row.orders,
    avgOrderValue: row.orders ? round2(row.revenue / row.orders) : 0,
    sharePct: percentOf(row.revenue, total),
    growthPct: percentChange(row.revenue, row.previous_revenue),
  }));
}

/**
 * Daily revenue forecast.
 *
 * Method, deliberately simple and explainable: a day's forecast is the average
 * of the same weekday over the last eight weeks (public holidays excluded),
 * scaled by the recent trend — the last four weeks against the four before,
 * capped at ±15% so one unusual week cannot run away with the projection. The
 * band is one standard deviation of those same-weekday results. Public
 * holidays are scaled by how past holidays actually traded.
 *
 * @param {{ days?: number, branchId?: string }} options
 */
export async function getForecast({ days = 7, branchId } = {}) {
  const reference = today();
  const history = { from: addDays(reference, -56), to: addDays(reference, -1) };
  const { sql, params } = scope(history, branchId);
  const [daily, todaySoFar, holidayEffect] = await Promise.all([
    query(
      `SELECT o.business_date AS date, SUM(o.total)::float8 AS revenue, COUNT(*)::int AS orders
       FROM orders o WHERE ${sql} GROUP BY 1 ORDER BY 1`,
      params,
    ),
    query(
      `SELECT COALESCE(SUM(o.total), 0)::float8 AS revenue, COUNT(*)::int AS orders
       FROM orders o WHERE o.status = 'completed' AND o.business_date = $1${branchId ? " AND o.branch_id = $2" : ""}`,
      branchId ? [reference, branchId] : [reference],
    ),
    holidayTradingRatio(branchId),
  ]);

  const normalDays = daily.rows.filter((row) => !isPublicHoliday(row.date).isHoliday);
  const byWeekday = new Map();
  for (const row of normalDays) {
    const dow = dayOfWeek(row.date);
    if (!byWeekday.has(dow)) byWeekday.set(dow, []);
    byWeekday.get(dow).push(row);
  }

  const sum = (rows) => rows.reduce((total, row) => total + row.revenue, 0);
  const recentCutoff = addDays(reference, -28);
  const recent = sum(normalDays.filter((row) => row.date >= recentCutoff));
  const earlier = sum(normalDays.filter((row) => row.date < recentCutoff));
  const trend = earlier > 0 && recent > 0 ? Math.min(1.15, Math.max(0.85, recent / earlier)) : 1;

  const forecast = [];
  for (let offset = 0; offset < days; offset += 1) {
    const date = addDays(reference, offset);
    const sample = byWeekday.get(dayOfWeek(date)) ?? [];
    const holiday = isPublicHoliday(date);
    const factor = trend * (holiday.isHoliday ? holidayEffect : 1);

    const mean = sample.length ? sum(sample) / sample.length : 0;
    const variance =
      sample.length > 1
        ? sample.reduce((v, row) => v + (row.revenue - mean) ** 2, 0) / (sample.length - 1)
        : 0;
    const spread = Math.sqrt(variance);
    const meanOrders = sample.length
      ? sample.reduce((total, row) => total + row.orders, 0) / sample.length
      : 0;

    forecast.push({
      date,
      day: offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : weekdayShort(date),
      label: formatDate(date, { weekday: "short", day: "numeric", month: "short" }),
      predicted: round2(mean * factor),
      low: round2(Math.max(0, (mean - spread) * factor)),
      high: round2((mean + spread) * factor),
      predictedOrders: Math.round(meanOrders * factor),
      actual: offset === 0 ? round2(todaySoFar.rows[0].revenue) : null,
      isPublicHoliday: holiday.isHoliday,
      holidayName: holiday.name ?? null,
      basedOnDays: sample.length,
    });
  }

  return {
    generatedFor: reference,
    method: "Same-weekday average over 8 weeks, adjusted for the 4-week trend",
    trendPct: round1((trend - 1) * 100),
    days: forecast,
    weekTotal: round2(forecast.reduce((total, day) => total + day.predicted, 0)),
  };
}

/** How public holidays have traded relative to the same weekday normally (1 = no different). */
async function holidayTradingRatio(branchId) {
  const reference = today();
  const range = { from: addDays(reference, -400), to: addDays(reference, -1) };
  const { sql, params } = scope(range, branchId);
  const { rows } = await query(
    `SELECT o.business_date AS date, SUM(o.total)::float8 AS revenue
     FROM orders o WHERE ${sql} GROUP BY 1`,
    params,
  );
  const holidays = [];
  const normalByDow = new Map();
  for (const row of rows) {
    const dow = dayOfWeek(row.date);
    if (isPublicHoliday(row.date).isHoliday) holidays.push({ dow, revenue: row.revenue });
    else {
      if (!normalByDow.has(dow)) normalByDow.set(dow, []);
      normalByDow.get(dow).push(row.revenue);
    }
  }
  const ratios = holidays
    .map(({ dow, revenue }) => {
      const normal = normalByDow.get(dow);
      if (!normal?.length) return null;
      return revenue / (normal.reduce((total, value) => total + value, 0) / normal.length);
    })
    .filter((ratio) => ratio !== null && Number.isFinite(ratio));
  if (!ratios.length) return 0.7;
  return ratios.reduce((total, ratio) => total + ratio, 0) / ratios.length;
}
