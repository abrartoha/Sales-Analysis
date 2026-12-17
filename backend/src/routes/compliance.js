/**
 * Tax and workplace compliance, worked out from recorded data.
 *
 *   GET  /api/compliance/gst                 GST position for the current quarter and financial year
 *   GET  /api/compliance/bas?quarter=        BAS labels for a quarter
 *   GET  /api/compliance/export/bas-csv      BAS summary as CSV
 *   GET  /api/compliance/export/xero-csv     GST journal for Xero
 *   GET  /api/compliance/surcharges          weekend / public holiday surcharge settings
 *   PUT  /api/compliance/surcharges
 *   GET  /api/compliance/holidays            upcoming Victorian public holidays
 *   GET  /api/compliance/penalty-rates       award penalty rate reference
 *   GET  /api/compliance/labour-cost         rostered wages against revenue
 *   GET  /api/compliance/delivery            delivery platform revenue and commission
 *   POST /api/compliance/delivery            set a platform's commission rate
 *
 * GST figures come from the ledger: each entry records whether its amount
 * includes GST, so sales and purchases are classified from what was entered
 * rather than estimated.
 */
import { Router } from "express";
import { z } from "zod";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { SUPER_GUARANTEE_RATE, costRosteredWeeks } from "../services/payrollService.js";
import { CHANNEL_LABELS } from "../services/salesAnalytics.js";
import { getSetting, setSetting } from "../services/settingsService.js";
import { sendCsv } from "../utils/csv.js";
import { addDays, addMonths, formatDate, startOfMonth, today } from "../utils/dates.js";
import {
  basReportToCsv,
  extractGST,
  findQuarter,
  fiscalYearOf,
  generateBASReport,
  generateXeroGSTJournalRows,
  getBASQuarter,
  getFiscalYearQuarters,
} from "../utils/gst.js";
import { getUpcomingHolidays } from "../utils/holidays.js";
import { badRequest } from "../utils/httpError.js";
import { percentOf, round2 } from "../utils/money.js";
import {
  AWARD,
  MINIMUM_HOURLY_RATES,
  NATIONAL_MINIMUM_WAGE,
  getPenaltyRatesReference,
} from "../utils/penaltyRates.js";

const router = Router();
router.use(requireAuth);

/** How labour cost as a share of revenue is rated. */
const LABOUR_BENCHMARK = { healthy: "28–35%", warning: "35–40%", critical: "over 40%" };

/** Sales and creditable purchases recorded in a date range. */
async function gstTotals(from, to) {
  const { rows } = await query(
    `SELECT COALESCE(SUM(amount) FILTER (WHERE type = 'income'), 0)::float8 AS sales,
            COALESCE(SUM(amount) FILTER (WHERE type = 'income' AND NOT gst_included), 0)::float8 AS gst_free_sales,
            COALESCE(SUM(amount) FILTER (WHERE type = 'expense' AND gst_included), 0)::float8 AS purchases
     FROM finance_entries WHERE active AND date BETWEEN $1 AND $2`,
    [from, to],
  );
  return {
    totalSales: rows[0].sales,
    gstFreeSales: rows[0].gst_free_sales,
    purchasesWithGst: rows[0].purchases,
  };
}

async function basReportFor(quarter) {
  // A quarter still in progress is reported up to today.
  const to = quarter.end > today() ? today() : quarter.end;
  const totals = await gstTotals(quarter.start, to);
  return { ...generateBASReport({ ...totals, quarter }), asOf: to, inProgress: to < quarter.end };
}

/** The current quarter and the five before it. */
function recentQuarters() {
  const reference = today();
  const fiscalYear = fiscalYearOf(reference);
  return [...getFiscalYearQuarters(fiscalYear - 1), ...getFiscalYearQuarters(fiscalYear)]
    .filter((quarter) => quarter.start <= reference)
    .slice(-6)
    .reverse();
}

function resolveQuarter(key) {
  if (!key) return getBASQuarter(today());
  const quarter = findQuarter(key);
  if (!quarter) throw badRequest(`Unknown quarter: ${key}`);
  if (quarter.start > today()) throw badRequest("That quarter has not started yet.");
  return quarter;
}

const quarterQuery = z.object({ quarter: z.string().trim().max(20).optional() });

router.get("/gst", async (_req, res) => {
  const reference = today();
  const quarter = getBASQuarter(reference);
  const quarters = getFiscalYearQuarters(fiscalYearOf(reference)).filter((entry) => entry.start <= reference);

  const [current, breakdown, monthly] = await Promise.all([
    basReportFor(quarter),
    Promise.all(quarters.map(basReportFor)),
    query(
      `SELECT date_trunc('month', date)::date AS month,
              COALESCE(SUM(amount) FILTER (WHERE type = 'income'), 0)::float8 AS sales,
              COALESCE(SUM(amount) FILTER (WHERE type = 'income' AND gst_included), 0)::float8 AS taxable_sales,
              COALESCE(SUM(amount) FILTER (WHERE type = 'expense' AND gst_included), 0)::float8 AS purchases
       FROM finance_entries WHERE active AND date BETWEEN $1 AND $2
       GROUP BY 1 ORDER BY 1`,
      [addMonths(startOfMonth(reference), -11), reference],
    ),
  ]);

  res.json({
    period: { ...quarter, asOf: current.asOf },
    summary: {
      totalInclGST: current.field_G1_totalSalesInclGST,
      gstFreeSales: current.field_G3_gstFreeSales,
      totalExclGST: round2(current.field_G1_totalSalesInclGST - current.field_1A_gstOnSales),
      gstCollected: current.field_1A_gstOnSales,
      purchasesInclGST: current.field_G11_nonCapitalPurchases,
      gstCreditsOnPurchases: current.field_1B_gstCredits,
      netGSTPayable: current.field_9_netGST,
      status: current.status,
      gstRate: "10%",
    },
    quarterlyBreakdown: breakdown.map((report) => ({
      quarter: report.quarter,
      label: report.quarterLabel,
      start: report.periodStart,
      end: report.periodEnd,
      dueDate: report.dueDate,
      inProgress: report.inProgress,
      totalSalesInclGST: report.field_G1_totalSalesInclGST,
      gstCollected: report.field_1A_gstOnSales,
      gstCredits: report.field_1B_gstCredits,
      netGST: report.field_9_netGST,
    })),
    monthlyGST: monthly.rows.map((row) => {
      const collected = extractGST(row.taxable_sales);
      const credits = extractGST(row.purchases);
      return {
        month: formatDate(row.month, { month: "short", year: "2-digit" }),
        revenueInclGST: round2(row.sales),
        gstCollected: collected,
        gstCredits: credits,
        netGST: round2(collected - credits),
      };
    }),
  });
});

router.get("/bas", validate({ query: quarterQuery }), async (req, res) => {
  const report = await basReportFor(resolveQuarter(req.valid.query.quarter));
  res.json({
    ...report,
    breakdown: [
      { field: "G1", label: "Total sales (including GST)", value: report.field_G1_totalSalesInclGST },
      { field: "G3", label: "GST-free sales", value: report.field_G3_gstFreeSales },
      { field: "1A", label: "GST on sales", value: report.field_1A_gstOnSales, highlight: true },
      {
        field: "G11",
        label: "Non-capital purchases (including GST)",
        value: report.field_G11_nonCapitalPurchases,
      },
      { field: "1B", label: "GST on purchases", value: report.field_1B_gstCredits, highlight: true },
      { field: "9", label: "Net GST (1A − 1B)", value: report.field_9_netGST, highlight: true, net: true },
    ],
    availableQuarters: recentQuarters().map((quarter) => ({
      quarter: quarter.quarter,
      label: quarter.label,
    })),
  });
});

router.get("/export/bas-csv", validate({ query: quarterQuery }), async (req, res) => {
  const report = await basReportFor(resolveQuarter(req.valid.query.quarter));
  sendCsv(res, `BAS-${report.quarter}.csv`, basReportToCsv(report));
});

router.get("/export/xero-csv", validate({ query: quarterQuery }), async (req, res) => {
  const report = await basReportFor(resolveQuarter(req.valid.query.quarter));
  sendCsv(res, `Xero-GST-Journal-${report.quarter}.csv`, generateXeroGSTJournalRows(report));
});

/* ───────────────────────────── SURCHARGES ───────────────────────────── */

const surchargeBody = z.object({
  enabled: z.boolean().optional(),
  weekendRate: z.coerce.number().min(0).max(20, "weekendRate must be between 0 and 20 percent.").optional(),
  publicHolidayRate: z.coerce
    .number()
    .min(0)
    .max(25, "publicHolidayRate must be between 0 and 25 percent.")
    .optional(),
  disclosedOnMenu: z.boolean().optional(),
});

router.get("/surcharges", async (_req, res) => {
  res.json(await getSetting("surcharges"));
});

router.put("/surcharges", validate({ body: surchargeBody }), async (req, res) => {
  const current = await getSetting("surcharges");
  const changes = Object.fromEntries(
    Object.entries(req.valid.body).filter(([, value]) => value !== undefined),
  );
  res.json(await setSetting("surcharges", { ...current, ...changes, updatedAt: new Date().toISOString() }));
});

/* ───────────────────────────── REFERENCE DATA ───────────────────────────── */

router.get(
  "/holidays",
  validate({ query: z.object({ limit: z.coerce.number().int().min(1).max(30).default(12) }) }),
  (req, res) => {
    const holidays = getUpcomingHolidays(req.valid.query.limit);
    res.json({ holidays, total: holidays.length });
  },
);

router.get("/penalty-rates", (_req, res) => {
  res.json({
    awardName: AWARD.name,
    awardUrl: AWARD.url,
    effectiveFrom: formatDate(AWARD.effectiveFrom, { day: "numeric", month: "long", year: "numeric" }),
    nationalMinimumWage: NATIONAL_MINIMUM_WAGE,
    minimumHourlyRates: MINIMUM_HOURLY_RATES,
    penaltyRates: getPenaltyRatesReference(),
    overtimeRates: [
      { label: "Overtime – first 2 hours", multiplier: 1.5 },
      { label: "Overtime – after 2 hours", multiplier: 2.0 },
    ],
    notes: [
      "Casual rates include the 25% casual loading.",
      "Casual Sunday is shown at 175% (Level 3 and above); Introductory to Level 2 casuals are paid 150%.",
      "Public holiday rates apply to all hours worked on a Victorian public holiday.",
      "Late-night and early-morning loadings, overtime and junior rates are not included in roster estimates.",
      "Rates change each July. Confirm against the current Fair Work pay guide before paying wages.",
    ],
  });
});

/* ───────────────────────────── LABOUR COST ───────────────────────────── */

router.get("/labour-cost", async (_req, res) => {
  const reference = today();
  const since = addDays(reference, -70);

  const [staff, costed, revenue] = await Promise.all([
    query("SELECT employment_type FROM staff WHERE active = TRUE"),
    costRosteredWeeks(since, addDays(reference, -1)),
    // Revenue for the same branch-weeks that have a roster, so the two are comparable.
    query(
      `SELECT r.week_start_date, COALESCE(SUM(o.total), 0)::float8 AS revenue
       FROM rosters r
       JOIN branches b ON b.code = r.branch
       LEFT JOIN orders o ON o.branch_id = b.id AND o.status = 'completed'
                         AND o.business_date BETWEEN r.week_start_date AND r.week_end_date
       WHERE r.status IN ('published', 'sent') AND r.week_start_date >= $1 AND r.week_end_date < $2
       GROUP BY r.week_start_date`,
      [since, reference],
    ),
  ]);

  const revenueByWeek = new Map(revenue.rows.map((row) => [row.week_start_date, row.revenue]));
  const weekly = costed.slice(-8).map((week) => {
    const weekRevenue = round2(revenueByWeek.get(week.weekStartDate) ?? 0);
    return {
      weekStartDate: week.weekStartDate,
      wages: week.wages,
      superannuation: week.superannuation,
      totalPayroll: week.totalPayroll,
      hours: week.hours,
      shiftCount: week.shiftCount,
      revenue: weekRevenue,
      labourCostPercent: percentOf(week.totalPayroll, weekRevenue),
    };
  });

  const average = (key) =>
    weekly.length ? weekly.reduce((sum, entry) => sum + entry[key], 0) / weekly.length : 0;
  const avgWeeklyRevenue = average("revenue");
  const avgWeeklyPayroll = average("totalPayroll");
  const labourCostPercent = percentOf(avgWeeklyPayroll, avgWeeklyRevenue);

  const byType = { "full-time": 0, "part-time": 0, casual: 0 };
  for (const member of staff.rows) byType[member.employment_type] = (byType[member.employment_type] ?? 0) + 1;

  res.json({
    staffCount: staff.rows.length,
    staffByEmploymentType: byType,
    weeksAnalysed: weekly.length,
    avgWeeklyRevenue: round2(avgWeeklyRevenue),
    avgWeeklyPayroll: round2(avgWeeklyPayroll),
    superRatePercent: SUPER_GUARANTEE_RATE * 100,
    labourCostPercent,
    benchmark: LABOUR_BENCHMARK,
    status: !weekly.length
      ? "no-data"
      : labourCostPercent < 35
        ? "healthy"
        : labourCostPercent < 40
          ? "warning"
          : "critical",
    weeklyPayrolls: weekly,
  });
});

/* ───────────────────────────── DELIVERY PLATFORMS ───────────────────────────── */

const deliveryBody = z.object({
  id: z.enum(["uber-eats", "doordash", "menulog"], "id must be a supported delivery platform"),
  commissionRate: z.coerce.number().min(0).max(60, "commissionRate must be between 0 and 60."),
  enabled: z.boolean().default(true),
});

router.get("/delivery", async (_req, res) => {
  const reference = today();
  const from = addDays(reference, -29);
  const [platforms, sales] = await Promise.all([
    getSetting("deliveryPlatforms"),
    query(
      `SELECT channel, COUNT(*)::int AS orders, COALESCE(SUM(total), 0)::float8 AS revenue
       FROM orders WHERE status = 'completed' AND business_date BETWEEN $1 AND $2
         AND channel IN ('uber-eats', 'doordash', 'menulog')
       GROUP BY channel`,
      [from, reference],
    ),
  ]);
  const salesByChannel = new Map(sales.rows.map((row) => [row.channel, row]));

  const enriched = platforms.map((platform) => {
    const measured = salesByChannel.get(platform.id);
    const monthlyRevenue = round2(measured?.revenue ?? 0);
    const commissionAmount = round2(monthlyRevenue * (platform.commissionRate / 100));
    const netRevenue = round2(monthlyRevenue - commissionAmount);
    return {
      id: platform.id,
      name: platform.name ?? CHANNEL_LABELS[platform.id] ?? platform.id,
      commissionRate: platform.commissionRate,
      enabled: platform.enabled !== false,
      monthlyOrders: measured?.orders ?? 0,
      monthlyRevenue,
      commissionAmount,
      netRevenue,
      effectiveMargin: percentOf(netRevenue, monthlyRevenue),
    };
  });

  const total = (key) => round2(enriched.reduce((sum, platform) => sum + platform[key], 0));
  res.json({
    range: { from, to: reference },
    platforms: enriched,
    summary: {
      totalOrders: enriched.reduce((sum, platform) => sum + platform.monthlyOrders, 0),
      totalGrossRevenue: total("monthlyRevenue"),
      totalCommission: total("commissionAmount"),
      totalNetRevenue: total("netRevenue"),
      overallMargin: percentOf(total("netRevenue"), total("monthlyRevenue")),
    },
  });
});

router.post("/delivery", validate({ body: deliveryBody }), async (req, res) => {
  const { id, commissionRate, enabled } = req.valid.body;
  const platforms = await getSetting("deliveryPlatforms");
  const existing = platforms.find((platform) => platform.id === id);
  const updated = { id, name: existing?.name ?? CHANNEL_LABELS[id], commissionRate, enabled };
  await setSetting(
    "deliveryPlatforms",
    existing
      ? platforms.map((platform) => (platform.id === id ? updated : platform))
      : [...platforms, updated],
  );
  res.json(updated);
});

export default router;
