/**
 * Posting to the ledger.
 *
 * Orders are the operational record of what was sold; `finance_entries` is the
 * profit-and-loss ledger. Each trading day's completed orders are summarised
 * into a handful of income entries (one per revenue line and GST treatment) so
 * the two always agree. Posting is idempotent: re-posting a day rewrites that
 * day's entries, which is what happens when an order is added or refunded.
 */
import { query, withTransaction } from "../db/pool.js";
import { formatDate } from "../utils/dates.js";
import { roundPreservingTotal } from "../utils/money.js";

const DELIVERY_PLATFORMS = ["uber-eats", "doordash", "menulog"];

/** Where each kind of sale lands in the chart of accounts. */
const REVENUE_LINE_SQL = `
  CASE
    WHEN o.channel IN ('uber-eats', 'doordash', 'menulog') THEN 'delivery-platform'
    WHEN o.channel = 'online' THEN 'delivery-platform'
    ELSE 'sales-revenue'
  END AS category,
  CASE
    WHEN o.channel IN ('uber-eats', 'doordash', 'menulog') THEN o.channel
    WHEN o.channel = 'online' THEN 'own-delivery'
    WHEN oi.category IN ('Coffee', 'Specialty') THEN 'coffee-hot-drinks'
    WHEN oi.category = 'Cold Drinks' THEN 'cold-drinks-smoothies'
    WHEN oi.category IN ('Pastry', 'Food') THEN 'food-meals'
    WHEN oi.category = 'Retail' THEN 'merchandise'
    ELSE 'other-sales'
  END AS subcategory`;

const LINE_LABELS = {
  "coffee-hot-drinks": "Coffee & hot drinks",
  "cold-drinks-smoothies": "Cold drinks",
  "food-meals": "Food & bakery",
  merchandise: "Retail & merchandise",
  "other-sales": "Other sales",
  "uber-eats": "Uber Eats orders",
  doordash: "DoorDash orders",
  menulog: "Menulog orders",
  "own-delivery": "Online orders",
};

/**
 * Post (or re-post) sales for an inclusive date range.
 * @param {string} from `YYYY-MM-DD`
 * @param {string} to `YYYY-MM-DD`
 * @returns {Promise<number>} ledger entries written
 */
export async function postSalesToLedger(from, to = from) {
  // Order-level discounts and surcharges are spread across lines in
  // proportion to each line's share of the order.
  const { rows } = await query(
    `SELECT o.business_date AS date,
            ${REVENUE_LINE_SQL},
            NOT oi.gst_free AS gst_included,
            SUM(oi.line_total * o.total / NULLIF(o.subtotal, 0))::float8 AS amount,
            COUNT(DISTINCT o.id)::int AS orders
     FROM orders o
     JOIN order_items oi ON oi.order_id = o.id
     WHERE o.status = 'completed' AND o.business_date BETWEEN $1 AND $2
     GROUP BY 1, 2, 3, 4`,
    [from, to],
  );

  // Round within each day so the day's ledger total equals its order total.
  const byDate = new Map();
  for (const row of rows) {
    if (!byDate.has(row.date)) byDate.set(row.date, []);
    byDate.get(row.date).push(row);
  }
  const entries = [];
  for (const [date, lines] of byDate) {
    const amounts = roundPreservingTotal(lines.map((line) => line.amount ?? 0));
    lines.forEach((line, index) => {
      if (amounts[index] <= 0) return;
      const label = LINE_LABELS[line.subcategory] ?? line.subcategory;
      entries.push({
        date,
        category: line.category,
        subcategory: line.subcategory,
        gstIncluded: line.gst_included,
        amount: amounts[index],
        description: `${label} — POS takings ${formatDate(date, { day: "numeric", month: "short" })} (${line.orders} orders)`,
        ref: `${date}|${line.category}/${line.subcategory}|${line.gst_included ? "gst" : "gst-free"}`,
      });
    });
  }

  await withTransaction(async (client) => {
    // Retire the range first so lines that no longer have sales disappear.
    await client.query(
      "UPDATE finance_entries SET active = FALSE WHERE source = 'pos' AND active AND date BETWEEN $1 AND $2",
      [from, to],
    );
    if (!entries.length) return;
    await client.query(
      `INSERT INTO finance_entries
         (type, category, subcategory, description, amount, date, frequency, gst_included, tax_deductible, source, source_ref, active)
       SELECT 'income', t.category, t.subcategory, t.description, t.amount, t.date, 'one-time', t.gst_included, FALSE, 'pos', t.ref, TRUE
       FROM UNNEST($1::text[], $2::text[], $3::text[], $4::numeric[], $5::date[], $6::boolean[], $7::text[])
         AS t(category, subcategory, description, amount, date, gst_included, ref)
       ON CONFLICT (source, source_ref) WHERE source_ref IS NOT NULL
       DO UPDATE SET amount = EXCLUDED.amount, description = EXCLUDED.description, active = TRUE`,
      [
        entries.map((entry) => entry.category),
        entries.map((entry) => entry.subcategory),
        entries.map((entry) => entry.description),
        entries.map((entry) => entry.amount),
        entries.map((entry) => entry.date),
        entries.map((entry) => entry.gstIncluded),
        entries.map((entry) => entry.ref),
      ],
    );
  });

  return entries.length;
}

/**
 * Post every trading day whose orders are newer than its ledger entries.
 * Cheap enough to run on a schedule as a safety net.
 * @returns {Promise<string[]>} dates that were re-posted
 */
export async function postUnpostedSales() {
  const { rows } = await query(
    `SELECT o.business_date AS date
     FROM orders o
     LEFT JOIN (
       SELECT date, MAX(updated_at) AS posted_at
       FROM finance_entries WHERE source = 'pos' AND active GROUP BY date
     ) f ON f.date = o.business_date
     WHERE o.status = 'completed'
     GROUP BY o.business_date, f.posted_at
     HAVING f.posted_at IS NULL OR MAX(GREATEST(o.created_at, COALESCE(o.refunded_at, o.created_at))) > f.posted_at
     ORDER BY 1`,
  );
  for (const row of rows) await postSalesToLedger(row.date);
  return rows.map((row) => row.date);
}

/**
 * Supplier invoices are expenses of the period they are raised in, whether or
 * not they have been paid yet (accrual accounting), so the profit for a month
 * does not depend on when its bills happen to be settled. Posting is an upsert
 * keyed on the invoice, so it can be called again whenever the invoice changes.
 *
 * @param {{ query: Function }} db a pool or a transaction client
 * @param {{ id: string, supplier: string, invoice_number: string, category: string, subcategory: string,
 *           amount: number, gst_included: boolean, issue_date: string }} invoice
 */
export async function postInvoiceExpense(db, invoice) {
  await db.query(
    `INSERT INTO finance_entries
       (type, category, subcategory, description, amount, date, frequency, gst_included, tax_deductible, source, source_ref, active)
     VALUES ('expense', $1, $2, $3, $4, $5, 'one-time', $6, TRUE, 'invoice', $7, TRUE)
     ON CONFLICT (source, source_ref) WHERE source_ref IS NOT NULL
     DO UPDATE SET category = EXCLUDED.category, subcategory = EXCLUDED.subcategory,
                   description = EXCLUDED.description, amount = EXCLUDED.amount, date = EXCLUDED.date,
                   gst_included = EXCLUDED.gst_included, active = TRUE`,
    [
      invoice.category,
      invoice.subcategory,
      `${invoice.supplier} — invoice ${invoice.invoice_number}`.slice(0, 500),
      invoice.amount,
      invoice.issue_date,
      invoice.gst_included,
      invoice.id,
    ],
  );
}

/** Take a voided invoice's expense back out of the ledger. */
export async function retireInvoiceExpense(db, invoiceId) {
  await db.query(
    "UPDATE finance_entries SET active = FALSE WHERE source = 'invoice' AND source_ref = $1 AND active",
    [invoiceId],
  );
}

export { DELIVERY_PLATFORMS };
