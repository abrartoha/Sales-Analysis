/**
 * Pattern engine: scans live business data for situations worth acting on.
 *
 * Each check compares the present against the business's own recent history
 * and, when something stands out, records a trigger. A recommendation is then
 * written for every new trigger and left for the owner to approve or reject.
 *
 *   sales_drop               a branch is trading well below its normal same weekday
 *   inventory_alert          items at or below their minimum level
 *   dormant_customer         regulars who have gone quiet by their own standards
 *   slow_period_prediction   quiet hours expected tomorrow
 *
 * The detectors take the moment to evaluate as an argument, so the same code
 * that watches today can be pointed at any earlier day.
 */
import { query } from "../db/pool.js";
import { DORMANT_AFTER_DAYS } from "../services/customerService.js";
import { getTopProducts } from "../services/salesAnalytics.js";
import { addDays, businessParts, dayOfWeek, hourLabel, resolvePeriod } from "../utils/dates.js";
import { isPublicHoliday } from "../utils/holidays.js";
import { logger } from "../utils/logger.js";
import { round2 } from "../utils/money.js";
import { writeSuggestion } from "./suggestionWriter.js";
import { fetchWeather } from "./weather.js";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const HISTORY_WEEKS = 8;
const SALES_DROP_THRESHOLD_PCT = 25;
const MIN_COMPARABLE_SALES = 150;
const SLOW_HOUR_RATIO = 0.6;
const MIN_VISITS_FOR_REGULAR = 5;
const DORMANT_WINDOW_DAYS = 120;
// Quiet-hour predictions are raised from this hour, while there is still time to plan.
const PLAN_AHEAD_FROM_HOUR = 13;

let lastScanAt = null;
export function getLastScanAt() {
  return lastScanAt;
}

/** Has this kind of trigger already fired recently? Prevents repeating the same alert all day. */
async function firedWithin(triggerType, hours) {
  const { rows } = await query(
    "SELECT 1 FROM ai_triggers WHERE trigger_type = $1 AND detected_at > NOW() - ($2 || ' hours')::interval LIMIT 1",
    [triggerType, String(hours)],
  );
  return rows.length > 0;
}

/** The same weekday on each of the previous weeks, skipping public holidays. */
function comparableDates(date) {
  const dates = [];
  for (let week = 1; week <= HISTORY_WEEKS; week += 1) {
    const candidate = addDays(date, -7 * week);
    if (!isPublicHoliday(candidate).isHoliday) dates.push(candidate);
  }
  return dates;
}

/* ───────────── Check 1: each branch against its normal same weekday ───────────── */

/**
 * @param {{ date: string, hour: number, dayOfWeek: number }} now
 * @returns {Promise<object|null>} the branch furthest below normal, if any is far enough
 */
export async function detectSalesDrop(now) {
  if (isPublicHoliday(now.date).isHoliday) return null;
  const history = comparableDates(now.date);
  if (history.length < 3) return null;

  // Compare only the hours that have fully elapsed, branch by branch.
  const { rows } = await query(
    `SELECT b.code AS branch, o.business_date AS date, SUM(o.total)::float8 AS sales, COUNT(*)::int AS orders
     FROM orders o JOIN branches b ON b.id = o.branch_id
     WHERE o.status = 'completed' AND o.business_hour < $2 AND b.active
       AND (o.business_date = $1 OR o.business_date = ANY($3::date[]))
     GROUP BY b.code, o.business_date`,
    [now.date, now.hour, history],
  );

  const byBranch = new Map();
  for (const row of rows) {
    if (!byBranch.has(row.branch)) byBranch.set(row.branch, { today: null, past: [] });
    const entry = byBranch.get(row.branch);
    if (row.date === now.date) entry.today = row;
    else entry.past.push(row);
  }

  let worst = null;
  for (const [branch, { today, past }] of byBranch) {
    if (past.length < 3) continue;
    const expectedSales = past.reduce((sum, row) => sum + row.sales, 0) / past.length;
    const expectedOrders = past.reduce((sum, row) => sum + row.orders, 0) / past.length;
    if (expectedSales < MIN_COMPARABLE_SALES) continue;

    const sales = today?.sales ?? 0;
    const dropPercent = Math.round(((expectedSales - sales) / expectedSales) * 100);
    if (dropPercent < SALES_DROP_THRESHOLD_PCT) continue;
    if (!worst || dropPercent > worst.dropPercent) {
      worst = {
        branch,
        dropPercent,
        todaySales: round2(sales),
        todayOrders: today?.orders ?? 0,
        expectedSales: round2(expectedSales),
        expectedOrders: Math.round(expectedOrders),
        comparedWeeks: past.length,
      };
    }
  }
  if (!worst) return null;

  return {
    triggerType: "sales_drop",
    severity: worst.dropPercent >= 45 ? "critical" : "high",
    title: `${worst.branch} sales ${worst.dropPercent}% below a normal ${WEEKDAYS[now.dayOfWeek]}`,
    details: {
      weekday: WEEKDAYS[now.dayOfWeek],
      date: now.date,
      throughHour: now.hour,
      throughLabel: hourLabel(now.hour),
      ...worst,
    },
  };
}

/* ───────────── Check 2: stock at or below minimum ───────────── */

/**
 * Build the trigger for a list of items at or below their minimum.
 * @param {Array<{ name: string, unit: string, current_stock: number, min_stock: number,
 *                 cost_per_unit: number, supplier: string|null }>} rows
 */
export function inventoryTrigger(rows) {
  const items = rows.slice(0, 10).map((row) => ({
    name: row.name,
    stock: row.current_stock,
    unit: row.unit,
    minStock: row.min_stock,
    costPerUnit: row.cost_per_unit,
    supplier: row.supplier || null,
    status: row.current_stock <= 0 ? "out" : row.current_stock <= row.min_stock * 0.5 ? "critical" : "low",
  }));
  const urgent = items.some((item) => item.status !== "low");

  return {
    triggerType: "inventory_alert",
    severity: urgent ? "critical" : "high",
    title: `${rows.length} inventory item${rows.length === 1 ? "" : "s"} at or below minimum stock`,
    details: { count: rows.length, items },
  };
}

async function detectLowStock() {
  const { rows } = await query(
    `SELECT name, unit, current_stock, min_stock, cost_per_unit, supplier
     FROM inventory_items
     WHERE active AND min_stock > 0 AND current_stock <= min_stock
     ORDER BY current_stock / NULLIF(min_stock, 0), name`,
  );
  return rows.length ? inventoryTrigger(rows) : null;
}

/* ───────────── Check 3: regulars who have gone quiet ───────────── */

/**
 * A customer is "quiet" when the gap since their last visit is long by their
 * own standards: at least three times their usual gap, and never less than
 * DORMANT_AFTER_DAYS. Someone who comes monthly is not flagged after three
 * weeks; someone who comes daily is.
 * @param {{ date: string }} now
 */
export async function detectDormantCustomers(now) {
  // Recently lapsed only: someone gone for half a year is a different problem.
  const { rows } = await query(
    `WITH history AS (
       SELECT customer_id, COUNT(*)::int AS visits, SUM(amount_spent)::float8 AS total_spent,
              MIN(visit_date) AS first_visit, MAX(visit_date) AS last_visit
       FROM customer_visits WHERE visit_date <= $1 GROUP BY customer_id
     )
     SELECT c.name, c.favorite, h.visits, h.total_spent, h.last_visit,
            ($1::date - h.last_visit) AS days_away,
            ROUND((h.last_visit - h.first_visit)::numeric / NULLIF(h.visits - 1, 0), 1)::float8 AS usual_gap
     FROM history h JOIN customers c ON c.id = h.customer_id
     WHERE c.active AND c.marketing_opt_in AND h.visits >= $2
       AND ($1::date - h.last_visit) BETWEEN $3 AND $4
       AND ($1::date - h.last_visit) >= 3 * (h.last_visit - h.first_visit)::numeric / NULLIF(h.visits - 1, 0)
     ORDER BY h.total_spent DESC`,
    [now.date, MIN_VISITS_FOR_REGULAR, DORMANT_AFTER_DAYS, DORMANT_WINDOW_DAYS],
  );
  if (rows.length < 3) return null;

  const lifetimeValue = rows.reduce((sum, row) => sum + row.total_spent, 0);
  const visits = rows.reduce((sum, row) => sum + row.visits, 0);
  return {
    triggerType: "dormant_customer",
    severity: rows.length >= 10 ? "high" : "medium",
    title: `${rows.length} regulars have gone quiet`,
    details: {
      count: rows.length,
      inactiveDays: DORMANT_AFTER_DAYS,
      lifetimeValue: round2(lifetimeValue),
      averageVisitSpend: visits ? round2(lifetimeValue / visits) : 0,
      sampleCustomers: rows.slice(0, 5).map((row) => ({
        name: row.name,
        visits: row.visits,
        totalSpent: round2(row.total_spent),
        favorite: row.favorite,
        lastVisit: row.last_visit,
        daysAway: row.days_away,
        usualGapDays: row.usual_gap,
      })),
    },
  };
}

/* ───────────── Check 4: quiet hours expected tomorrow ───────────── */

/**
 * @param {{ date: string }} now
 * @param {object|null} [weather]
 */
export async function detectSlowPeriod(now, weather = null) {
  const tomorrow = addDays(now.date, 1);
  if (isPublicHoliday(tomorrow).isHoliday) return null;
  const history = comparableDates(tomorrow);
  if (history.length < 3) return null;

  const { rows } = await query(
    `SELECT business_hour AS hour, (SUM(total) / $2)::float8 AS avg_sales, (COUNT(*)::float8 / $2) AS avg_orders
     FROM orders
     WHERE status = 'completed' AND business_date = ANY($1::date[])
     GROUP BY business_hour ORDER BY business_hour`,
    [history, history.length],
  );
  if (rows.length < 6) return null;

  // Ignore the opening and closing hours, which are always light.
  const core = rows.slice(1, -1);
  const mean = core.reduce((sum, row) => sum + row.avg_sales, 0) / core.length;
  const slowHours = core
    .filter((row) => row.avg_sales < mean * SLOW_HOUR_RATIO)
    .map((row) => ({
      hour: row.hour,
      label: hourLabel(row.hour),
      avgSales: round2(row.avg_sales),
      avgOrders: Math.round(row.avg_orders),
    }));
  if (!slowHours.length) return null;

  const day = WEEKDAYS[dayOfWeek(tomorrow)];
  const forecast = weather?.tomorrow
    ? `${weather.tomorrow.condition}, ${weather.tomorrow.minTemp}–${weather.tomorrow.maxTemp}°C, ${weather.tomorrow.precipitationProbability}% chance of rain`
    : null;

  return {
    triggerType: "slow_period_prediction",
    severity: "medium",
    title: `${slowHours.length} quiet hour${slowHours.length === 1 ? "" : "s"} expected ${day}`,
    details: { day, date: tomorrow, typicalHourlySales: round2(mean), slowHours, tomorrowWeather: forecast },
  };
}

/* ───────────── Persistence ───────────── */

async function saveTrigger(trigger) {
  const { rows } = await query(
    "INSERT INTO ai_triggers (trigger_type, severity, title, details) VALUES ($1, $2, $3, $4) RETURNING *",
    [trigger.triggerType, trigger.severity, trigger.title, JSON.stringify(trigger.details)],
  );
  return rows[0];
}

async function saveSuggestion(triggerId, suggestion) {
  const { rows } = await query(
    `INSERT INTO ai_suggestions (trigger_id, suggestion_type, title, description, action_items, reasoning, expected_impact, generated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [
      triggerId,
      suggestion.suggestionType,
      suggestion.title.slice(0, 300),
      suggestion.description,
      JSON.stringify(suggestion.actionItems),
      suggestion.reasoning,
      (suggestion.expectedImpact || "").slice(0, 200),
      suggestion.generatedBy,
    ],
  );
  return rows[0];
}

/** A condition that has cleared no longer needs to be shown as open. */
async function resolveTriggers(triggerType) {
  await query("UPDATE ai_triggers SET resolved = TRUE WHERE trigger_type = $1 AND NOT resolved", [
    triggerType,
  ]);
}

async function buildContext(now, weather) {
  const [topProducts, today] = await Promise.all([
    getTopProducts(resolvePeriod("last_30_days", { reference: now.date }), { limit: 8 }),
    query(
      "SELECT COALESCE(SUM(total), 0)::float8 AS sales, COUNT(*)::int AS orders FROM orders WHERE status = 'completed' AND business_date = $1",
      [now.date],
    ),
  ]);
  return {
    weather,
    topProducts,
    todaySales: round2(today.rows[0].sales),
    todayOrders: today.rows[0].orders,
  };
}

/**
 * Run every check, store new triggers and write a suggestion for each.
 * @returns {Promise<{ triggers: object[], suggestions: object[] }>}
 */
export async function runAllChecks() {
  lastScanAt = new Date().toISOString();
  const now = businessParts();
  const weather = await fetchWeather();

  // [type, detector, hours before the same type may fire again, clears when nothing is found]
  const checks = [
    ["sales_drop", () => detectSalesDrop(now), 6, false],
    ["inventory_alert", () => detectLowStock(), 12, true],
    ["dormant_customer", () => detectDormantCustomers(now), 24, true],
    [
      "slow_period_prediction",
      () => (now.hour >= PLAN_AHEAD_FROM_HOUR ? detectSlowPeriod(now, weather) : null),
      20,
      false,
    ],
  ];

  const found = [];
  for (const [type, detect, quietHours, clears] of checks) {
    try {
      const trigger = await detect();
      if (!trigger) {
        if (clears) await resolveTriggers(type);
      } else if (!(await firedWithin(type, quietHours))) {
        found.push(trigger);
      }
    } catch (err) {
      logger.error({ err, check: type }, "Pattern check failed");
    }
  }

  const results = { triggers: [], suggestions: [] };
  if (!found.length) return results;

  const context = await buildContext(now, weather);
  for (const trigger of found) {
    await resolveTriggers(trigger.triggerType);
    const stored = await saveTrigger(trigger);
    results.triggers.push({
      id: stored.id,
      triggerType: stored.trigger_type,
      severity: stored.severity,
      title: stored.title,
      details: stored.details,
      detectedAt: stored.detected_at,
    });

    const suggestion = await writeSuggestion(trigger, context);
    if (suggestion) results.suggestions.push(await saveSuggestion(stored.id, suggestion));
  }

  logger.info(
    { triggers: results.triggers.length, suggestions: results.suggestions.length },
    "Pattern scan complete",
  );
  return results;
}
