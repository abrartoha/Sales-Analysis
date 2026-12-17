import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { query } from "../db/pool.js";
import { getUpcomingHolidays } from "../utils/holidays.js";
import { calcGSTSummary, generateBASReport, generateXeroGSTJournalRows, removeGST, extractGST, getBASQuarter, getFiscalYearQuarters } from "../utils/gst.js";
import { getPenaltyRatesReference, MINIMUM_HOURLY_RATES } from "../utils/penaltyRates.js";
import { monthlyRevenue, dailySales, weeklyRevenue } from "../db/mockStore.js";

const router = Router();
router.use(requireAuth);

const DEFAULT_SURCHARGES = {
  enabled: true, weekendRate: 10, publicHolidayRate: 15, disclosedOnMenu: true,
};

const DEFAULT_DELIVERY_PLATFORMS = [
  { id: "uber-eats", name: "Uber Eats", commissionRate: 30, enabled: true, monthlyOrders: 245, monthlyRevenue: 3680 },
  { id: "doordash", name: "DoorDash", commissionRate: 30, enabled: true, monthlyOrders: 128, monthlyRevenue: 1920 },
  { id: "menulog", name: "Menulog", commissionRate: 35, enabled: false, monthlyOrders: 0, monthlyRevenue: 0 },
];

async function getSetting(key, defaultValue) {
  const { rows } = await query("SELECT value FROM settings WHERE key = $1", [key]);
  return rows.length ? rows[0].value : defaultValue;
}

async function setSetting(key, value) {
  await query(
    "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW()",
    [key, JSON.stringify(value)]
  );
  return value;
}

// GET /api/compliance/gst
router.get("/gst", (req, res) => {
  const { period = "current-quarter" } = req.query;
  const allDailySales = dailySales;
  const quarter = getBASQuarter(new Date());

  let salesInPeriod = allDailySales;
  if (period === "current-quarter") {
    salesInPeriod = allDailySales.filter((d) => d.date >= quarter.start && d.date <= quarter.end);
  }

  const gstSummary = calcGSTSummary(salesInPeriod);
  const estimatedPurchasesInclGST = parseFloat((gstSummary.totalInclGST * 0.35).toFixed(2));
  const gstCreditsOnPurchases = extractGST(estimatedPurchasesInclGST);
  const netGSTPayable = parseFloat((gstSummary.gstCollected - gstCreditsOnPurchases).toFixed(2));

  const monthlyGST = monthlyRevenue.map((m) => ({
    month: m.month, revenueInclGST: m.revenue, revenueExclGST: removeGST(m.revenue),
    gstCollected: extractGST(m.revenue), estimatedCredits: extractGST(m.revenue * 0.35),
    netGST: parseFloat((extractGST(m.revenue) - extractGST(m.revenue * 0.35)).toFixed(2)),
  }));

  res.json({
    period: period === "current-quarter" ? quarter : { label: "All available data" },
    summary: {
      ...gstSummary, estimatedPurchasesInclGST,
      gstCreditsOnPurchases: parseFloat(gstCreditsOnPurchases.toFixed(2)),
      netGSTPayable, status: netGSTPayable > 0 ? "payable" : "refundable",
    },
    quarterlyBreakdown: getFiscalYearQuarters(2026).map((q) => {
      const sales = allDailySales.filter((d) => d.date >= q.start && d.date <= q.end);
      const s = calcGSTSummary(sales);
      return { ...q, totalSalesInclGST: s.totalInclGST, gstCollected: s.gstCollected,
        netGST: parseFloat((s.gstCollected - extractGST(s.totalInclGST * 0.35)).toFixed(2)) };
    }),
    monthlyGST,
  });
});

// GET /api/compliance/bas
router.get("/bas", (req, res) => {
  const { quarter: quarterKey } = req.query;
  let quarter;
  if (quarterKey) {
    quarter = getFiscalYearQuarters(2026).find((q) => q.quarter === quarterKey);
    if (!quarter) return res.status(400).json({ error: `Unknown quarter: ${quarterKey}` });
  } else { quarter = getBASQuarter(new Date()); }

  const salesInQuarter = dailySales.filter((d) => d.date >= quarter.start && d.date <= quarter.end);
  const totalSalesInclGST = salesInQuarter.reduce((s, d) => s + d.revenue, 0) || 35200;
  const totalPurchasesInclGST = parseFloat((totalSalesInclGST * 0.38).toFixed(2));
  const report = generateBASReport({ totalSalesInclGST, totalPurchasesInclGST, quarter });

  report.breakdown = [
    { label: "Total Sales (GST-inclusive) — G1", value: report.field_G1_totalSalesInclGST, field: "G1" },
    { label: "GST Collected on Sales — 1A", value: report.field_1A_gstOnSales, field: "1A", highlight: true },
    { label: "Non-capital Purchases — G11", value: report.field_G11_nonCapitalPurchases, field: "G11" },
    { label: "GST Credits on Purchases — 1B", value: report.field_1B_gstCredits, field: "1B", highlight: true },
    { label: "Net GST (1A − 1B) — 9", value: report.field_9_netGST, field: "9", highlight: true, net: true },
  ];
  report.availableQuarters = getFiscalYearQuarters(2026);
  res.json(report);
});

// GET /api/compliance/surcharges
router.get("/surcharges", async (_req, res) => {
  try { res.json(await getSetting("surcharges", DEFAULT_SURCHARGES)); }
  catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// PUT /api/compliance/surcharges
router.put("/surcharges", async (req, res) => {
  const { enabled, weekendRate, publicHolidayRate, disclosedOnMenu } = req.body;
  if (weekendRate !== undefined && (weekendRate < 0 || weekendRate > 20))
    return res.status(400).json({ error: "weekendRate must be between 0 and 20 percent." });
  if (publicHolidayRate !== undefined && (publicHolidayRate < 0 || publicHolidayRate > 25))
    return res.status(400).json({ error: "publicHolidayRate must be between 0 and 25 percent." });

  try {
    const current = await getSetting("surcharges", DEFAULT_SURCHARGES);
    const updated = await setSetting("surcharges", {
      enabled: enabled !== undefined ? Boolean(enabled) : current.enabled,
      weekendRate: weekendRate !== undefined ? parseFloat(weekendRate) : current.weekendRate,
      publicHolidayRate: publicHolidayRate !== undefined ? parseFloat(publicHolidayRate) : current.publicHolidayRate,
      disclosedOnMenu: disclosedOnMenu !== undefined ? Boolean(disclosedOnMenu) : current.disclosedOnMenu,
      updatedAt: new Date().toISOString(),
    });
    res.json(updated);
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// GET /api/compliance/holidays
router.get("/holidays", (req, res) => {
  const { limit = 12 } = req.query;
  const holidays = getUpcomingHolidays(parseInt(limit));
  res.json({ holidays, total: holidays.length });
});

// GET /api/compliance/penalty-rates
router.get("/penalty-rates", (_req, res) => {
  res.json({
    awardName: "Restaurant Industry Award 2020 (MA000119)",
    awardUrl: "https://www.fairwork.gov.au/employment-conditions/awards/awards-summary/ma000119-summary",
    effectiveFrom: "1 July 2024", minimumHourlyRates: MINIMUM_HOURLY_RATES,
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

// GET /api/compliance/labour-cost
router.get("/labour-cost", async (_req, res) => {
  try {
    const { rows: staff } = await query("SELECT * FROM staff WHERE active = TRUE");
    const { rows: rosterRows } = await query(
      "SELECT r.week_start_date, rs.staff_id, rs.start_time, rs.end_time, rs.break_minutes FROM rosters r JOIN roster_shifts rs ON rs.roster_id = r.id WHERE r.status IN ('published','sent')"
    );

    const staffMap = Object.fromEntries(staff.map((s) => [s.id, s]));
    const weeklyMap = {};
    for (const s of rosterRows) {
      const wk = s.week_start_date instanceof Date ? s.week_start_date.toISOString().slice(0, 10) : s.week_start_date;
      if (!weeklyMap[wk]) weeklyMap[wk] = { totalPayroll: 0, shiftCount: 0 };
      const member = staffMap[s.staff_id];
      if (!member) continue;
      const [sh, sm] = s.start_time.slice(0, 5).split(":").map(Number);
      const [eh, em] = s.end_time.slice(0, 5).split(":").map(Number);
      const hours = Math.max(0, ((eh * 60 + em) - (sh * 60 + sm) - (s.break_minutes || 0)) / 60);
      weeklyMap[wk].totalPayroll += hours * parseFloat(member.base_hourly_rate);
      weeklyMap[wk].shiftCount += 1;
    }

    const weeklyPayrolls = Object.entries(weeklyMap)
      .map(([weekStartDate, d]) => ({ weekStartDate, totalPayroll: parseFloat(d.totalPayroll.toFixed(2)), shiftCount: d.shiftCount }))
      .sort((a, b) => a.weekStartDate.localeCompare(b.weekStartDate));

    const revenueSummary = weeklyRevenue.reduce((acc, d) => { acc.totalRevenue += d.revenue; acc.totalCosts += d.costs || 0; return acc; }, { totalRevenue: 0, totalCosts: 0 });
    const avgWeeklyRevenue = revenueSummary.totalRevenue / (weeklyRevenue.length || 1);
    const avgWeeklyPayroll = weeklyPayrolls.length
      ? weeklyPayrolls.reduce((s, w) => s + w.totalPayroll, 0) / weeklyPayrolls.length
      : staff.reduce((s, m) => s + parseFloat(m.base_hourly_rate) * 30, 0);

    const labourCostPct = avgWeeklyRevenue > 0 ? parseFloat(((avgWeeklyPayroll / avgWeeklyRevenue) * 100).toFixed(1)) : 0;

    res.json({
      staffCount: staff.length,
      staffByEmploymentType: {
        "full-time": staff.filter((s) => s.employment_type === "full-time").length,
        "part-time": staff.filter((s) => s.employment_type === "part-time").length,
        casual: staff.filter((s) => s.employment_type === "casual").length,
      },
      avgWeeklyRevenue: parseFloat(avgWeeklyRevenue.toFixed(2)),
      avgWeeklyPayroll: parseFloat(avgWeeklyPayroll.toFixed(2)),
      labourCostPercent: labourCostPct,
      benchmark: { healthy: "28-35%", warning: "35-40%", critical: ">40%" },
      status: labourCostPct < 35 ? "healthy" : labourCostPct < 40 ? "warning" : "critical",
      weeklyPayrolls: weeklyPayrolls.slice(-8),
    });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// GET /api/compliance/delivery
router.get("/delivery", async (_req, res) => {
  try {
    const platforms = await getSetting("deliveryPlatforms", DEFAULT_DELIVERY_PLATFORMS);
    const enriched = platforms.map((p) => {
      const commissionAmount = parseFloat((p.monthlyRevenue * (p.commissionRate / 100)).toFixed(2));
      const netRevenue = parseFloat((p.monthlyRevenue - commissionAmount).toFixed(2));
      const effectiveMargin = p.monthlyRevenue > 0 ? parseFloat(((netRevenue / p.monthlyRevenue) * 100).toFixed(1)) : 0;
      return { ...p, commissionAmount, netRevenue, effectiveMargin };
    });
    const totalGross = enriched.reduce((s, p) => s + p.monthlyRevenue, 0);
    const totalCommission = enriched.reduce((s, p) => s + p.commissionAmount, 0);
    const totalNet = enriched.reduce((s, p) => s + p.netRevenue, 0);
    res.json({
      platforms: enriched,
      summary: { totalGrossRevenue: parseFloat(totalGross.toFixed(2)), totalCommission: parseFloat(totalCommission.toFixed(2)),
        totalNetRevenue: parseFloat(totalNet.toFixed(2)),
        overallMargin: totalGross > 0 ? parseFloat(((totalNet / totalGross) * 100).toFixed(1)) : 0 },
    });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// POST /api/compliance/delivery
router.post("/delivery", async (req, res) => {
  const { id, name, commissionRate, enabled, monthlyOrders, monthlyRevenue: rev } = req.body;
  if (!id || !name) return res.status(400).json({ error: "id and name are required." });
  if (commissionRate < 0 || commissionRate > 60) return res.status(400).json({ error: "commissionRate must be between 0 and 60." });

  try {
    const platforms = await getSetting("deliveryPlatforms", DEFAULT_DELIVERY_PLATFORMS);
    const platform = { id, name, commissionRate: parseFloat(commissionRate), enabled: Boolean(enabled), monthlyOrders: parseInt(monthlyOrders || 0), monthlyRevenue: parseFloat(rev || 0) };
    const idx = platforms.findIndex((p) => p.id === id);
    if (idx >= 0) platforms[idx] = platform; else platforms.push(platform);
    await setSetting("deliveryPlatforms", platforms);
    res.json(platform);
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// GET /api/compliance/export/bas-csv
router.get("/export/bas-csv", (_req, res) => {
  const quarter = getBASQuarter(new Date());
  const salesInQuarter = dailySales.filter((d) => d.date >= quarter.start && d.date <= quarter.end);
  const totalSalesInclGST = salesInQuarter.reduce((s, d) => s + d.revenue, 0) || 35200;
  const totalPurchasesInclGST = parseFloat((totalSalesInclGST * 0.38).toFixed(2));
  const report = generateBASReport({ totalSalesInclGST, totalPurchasesInclGST, quarter });

  const rows = [
    ["BAS Report", report.quarterLabel], ["Period", `${report.periodStart} to ${report.periodEnd}`], ["Due Date", report.dueDate], [],
    ["ATO Field", "Description", "Amount (AUD)"],
    ["G1", "Total Sales (GST-inclusive)", report.field_G1_totalSalesInclGST.toFixed(2)],
    ["G3", "GST-free Sales (estimate)", "0.00"],
    ["1A", "GST Collected on Sales", report.field_1A_gstOnSales.toFixed(2)],
    ["G11", "Non-capital Purchases (GST-inclusive)", report.field_G11_nonCapitalPurchases.toFixed(2)],
    ["1B", "GST Credits on Purchases", report.field_1B_gstCredits.toFixed(2)],
    ["9", "Net GST Payable / (Refundable)", report.field_9_netGST.toFixed(2)], [],
    ["Status", report.netGSTDirection], ["Note", "This is an estimate. Verify with your accountant before lodging."],
  ];
  const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="BAS-${report.quarter}.csv"`);
  res.send(csv);
});

// GET /api/compliance/export/xero-csv
router.get("/export/xero-csv", (_req, res) => {
  const quarter = getBASQuarter(new Date());
  const salesInQuarter = dailySales.filter((d) => d.date >= quarter.start && d.date <= quarter.end);
  const totalSalesInclGST = salesInQuarter.reduce((s, d) => s + d.revenue, 0) || 35200;
  const totalPurchasesInclGST = parseFloat((totalSalesInclGST * 0.38).toFixed(2));
  const report = generateBASReport({ totalSalesInclGST, totalPurchasesInclGST, quarter });
  const csv = generateXeroGSTJournalRows(report);
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="Xero-GST-Journal-${report.quarter}.csv"`);
  res.send(csv);
});

export default router;
