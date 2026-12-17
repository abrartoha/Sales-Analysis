/**
 * Australian GST and Business Activity Statement (BAS) helpers.
 *
 * GST is 10%, so a GST-inclusive amount contains one eleventh tax. The BAS
 * reports GST collected on sales (label 1A) against GST credits on purchases
 * (label 1B) for each quarter of the July–June financial year.
 *
 * Reference: https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst
 */
import { rowsToCsv } from "./csv.js";
import { round2 } from "./money.js";

export const GST_RATE = 0.1;

/** GST contained in a GST-inclusive amount. */
export function extractGST(inclusiveAmount) {
  return round2(inclusiveAmount / 11);
}

/** GST-exclusive value of a GST-inclusive amount. */
export function removeGST(inclusiveAmount) {
  return round2((inclusiveAmount * 10) / 11);
}

/** GST-inclusive value of a GST-exclusive amount. */
export function addGST(exclusiveAmount) {
  return round2(exclusiveAmount * 1.1);
}

/** The financial year a date falls in, named by the year it ends (FY2027 = Jul 2026 – Jun 2027). */
export function fiscalYearOf(dateString) {
  const [year, month] = dateString.split("-").map(Number);
  return month >= 7 ? year + 1 : year;
}

const shortYear = (year) => String(year).slice(2);

/**
 * The four BAS quarters of a financial year.
 * @param {number} fiscalYear e.g. 2027 for FY2026/27
 */
export function getFiscalYearQuarters(fiscalYear) {
  const start = fiscalYear - 1;
  const fy = `FY${start}/${shortYear(fiscalYear)}`;
  return [
    {
      quarter: `Q1-FY${fiscalYear}`,
      label: `Q1 ${fy} (Jul–Sep ${start})`,
      start: `${start}-07-01`,
      end: `${start}-09-30`,
      dueDate: `${start}-10-28`,
    },
    {
      quarter: `Q2-FY${fiscalYear}`,
      label: `Q2 ${fy} (Oct–Dec ${start})`,
      start: `${start}-10-01`,
      end: `${start}-12-31`,
      // The December quarter gets an extra month.
      dueDate: `${fiscalYear}-02-28`,
    },
    {
      quarter: `Q3-FY${fiscalYear}`,
      label: `Q3 ${fy} (Jan–Mar ${fiscalYear})`,
      start: `${fiscalYear}-01-01`,
      end: `${fiscalYear}-03-31`,
      dueDate: `${fiscalYear}-04-28`,
    },
    {
      quarter: `Q4-FY${fiscalYear}`,
      label: `Q4 ${fy} (Apr–Jun ${fiscalYear})`,
      start: `${fiscalYear}-04-01`,
      end: `${fiscalYear}-06-30`,
      dueDate: `${fiscalYear}-07-28`,
    },
  ];
}

/**
 * The BAS quarter containing a date.
 * @param {string} dateString `YYYY-MM-DD`
 */
export function getBASQuarter(dateString) {
  return getFiscalYearQuarters(fiscalYearOf(dateString)).find(
    (quarter) => dateString >= quarter.start && dateString <= quarter.end,
  );
}

/** Look up a quarter by its key, e.g. `Q2-FY2027`. */
export function findQuarter(key) {
  const match = /^Q[1-4]-FY(\d{4})$/.exec(key ?? "");
  if (!match) return null;
  return getFiscalYearQuarters(Number(match[1])).find((quarter) => quarter.quarter === key) ?? null;
}

/**
 * BAS figures for a quarter.
 * @param {{ totalSales: number, gstFreeSales?: number, purchasesWithGst: number, quarter: object }} input
 *   `totalSales` is everything sold (G1); `gstFreeSales` the part with no GST in it (G3);
 *   `purchasesWithGst` the GST-inclusive purchases that carry a credit (G11).
 */
export function generateBASReport({ totalSales, gstFreeSales = 0, purchasesWithGst, quarter }) {
  const taxableSales = totalSales - gstFreeSales;
  const gstOnSales = extractGST(taxableSales);
  const gstCredits = extractGST(purchasesWithGst);
  const netGST = round2(gstOnSales - gstCredits);

  return {
    quarter: quarter.quarter,
    quarterLabel: quarter.label,
    periodStart: quarter.start,
    periodEnd: quarter.end,
    dueDate: quarter.dueDate,

    field_G1_totalSalesInclGST: round2(totalSales),
    field_G3_gstFreeSales: round2(gstFreeSales),
    field_1A_gstOnSales: gstOnSales,
    field_G11_nonCapitalPurchases: round2(purchasesWithGst),
    field_1B_gstCredits: gstCredits,
    field_9_netGST: netGST,

    status: netGST > 0 ? "payable" : "refundable",
    netGSTDirection: netGST > 0 ? "You owe the ATO" : "The ATO owes you",
  };
}

/** A BAS summary laid out for a spreadsheet. */
export function basReportToCsv(report) {
  return rowsToCsv([
    ["BAS summary", report.quarterLabel],
    ["Period", `${report.periodStart} to ${report.periodEnd}`],
    ["Lodgement due", report.dueDate],
    [],
    ["ATO label", "Description", "Amount (AUD)"],
    ["G1", "Total sales (including GST)", report.field_G1_totalSalesInclGST.toFixed(2)],
    ["G3", "GST-free sales", report.field_G3_gstFreeSales.toFixed(2)],
    ["1A", "GST on sales", report.field_1A_gstOnSales.toFixed(2)],
    ["G11", "Non-capital purchases (including GST)", report.field_G11_nonCapitalPurchases.toFixed(2)],
    ["1B", "GST on purchases", report.field_1B_gstCredits.toFixed(2)],
    ["9", "Net GST payable / (refundable)", report.field_9_netGST.toFixed(2)],
    [],
    ["Status", report.netGSTDirection],
    ["Note", "Prepared from recorded ledger entries. Have your accountant review before lodging."],
  ]);
}

/** Journal lines for the quarter's GST, in a shape Xero's manual journal import accepts. */
export function generateXeroGSTJournalRows(report) {
  const net = report.field_9_netGST;
  return rowsToCsv([
    ["Date", "Source", "Description", "Account", "Debit", "Credit"],
    [
      report.periodEnd,
      "BAS",
      `GST on sales ${report.quarterLabel}`,
      "GST Collected",
      "",
      report.field_1A_gstOnSales.toFixed(2),
    ],
    [
      report.periodEnd,
      "BAS",
      `GST on purchases ${report.quarterLabel}`,
      "GST Paid",
      report.field_1B_gstCredits.toFixed(2),
      "",
    ],
    [
      report.periodEnd,
      "BAS",
      `Net GST ${net > 0 ? "payable" : "receivable"}`,
      "GST Clearing",
      net > 0 ? net.toFixed(2) : "",
      net < 0 ? Math.abs(net).toFixed(2) : "",
    ],
  ]);
}
