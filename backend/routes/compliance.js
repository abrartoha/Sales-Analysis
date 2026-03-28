/**
 * Australian Compliance Routes
 * All endpoints require authentication.
 *
 * GET  /api/compliance/gst                — GST summary from sales data
 * GET  /api/compliance/bas                — BAS report (?quarter=Q3-FY2026)
 * GET  /api/compliance/surcharges         — get surcharge configuration
 * PUT  /api/compliance/surcharges         — update surcharge configuration
 * GET  /api/compliance/holidays           — upcoming VIC public holidays
 * GET  /api/compliance/penalty-rates      — Fair Work penalty rates reference
 * GET  /api/compliance/labour-cost        — labour cost analysis
 * GET  /api/compliance/delivery           — delivery platform data
 * POST /api/compliance/delivery           — add/update delivery platform record
 * GET  /api/compliance/export/bas-csv     — download BAS report as CSV
 * GET  /api/compliance/export/xero-csv    — download Xero-compatible journal CSV
 */

import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { getSetting, setSetting, getAll } from "../data/fileStore.js";
import { getUpcomingHolidays } from "../utils/holidays.js";
import { calcGSTSummary, generateBASReport, generateXeroGSTJournalRows, removeGST, extractGST, getBASQuarter, getFiscalYearQuarters } from "../utils/gst.js";
import { getPenaltyRatesReference, MINIMUM_HOURLY_RATES } from "../utils/penaltyRates.js";
import { monthlyRevenue, dailySales, weeklyRevenue } from "../data/store.js";

const router = Router();
router.use(requireAuth);

// ─── Default settings ──────────────────────────────────────────────────────────
const DEFAULT_SURCHARGES = {
  enabled: true,
  weekendRate: 10,        // 10% weekend surcharge
  publicHolidayRate: 15, // 15% public holiday surcharge
  disclosedOnMenu: true,
};

const DEFAULT_DELIVERY_PLATFORMS = [
  { id: "uber-eats",  name: "Uber Eats",  commissionRate: 30, enabled: true,  monthlyOrders: 245, monthlyRevenue: 3680 },
  { id: "doordash",   name: "DoorDash",   commissionRate: 30, enabled: true,  monthlyOrders: 128, monthlyRevenue: 1920 },
  { id: "menulog",    name: "Menulog",    commissionRate: 35, enabled: false, monthlyOrders: 0,   monthlyRevenue: 0 },
];

// ─── GET /api/compliance/gst ──────────────────────────────────────────────────
router.get("/gst", (req, res) => {
  const { period = "current-quarter" } = req.query;

  // Use existing daily sales data from in-memory store
  const allDailySales = dailySales; // Array of { date, revenue, orders }
  const quarter = getBASQuarter(new Date());

  // Filter to current quarter if requested
  let salesInPeriod = allDailySales;
  if (period === "current-quarter") {
    salesInPeriod = allDailySales.filter(
      (d) => d.date >= quarter.start && d.date <= quarter.end
    );
  }

  const gstSummary = calcGSTSummary(salesInPeriod);

  // Simulate purchase GST credits (typically ~30-40% of revenue is claimable input tax)
  const estimatedPurchasesInclGST = parseFloat((gstSummary.totalInclGST * 0.35).toFixed(2));
  const gstCreditsOnPurchases = extractGST(estimatedPurchasesInclGST);
  const netGSTPayable = parseFloat((gstSummary.gstCollected - gstCreditsOnPurchases).toFixed(2));

  // Monthly breakdown for chart
  const monthlyGST = monthlyRevenue.map((m) => ({
    month: m.month,
    revenueInclGST: m.revenue,
    revenueExclGST: removeGST(m.revenue),
    gstCollected: extractGST(m.revenue),
    estimatedCredits: extractGST(m.revenue * 0.35),
    netGST: parseFloat((extractGST(m.revenue) - extractGST(m.revenue * 0.35)).toFixed(2)),
  }));

  res.json({
    period: period === "current-quarter" ? quarter : { label: "All available data" },
    summary: {
      ...gstSummary,
      estimatedPurchasesInclGST,
      gstCreditsOnPurchases: parseFloat(gstCreditsOnPurchases.toFixed(2)),
      netGSTPayable,
      status: netGSTPayable > 0 ? "payable" : "refundable",
    },
    quarterlyBreakdown: getFiscalYearQuarters(2026).map((q) => {
      const sales = allDailySales.filter((d) => d.date >= q.start && d.date <= q.end);
      const s = calcGSTSummary(sales);
      return {
        ...q,
        totalSalesInclGST: s.totalInclGST,
        gstCollected: s.gstCollected,
        netGST: parseFloat((s.gstCollected - extractGST(s.totalInclGST * 0.35)).toFixed(2)),
      };
    }),
    monthlyGST,
  });
});

// ─── GET /api/compliance/bas ──────────────────────────────────────────────────
// ?quarter=Q3-FY2026  (optional, defaults to current quarter)
router.get("/bas", (req, res) => {
  const { quarter: quarterKey } = req.query;

  let quarter;
  if (quarterKey) {
    // Find in FY2026 quarters
    const allQuarters = getFiscalYearQuarters(2026);
    quarter = allQuarters.find((q) => q.quarter === quarterKey);
    if (!quarter) return res.status(400).json({ error: `Unknown quarter: ${quarterKey}` });
  } else {
    quarter = getBASQuarter(new Date());
  }

  // Calculate total sales for the quarter from available data
  const salesInQuarter = dailySales.filter(
    (d) => d.date >= quarter.start && d.date <= quarter.end
  );
  const totalSalesInclGST = salesInQuarter.reduce((sum, d) => sum + d.revenue, 0) || 35200; // fallback estimate

  // Estimate purchases (ingredients ~35%, wages ~30%, overheads ~5% of revenue)
  const totalPurchasesInclGST = parseFloat((totalSalesInclGST * 0.38).toFixed(2));

  const report = generateBASReport({ totalSalesInclGST, totalPurchasesInclGST, quarter });

  // Add plain-English breakdown for display
  report.breakdown = [
    { label: "Total Sales (GST-inclusive) — G1", value: report.field_G1_totalSalesInclGST, field: "G1" },
    { label: "GST Collected on Sales — 1A", value: report.field_1A_gstOnSales, field: "1A", highlight: true },
    { label: "Non-capital Purchases — G11", value: report.field_G11_nonCapitalPurchases, field: "G11" },
    { label: "GST Credits on Purchases — 1B", value: report.field_1B_gstCredits, field: "1B", highlight: true },
    { label: "Net GST (1A − 1B) — 9", value: report.field_9_netGST, field: "9", highlight: true, net: true },
  ];

  // Available quarters for selector
  report.availableQuarters = getFiscalYearQuarters(2026);

  res.json(report);
});

// ─── GET /api/compliance/surcharges ───────────────────────────────────────────
router.get("/surcharges", (_req, res) => {
  const surcharges = getSetting("surcharges", DEFAULT_SURCHARGES);
  res.json(surcharges);
});

// ─── PUT /api/compliance/surcharges ───────────────────────────────────────────
router.put("/surcharges", (req, res) => {
  const { enabled, weekendRate, publicHolidayRate, disclosedOnMenu } = req.body;

  const current = getSetting("surcharges", DEFAULT_SURCHARGES);

  // Validate rates are reasonable AU business surcharges (max 20%)
  if (weekendRate !== undefined && (weekendRate < 0 || weekendRate > 20)) {
    return res.status(400).json({ error: "weekendRate must be between 0 and 20 percent." });
  }
  if (publicHolidayRate !== undefined && (publicHolidayRate < 0 || publicHolidayRate > 25)) {
    return res.status(400).json({ error: "publicHolidayRate must be between 0 and 25 percent." });
  }

  const updated = setSetting("surcharges", {
    enabled: enabled !== undefined ? Boolean(enabled) : current.enabled,
    weekendRate: weekendRate !== undefined ? parseFloat(weekendRate) : current.weekendRate,
    publicHolidayRate: publicHolidayRate !== undefined ? parseFloat(publicHolidayRate) : current.publicHolidayRate,
    disclosedOnMenu: disclosedOnMenu !== undefined ? Boolean(disclosedOnMenu) : current.disclosedOnMenu,
    updatedAt: new Date().toISOString(),
  });

  res.json(updated);
});

// ─── GET /api/compliance/holidays ─────────────────────────────────────────────
router.get("/holidays", (req, res) => {
  const { limit = 12 } = req.query;
  const holidays = getUpcomingHolidays(parseInt(limit));
  res.json({ holidays, total: holidays.length });
});

// ─── GET /api/compliance/penalty-rates ────────────────────────────────────────
router.get("/penalty-rates", (_req, res) => {
  res.json({
    awardName: "Restaurant Industry Award 2020 (MA000119)",
    awardUrl: "https://www.fairwork.gov.au/employment-conditions/awards/awards-summary/ma000119-summary",
    effectiveFrom: "1 July 2024",
    minimumHourlyRates: MINIMUM_HOURLY_RATES,
    penaltyRates: getPenaltyRatesReference(),
    overtimeRates: [
      { label: "Overtime – first 2 hours", multiplier: 1.50 },
      { label: "Overtime – after 2 hours", multiplier: 2.00 },
    ],
    notes: [
      "Casual employees receive an additional 25% loading on all ordinary rates.",
      "Sunday rates apply to all hours worked on Sunday.",
      "Public Holiday rates apply to all hours worked on a VIC public holiday.",
      "Rates are effective from 1 July 2024. Check Fair Work for updates.",
    ],
  });
});

// ─── GET /api/compliance/labour-cost ─────────────────────────────────────────
router.get("/labour-cost", (_req, res) => {
  const staff = getAll("staff").filter((s) => s.active !== false);
  const rosters = getAll("rosters");

  // Calculate estimated weekly payroll from all published/sent rosters
  const weeklyPayrolls = rosters
    .filter((r) => r.status === "published" || r.status === "sent")
    .map((r) => {
      const totalPay = (r.shifts || []).reduce((sum, shift) => {
        const member = staff.find((s) => s.id === shift.staffId);
        if (!member) return sum;
        const [sh, sm] = shift.startTime.split(":").map(Number);
        const [eh, em] = shift.endTime.split(":").map(Number);
        const hours = Math.max(0, ((eh * 60 + em) - (sh * 60 + sm) - (shift.breakMinutes || 0)) / 60);
        return sum + hours * member.baseHourlyRate;
      }, 0);

      return {
        weekStartDate: r.weekStartDate,
        totalPayroll: parseFloat(totalPay.toFixed(2)),
        shiftCount: r.shifts?.length || 0,
      };
    });

  // Weekly revenue from existing data
  const revenueSummary = weeklyRevenue.reduce(
    (acc, d) => {
      acc.totalRevenue += d.revenue;
      acc.totalCosts += d.costs || 0;
      return acc;
    },
    { totalRevenue: 0, totalCosts: 0 }
  );

  const avgWeeklyRevenue = revenueSummary.totalRevenue / (weeklyRevenue.length || 1);
  const avgWeeklyPayroll = weeklyPayrolls.length
    ? weeklyPayrolls.reduce((s, w) => s + w.totalPayroll, 0) / weeklyPayrolls.length
    : staff.reduce((s, m) => s + m.baseHourlyRate * 30, 0); // estimate 30h/week average

  const labourCostPct = avgWeeklyRevenue > 0
    ? parseFloat(((avgWeeklyPayroll / avgWeeklyRevenue) * 100).toFixed(1))
    : 0;

  res.json({
    staffCount: staff.length,
    staffByEmploymentType: {
      "full-time": staff.filter((s) => s.employmentType === "full-time").length,
      "part-time": staff.filter((s) => s.employmentType === "part-time").length,
      casual: staff.filter((s) => s.employmentType === "casual").length,
    },
    avgWeeklyRevenue: parseFloat(avgWeeklyRevenue.toFixed(2)),
    avgWeeklyPayroll: parseFloat(avgWeeklyPayroll.toFixed(2)),
    labourCostPercent: labourCostPct,
    benchmark: { healthy: "28-35%", warning: "35-40%", critical: ">40%" },
    status: labourCostPct < 35 ? "healthy" : labourCostPct < 40 ? "warning" : "critical",
    weeklyPayrolls: weeklyPayrolls.slice(-8), // last 8 weeks
  });
});

// ─── GET /api/compliance/delivery ────────────────────────────────────────────
router.get("/delivery", (_req, res) => {
  const platforms = getSetting("deliveryPlatforms", DEFAULT_DELIVERY_PLATFORMS);

  const enriched = platforms.map((p) => {
    const commissionAmount = parseFloat((p.monthlyRevenue * (p.commissionRate / 100)).toFixed(2));
    const netRevenue = parseFloat((p.monthlyRevenue - commissionAmount).toFixed(2));
    const effectiveMargin = p.monthlyRevenue > 0
      ? parseFloat(((netRevenue / p.monthlyRevenue) * 100).toFixed(1))
      : 0;
    return { ...p, commissionAmount, netRevenue, effectiveMargin };
  });

  const totalGross = enriched.reduce((s, p) => s + p.monthlyRevenue, 0);
  const totalCommission = enriched.reduce((s, p) => s + p.commissionAmount, 0);
  const totalNet = enriched.reduce((s, p) => s + p.netRevenue, 0);

  res.json({
    platforms: enriched,
    summary: {
      totalGrossRevenue: parseFloat(totalGross.toFixed(2)),
      totalCommission: parseFloat(totalCommission.toFixed(2)),
      totalNetRevenue: parseFloat(totalNet.toFixed(2)),
      overallMargin: totalGross > 0
        ? parseFloat(((totalNet / totalGross) * 100).toFixed(1))
        : 0,
    },
  });
});

// ─── POST /api/compliance/delivery ───────────────────────────────────────────
// Body: { id, name, commissionRate, enabled, monthlyOrders, monthlyRevenue }
router.post("/delivery", (req, res) => {
  const { id, name, commissionRate, enabled, monthlyOrders, monthlyRevenue: rev } = req.body;
  if (!id || !name) return res.status(400).json({ error: "id and name are required." });
  if (commissionRate < 0 || commissionRate > 60)
    return res.status(400).json({ error: "commissionRate must be between 0 and 60." });

  const platforms = getSetting("deliveryPlatforms", DEFAULT_DELIVERY_PLATFORMS);
  const idx = platforms.findIndex((p) => p.id === id);

  const platform = {
    id,
    name,
    commissionRate: parseFloat(commissionRate),
    enabled: Boolean(enabled),
    monthlyOrders: parseInt(monthlyOrders || 0),
    monthlyRevenue: parseFloat(rev || 0),
  };

  if (idx >= 0) platforms[idx] = platform;
  else platforms.push(platform);

  setSetting("deliveryPlatforms", platforms);
  res.json(platform);
});

// ─── GET /api/compliance/export/bas-csv ───────────────────────────────────────
router.get("/export/bas-csv", (_req, res) => {
  const quarter = getBASQuarter(new Date());
  const salesInQuarter = dailySales.filter(
    (d) => d.date >= quarter.start && d.date <= quarter.end
  );
  const totalSalesInclGST = salesInQuarter.reduce((s, d) => s + d.revenue, 0) || 35200;
  const totalPurchasesInclGST = parseFloat((totalSalesInclGST * 0.38).toFixed(2));
  const report = generateBASReport({ totalSalesInclGST, totalPurchasesInclGST, quarter });

  const rows = [
    ["BAS Report", report.quarterLabel],
    ["Period", `${report.periodStart} to ${report.periodEnd}`],
    ["Due Date", report.dueDate],
    [],
    ["ATO Field", "Description", "Amount (AUD)"],
    ["G1", "Total Sales (GST-inclusive)", report.field_G1_totalSalesInclGST.toFixed(2)],
    ["G3", "GST-free Sales (estimate)", "0.00"],
    ["1A", "GST Collected on Sales", report.field_1A_gstOnSales.toFixed(2)],
    ["G11", "Non-capital Purchases (GST-inclusive)", report.field_G11_nonCapitalPurchases.toFixed(2)],
    ["1B", "GST Credits on Purchases", report.field_1B_gstCredits.toFixed(2)],
    ["9", "Net GST Payable / (Refundable)", report.field_9_netGST.toFixed(2)],
    [],
    ["Status", report.netGSTDirection],
    ["Note", "This is an estimate. Verify with your accountant before lodging."],
  ];

  const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="BAS-${report.quarter}.csv"`);
  res.send(csv);
});

// ─── GET /api/compliance/export/xero-csv ──────────────────────────────────────
router.get("/export/xero-csv", (_req, res) => {
  const quarter = getBASQuarter(new Date());
  const salesInQuarter = dailySales.filter(
    (d) => d.date >= quarter.start && d.date <= quarter.end
  );
  const totalSalesInclGST = salesInQuarter.reduce((s, d) => s + d.revenue, 0) || 35200;
  const totalPurchasesInclGST = parseFloat((totalSalesInclGST * 0.38).toFixed(2));
  const report = generateBASReport({ totalSalesInclGST, totalPurchasesInclGST, quarter });

  const csv = generateXeroGSTJournalRows(report);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="Xero-GST-Journal-${report.quarter}.csv"`);
  res.send(csv);
});

export default router;
