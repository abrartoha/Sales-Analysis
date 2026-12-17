/**
 * Australian GST (Goods and Services Tax) Utilities
 * GST rate: 10% (set by A New Tax System (Goods and Services Tax) Act 1999)
 *
 * BAS (Business Activity Statement) is lodged with the ATO to report:
 *   - GST collected on sales (1A)
 *   - GST credits on purchases (1B)
 *   - Net GST payable or refundable (1C / 1D)
 *
 * Reference: https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst
 */

export const GST_RATE = 0.10; // 10%

/**
 * Extract GST amount from a GST-inclusive price.
 * Formula: inclusive / 11
 * @param {number} inclusiveAmount
 * @returns {number}
 */
export function extractGST(inclusiveAmount) {
  return parseFloat((inclusiveAmount / 11).toFixed(2));
}

/**
 * Remove GST to get the GST-exclusive (net) price.
 * Formula: inclusive * 10/11
 * @param {number} inclusiveAmount
 * @returns {number}
 */
export function removeGST(inclusiveAmount) {
  return parseFloat(((inclusiveAmount * 10) / 11).toFixed(2));
}

/**
 * Add GST to a GST-exclusive amount.
 * Formula: exclusive * 1.1
 * @param {number} exclusiveAmount
 * @returns {number}
 */
export function addGST(exclusiveAmount) {
  return parseFloat((exclusiveAmount * 1.1).toFixed(2));
}

/**
 * Determines the BAS quarter label (e.g., "Q1 2026") for a given date.
 * ATO quarters:
 *   Q1: 1 Jul – 30 Sep
 *   Q2: 1 Oct – 31 Dec
 *   Q3: 1 Jan – 31 Mar
 *   Q4: 1 Apr – 30 Jun
 * @param {Date|string} date
 * @returns {{ quarter: string, start: string, end: string, label: string }}
 */
export function getBASQuarter(date) {
  const d = typeof date === "string" ? new Date(date) : date;
  const month = d.getMonth() + 1; // 1-12
  const year = d.getFullYear();

  if (month >= 7 && month <= 9) {
    return {
      quarter: `Q1-FY${year + 1}`,
      label: `Q1 FY${year}/${String(year + 1).slice(2)} (Jul–Sep ${year})`,
      start: `${year}-07-01`,
      end: `${year}-09-30`,
    };
  } else if (month >= 10 && month <= 12) {
    return {
      quarter: `Q2-FY${year + 1}`,
      label: `Q2 FY${year}/${String(year + 1).slice(2)} (Oct–Dec ${year})`,
      start: `${year}-10-01`,
      end: `${year}-12-31`,
    };
  } else if (month >= 1 && month <= 3) {
    return {
      quarter: `Q3-FY${year}`,
      label: `Q3 FY${year - 1}/${String(year).slice(2)} (Jan–Mar ${year})`,
      start: `${year}-01-01`,
      end: `${year}-03-31`,
    };
  } else {
    return {
      quarter: `Q4-FY${year}`,
      label: `Q4 FY${year - 1}/${String(year).slice(2)} (Apr–Jun ${year})`,
      start: `${year}-04-01`,
      end: `${year}-06-30`,
    };
  }
}

/**
 * Get all four BAS quarters for a financial year.
 * @param {number} fiscalYear - e.g. 2026 means FY2025/26
 * @returns {Array}
 */
export function getFiscalYearQuarters(fiscalYear) {
  const fy = fiscalYear;
  return [
    { quarter: `Q1-FY${fy}`, label: `Q1 (Jul–Sep ${fy - 1})`, start: `${fy - 1}-07-01`, end: `${fy - 1}-09-30` },
    { quarter: `Q2-FY${fy}`, label: `Q2 (Oct–Dec ${fy - 1})`, start: `${fy - 1}-10-01`, end: `${fy - 1}-12-31` },
    { quarter: `Q3-FY${fy}`, label: `Q3 (Jan–Mar ${fy})`,   start: `${fy}-01-01`,   end: `${fy}-03-31` },
    { quarter: `Q4-FY${fy}`, label: `Q4 (Apr–Jun ${fy})`,   start: `${fy}-04-01`,   end: `${fy}-06-30` },
  ];
}

/**
 * Generates a BAS report summary from sales and expenses data.
 * @param {object} params
 * @param {number} params.totalSalesInclGST   - Total sales including GST (field 1A basis)
 * @param {number} params.totalPurchasesInclGST - Total purchases including GST (field 1B basis)
 * @param {object} params.quarter - Quarter info from getBASQuarter()
 * @returns {object} BAS report fields
 */
export function generateBASReport({ totalSalesInclGST, totalPurchasesInclGST, quarter }) {
  const gstOnSales = extractGST(totalSalesInclGST);          // 1A: GST you collected
  const gstCreditsOnPurchases = extractGST(totalPurchasesInclGST); // 1B: GST credits
  const netGST = parseFloat((gstOnSales - gstCreditsOnPurchases).toFixed(2)); // Net GST

  const salesExclGST = removeGST(totalSalesInclGST);
  const purchasesExclGST = removeGST(totalPurchasesInclGST);

  return {
    quarter: quarter.quarter,
    quarterLabel: quarter.label,
    periodStart: quarter.start,
    periodEnd: quarter.end,

    // BAS Labels (ATO box numbers)
    field_G1_totalSalesInclGST: totalSalesInclGST,
    field_1A_gstOnSales: gstOnSales,
    field_G10_capitalPurchases: 0, // Not tracked in this version
    field_G11_nonCapitalPurchases: totalPurchasesInclGST,
    field_1B_gstCredits: gstCreditsOnPurchases,
    field_9_netGST: netGST,

    // Derived fields
    salesExclGST,
    purchasesExclGST,
    grossProfit: parseFloat((salesExclGST - purchasesExclGST).toFixed(2)),

    // Status
    status: netGST > 0 ? "payable" : "refundable",
    netGSTDirection: netGST > 0 ? "You owe ATO" : "ATO owes you",
    dueDate: getBASDueDate(quarter.end),
  };
}

/**
 * Returns the BAS lodgment due date (28 days after quarter end, approximately).
 * @param {string} quarterEnd - YYYY-MM-DD
 * @returns {string} due date
 */
function getBASDueDate(quarterEnd) {
  const d = new Date(quarterEnd);
  d.setDate(d.getDate() + 28);
  return d.toISOString().slice(0, 10);
}

/**
 * Calculates GST summary from an array of daily sales records.
 * @param {Array<{ date: string, revenue: number }>} dailySalesArray
 * @returns {object}
 */
export function calcGSTSummary(dailySalesArray) {
  const totalInclGST = dailySalesArray.reduce((sum, d) => sum + (d.revenue || 0), 0);
  const gstCollected = extractGST(totalInclGST);
  const totalExclGST = removeGST(totalInclGST);

  return {
    totalInclGST: parseFloat(totalInclGST.toFixed(2)),
    totalExclGST: parseFloat(totalExclGST.toFixed(2)),
    gstCollected: parseFloat(gstCollected.toFixed(2)),
    gstRate: "10%",
  };
}

/**
 * Generates a Xero-compatible journal CSV row string for GST.
 * @param {object} basReport - from generateBASReport()
 * @returns {string[]} CSV rows
 */
export function generateXeroGSTJournalRows(basReport) {
  const rows = [
    ["Date", "Source", "Description", "Account", "Debit", "Credit"],
    [
      basReport.periodEnd,
      "BAS",
      `GST on Sales ${basReport.quarterLabel}`,
      "GST Collected",
      "",
      basReport.field_1A_gstOnSales.toFixed(2),
    ],
    [
      basReport.periodEnd,
      "BAS",
      `GST Credits on Purchases ${basReport.quarterLabel}`,
      "GST Paid",
      basReport.field_1B_gstCredits.toFixed(2),
      "",
    ],
    [
      basReport.periodEnd,
      "BAS",
      `Net GST ${basReport.field_9_netGST > 0 ? "Payable" : "Receivable"}`,
      "GST Clearing",
      basReport.field_9_netGST > 0 ? basReport.field_9_netGST.toFixed(2) : "",
      basReport.field_9_netGST < 0 ? Math.abs(basReport.field_9_netGST).toFixed(2) : "",
    ],
  ];
  return rows.map((r) => r.join(",")).join("\n");
}
