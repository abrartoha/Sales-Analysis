/**
 * Tabular business reports and the weekly email digest.
 *
 * Each report is described once — title, columns and a loader — and that one
 * description serves the JSON preview, the CSV download and the PDF the client
 * renders, so the three can never disagree.
 */
import { config } from "../config/env.js";
import { query } from "../db/pool.js";
import { categoryLabel } from "../data/financeCategories.js";
import { addDays, formatDate, startOfWeek, today, weekdayShort } from "../utils/dates.js";
import { buildBaseEmail, escHtml, sendBulkEmail } from "../utils/mailer.js";
import { formatAud, percentChange, percentOf, round1, round2 } from "../utils/money.js";
import { calculateShiftPay } from "../utils/penaltyRates.js";
import { getSummary, getTimeseries, getTopProducts } from "./salesAnalytics.js";
import { getSetting } from "./settingsService.js";

const text = (key, label) => ({ key, label, type: "text" });
const number = (key, label) => ({ key, label, type: "number" });
const currency = (key, label) => ({ key, label, type: "currency" });
const percent = (key, label) => ({ key, label, type: "percent" });
const date = (key, label) => ({ key, label, type: "date" });

function stockStatus(current, minimum) {
  if (current <= 0) return "Out of stock";
  if (minimum > 0 && current <= minimum * 0.5) return "Critical";
  if (minimum > 0 && current <= minimum) return "Low";
  return "OK";
}

export const REPORTS = {
  "sales-daily": {
    title: "Daily Sales",
    description: "Orders, revenue, average order value and gross profit for each trading day.",
    usesRange: true,
    columns: [
      date("date", "Date"),
      text("day", "Day"),
      number("orders", "Orders"),
      currency("revenue", "Revenue"),
      currency("avgOrderValue", "Avg order"),
      currency("costs", "Cost of goods"),
      currency("grossProfit", "Gross profit"),
    ],
    async load(range) {
      const rows = await getTimeseries(range, "day");
      const revenue = round2(rows.reduce((sum, row) => sum + row.revenue, 0));
      const orders = rows.reduce((sum, row) => sum + row.orders, 0);
      return {
        rows,
        totals: {
          day: "Total",
          orders,
          revenue,
          avgOrderValue: orders ? round2(revenue / orders) : 0,
          costs: round2(rows.reduce((sum, row) => sum + row.costs, 0)),
          grossProfit: round2(rows.reduce((sum, row) => sum + row.grossProfit, 0)),
        },
      };
    },
  },

  "product-performance": {
    title: "Product Performance",
    description: "Units sold, revenue, gross profit and margin for every product.",
    usesRange: true,
    columns: [
      text("name", "Product"),
      text("category", "Category"),
      number("units", "Units sold"),
      currency("revenue", "Revenue"),
      currency("grossProfit", "Gross profit"),
      percent("marginPct", "Margin"),
      percent("sharePct", "Share of sales"),
    ],
    async load(range) {
      const rows = await getTopProducts(range, { limit: 50, sort: "revenue" });
      return {
        rows,
        totals: {
          name: "Total",
          units: rows.reduce((sum, row) => sum + row.units, 0),
          revenue: round2(rows.reduce((sum, row) => sum + row.revenue, 0)),
          grossProfit: round2(rows.reduce((sum, row) => sum + row.grossProfit, 0)),
        },
      };
    },
  },

  "profit-loss": {
    title: "Profit & Loss",
    description: "Income and expenses by category, with each line as a share of income.",
    usesRange: true,
    columns: [
      text("type", "Type"),
      text("category", "Category"),
      text("subcategory", "Line"),
      currency("amount", "Amount"),
      percent("percentOfIncome", "% of income"),
    ],
    async load({ from, to }) {
      const { rows } = await query(
        `SELECT type, category, subcategory, SUM(amount)::float8 AS amount
         FROM finance_entries WHERE active AND date BETWEEN $1 AND $2
         GROUP BY type, category, subcategory
         ORDER BY type DESC, SUM(amount) DESC`,
        [from, to],
      );
      const income = rows.filter((row) => row.type === "income").reduce((sum, row) => sum + row.amount, 0);
      const expenses = rows.filter((row) => row.type === "expense").reduce((sum, row) => sum + row.amount, 0);
      return {
        rows: rows.map((row) => ({
          type: row.type === "income" ? "Income" : "Expense",
          category: categoryLabel(row.type, row.category),
          subcategory: categoryLabel(row.type, row.category, row.subcategory),
          amount: round2(row.amount),
          percentOfIncome: percentOf(row.amount, income),
        })),
        totals: {
          type: "Net profit",
          amount: round2(income - expenses),
          percentOfIncome: percentOf(income - expenses, income),
        },
        summary: { income: round2(income), expenses: round2(expenses), netProfit: round2(income - expenses) },
      };
    },
  },

  customers: {
    title: "Customers",
    description: "Loyalty members with tier, visit count, lifetime spend and last visit.",
    usesRange: false,
    columns: [
      text("name", "Customer"),
      text("email", "Email"),
      text("segment", "Tier"),
      number("visits", "Visits"),
      currency("totalSpent", "Lifetime spend"),
      date("lastVisit", "Last visit"),
      text("favorite", "Favourite"),
      date("joinedOn", "Member since"),
    ],
    async load() {
      const { rows } = await query(
        `SELECT name, email, segment, visits, total_spent, last_visit, favorite, joined_on
         FROM customers WHERE active ORDER BY total_spent DESC, name`,
      );
      return {
        rows: rows.map((row) => ({
          name: row.name,
          email: row.email ?? "",
          segment: row.segment,
          visits: row.visits,
          totalSpent: row.total_spent,
          lastVisit: row.last_visit,
          favorite: row.favorite ?? "",
          joinedOn: row.joined_on,
        })),
        totals: {
          name: `${rows.length} customers`,
          visits: rows.reduce((sum, row) => sum + row.visits, 0),
          totalSpent: round2(rows.reduce((sum, row) => sum + row.total_spent, 0)),
        },
      };
    },
  },

  inventory: {
    title: "Inventory Status",
    description: "Stock on hand against minimum levels, with stock value and supplier.",
    usesRange: false,
    columns: [
      text("name", "Item"),
      text("category", "Category"),
      number("currentStock", "On hand"),
      number("minStock", "Minimum"),
      text("unit", "Unit"),
      text("status", "Status"),
      currency("costPerUnit", "Unit cost"),
      currency("stockValue", "Stock value"),
      text("supplier", "Supplier"),
    ],
    async load() {
      const { rows } = await query(
        `SELECT name, category, unit, current_stock, min_stock, cost_per_unit, supplier
         FROM inventory_items WHERE active ORDER BY category, name`,
      );
      const mapped = rows.map((row) => ({
        name: row.name,
        category: row.category.replace(/-/g, " "),
        currentStock: row.current_stock,
        minStock: row.min_stock,
        unit: row.unit,
        status: stockStatus(row.current_stock, row.min_stock),
        costPerUnit: row.cost_per_unit,
        stockValue: round2(row.current_stock * row.cost_per_unit),
        supplier: row.supplier ?? "",
      }));
      return {
        rows: mapped,
        totals: {
          name: `${mapped.length} items`,
          stockValue: round2(mapped.reduce((sum, row) => sum + row.stockValue, 0)),
        },
      };
    },
  },

  labour: {
    title: "Labour & Rostered Pay",
    description: "Rostered hours and gross pay per staff member, including penalty rates.",
    usesRange: true,
    columns: [
      text("name", "Staff member"),
      text("role", "Role"),
      text("employmentType", "Employment"),
      number("shifts", "Shifts"),
      number("hours", "Hours"),
      currency("ordinaryPay", "Ordinary pay"),
      currency("penaltyPay", "Penalties"),
      currency("grossPay", "Gross pay"),
    ],
    async load({ from, to }) {
      const { rows } = await query(
        `SELECT s.id, s.name, s.role, s.employment_type, s.base_hourly_rate,
                rs.date, rs.start_time, rs.end_time, rs.break_minutes
         FROM roster_shifts rs
         JOIN rosters r ON r.id = rs.roster_id
         JOIN staff s ON s.id = rs.staff_id
         WHERE r.status IN ('published', 'sent') AND rs.date BETWEEN $1 AND $2`,
        [from, to],
      );
      const byStaff = new Map();
      for (const shift of rows) {
        const pay = calculateShiftPay({
          date: shift.date,
          startTime: shift.start_time.slice(0, 5),
          endTime: shift.end_time.slice(0, 5),
          breakMinutes: shift.break_minutes || 0,
          baseHourlyRate: shift.base_hourly_rate,
          employmentType: shift.employment_type,
        });
        if (!byStaff.has(shift.id)) {
          byStaff.set(shift.id, {
            name: shift.name,
            role: shift.role,
            employmentType: shift.employment_type,
            shifts: 0,
            hours: 0,
            ordinaryPay: 0,
            penaltyPay: 0,
            grossPay: 0,
          });
        }
        const entry = byStaff.get(shift.id);
        entry.shifts += 1;
        entry.hours += pay.hoursWorked;
        entry.ordinaryPay += pay.ordinaryPay;
        entry.penaltyPay += pay.penaltyPay;
        entry.grossPay += pay.grossPay;
      }
      const mapped = [...byStaff.values()]
        .map((entry) => ({
          ...entry,
          hours: round1(entry.hours),
          ordinaryPay: round2(entry.ordinaryPay),
          penaltyPay: round2(entry.penaltyPay),
          grossPay: round2(entry.grossPay),
        }))
        .sort((a, b) => b.grossPay - a.grossPay);
      const total = (key) => mapped.reduce((sum, row) => sum + row[key], 0);
      return {
        rows: mapped,
        totals: {
          name: "Total",
          shifts: total("shifts"),
          hours: round1(total("hours")),
          ordinaryPay: round2(total("ordinaryPay")),
          penaltyPay: round2(total("penaltyPay")),
          grossPay: round2(total("grossPay")),
        },
      };
    },
  },
};

export function listReports() {
  return Object.entries(REPORTS).map(([id, report]) => ({
    id,
    title: report.title,
    description: report.description,
    usesRange: report.usesRange,
    columns: report.columns,
  }));
}

/**
 * Run a report.
 * @param {string} id
 * @param {{ from: string, to: string }} range
 */
export async function runReport(id, range) {
  const report = REPORTS[id];
  if (!report) return null;
  const { rows, totals = null, summary = null } = await report.load(range);
  return {
    id,
    title: report.title,
    description: report.description,
    range: report.usesRange ? range : null,
    generatedAt: new Date().toISOString(),
    columns: report.columns,
    rows,
    totals,
    summary,
  };
}

/* ───────────────────────────── WEEKLY DIGEST ───────────────────────────── */

/** Figures for the most recent complete Monday–Sunday week. */
export async function buildWeeklyDigest() {
  const thisMonday = startOfWeek(today());
  const range = { from: addDays(thisMonday, -7), to: addDays(thisMonday, -1) };

  const [summary, days, topProducts, lowStock, invoices] = await Promise.all([
    getSummary(range),
    getTimeseries(range, "day"),
    getTopProducts(range, { limit: 5 }),
    query(
      `SELECT name, current_stock, min_stock, unit FROM inventory_items
       WHERE active AND min_stock > 0 AND current_stock <= min_stock ORDER BY current_stock / NULLIF(min_stock, 0) LIMIT 8`,
    ),
    query(
      `SELECT COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::float8 AS amount
       FROM invoices WHERE status = 'pending' AND due_date <= $1`,
      [addDays(today(), 7)],
    ),
  ]);

  const tradingDays = days.filter((day) => day.orders > 0);
  const best = tradingDays.reduce((top, day) => (!top || day.revenue > top.revenue ? day : top), null);
  const quietest = tradingDays.reduce((low, day) => (!low || day.revenue < low.revenue ? day : low), null);

  return {
    range,
    summary,
    best,
    quietest,
    topProducts,
    lowStock: lowStock.rows,
    invoicesDue: { count: invoices.rows[0].count, amount: round2(invoices.rows[0].amount) },
  };
}

function changeText(value) {
  if (value === null || value === undefined) return "";
  const colour = value >= 0 ? "#15803d" : "#dc2626";
  return ` <span style="color:${colour}; font-size:12px;">${value >= 0 ? "▲" : "▼"} ${Math.abs(value)}%</span>`;
}

export function renderWeeklyDigest(digest, recipientName) {
  const { range, summary, best, quietest, topProducts, lowStock, invoicesDue } = digest;
  const cell = (label, value, change) =>
    `<td style="padding:12px; background:#f8fafc; border-radius:8px; border:4px solid #fff;">
       <div style="font-size:11px; color:#64748b; text-transform:uppercase;">${label}</div>
       <div style="font-size:18px; font-weight:700; color:#1e293b;">${value}${changeText(change)}</div>
     </td>`;

  const productRows = topProducts
    .map(
      (product) =>
        `<tr><td>${escHtml(product.name)}</td><td style="text-align:right">${product.units}</td><td style="text-align:right">${formatAud(product.revenue)}</td></tr>`,
    )
    .join("");
  const stockRows = lowStock
    .map(
      (item) =>
        `<li>${escHtml(item.name)} — ${item.current_stock} ${escHtml(item.unit)} left (minimum ${item.min_stock})</li>`,
    )
    .join("");

  const bodyHtml = `
    <p style="font-size:14px; color:#475569;">Here is how the week of <strong>${formatDate(range.from, { day: "numeric", month: "long" })} – ${formatDate(range.to, { day: "numeric", month: "long" })}</strong> went.</p>
    <table style="margin:12px 0; border-collapse:separate;"><tr>
      ${cell("Revenue", formatAud(summary.revenue), summary.change.revenue)}
      ${cell("Orders", summary.orders.toLocaleString("en-AU"), summary.change.orders)}
      ${cell("Avg order", formatAud(summary.avgOrderValue), summary.change.avgOrderValue)}
    </tr></table>
    <p style="font-size:13px; color:#475569;">Gross margin was <strong>${summary.grossMarginPct}%</strong>.${
      best ? ` Busiest day: <strong>${weekdayShort(best.date)}</strong> (${formatAud(best.revenue)}).` : ""
    }${quietest && quietest !== best ? ` Quietest: <strong>${weekdayShort(quietest.date)}</strong> (${formatAud(quietest.revenue)}).` : ""}</p>
    <h3 style="font-size:14px; color:#1e293b; margin:20px 0 8px;">Top sellers</h3>
    <table><thead><tr><th>Product</th><th style="text-align:right">Units</th><th style="text-align:right">Revenue</th></tr></thead><tbody>${productRows}</tbody></table>
    ${
      lowStock.length
        ? `<h3 style="font-size:14px; color:#1e293b; margin:20px 0 8px;">Stock to reorder</h3><ul style="font-size:13px; color:#475569; padding-left:18px;">${stockRows}</ul>`
        : ""
    }
    ${
      invoicesDue.count
        ? `<p style="font-size:13px; color:#475569;"><strong>${invoicesDue.count}</strong> supplier invoice${invoicesDue.count === 1 ? "" : "s"} totalling <strong>${formatAud(invoicesDue.amount)}</strong> fall due within the next week.</p>`
        : ""
    }`;

  return buildBaseEmail({
    recipientName,
    bodyHtml,
    subtitle: "Weekly business report",
    signOff: "Open the dashboard for the full breakdown.",
    footerNote: "You receive this because weekly reports are switched on in Reports.",
  });
}

/**
 * Email the weekly digest to the configured recipients.
 * @param {string[]} [overrideRecipients] send only to these addresses (used by "send a test")
 */
export async function sendWeeklyDigest(overrideRecipients) {
  const schedule = await getSetting("weeklyReport");
  const recipients = (overrideRecipients ?? schedule.recipients ?? []).map((email) => ({ email }));
  if (!recipients.length) return { sent: [], failed: [], skipped: "No recipients configured." };

  const digest = await buildWeeklyDigest();
  const subject = `${config.business.name} weekly report — ${formatDate(digest.range.from, { day: "numeric", month: "short" })} to ${formatDate(digest.range.to, { day: "numeric", month: "short" })}`;
  return sendBulkEmail(recipients, subject, () => renderWeeklyDigest(digest, "there"));
}

/** Week-over-week headline used by the digest preview in the UI. */
export async function weeklyDigestPreview() {
  const digest = await buildWeeklyDigest();
  return {
    range: digest.range,
    revenue: digest.summary.revenue,
    revenueChange: digest.summary.change.revenue,
    orders: digest.summary.orders,
    ordersChange: percentChange(digest.summary.orders, digest.summary.previous.orders),
    avgOrderValue: digest.summary.avgOrderValue,
    grossMarginPct: digest.summary.grossMarginPct,
    topProducts: digest.topProducts.map((product) => ({
      name: product.name,
      units: product.units,
      revenue: product.revenue,
    })),
    lowStockCount: digest.lowStock.length,
    invoicesDue: digest.invoicesDue,
  };
}
