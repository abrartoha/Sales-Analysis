/**
 * In-app notifications.
 *
 * `refreshAlerts()` looks at the current state of the business and raises a
 * notification for each condition that needs attention. Every condition has a
 * stable `dedupe_key`, so the scan can run as often as it likes: the same
 * low-stock item on the same day produces one notification, not one per scan.
 */
import { query } from "../db/pool.js";
import { addDays, diffDays, formatDate, today } from "../utils/dates.js";
import { logger } from "../utils/logger.js";
import { formatAud } from "../utils/money.js";

const RETENTION_DAYS = 30;

async function raise(alerts) {
  if (!alerts.length) return 0;
  const { rowCount } = await query(
    `INSERT INTO notifications (type, severity, title, message, link, dedupe_key)
     SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[])
     ON CONFLICT (dedupe_key) DO NOTHING`,
    [
      alerts.map((alert) => alert.type),
      alerts.map((alert) => alert.severity),
      alerts.map((alert) => alert.title.slice(0, 200)),
      alerts.map((alert) => alert.message.slice(0, 500)),
      alerts.map((alert) => alert.link ?? null),
      alerts.map((alert) => alert.key.slice(0, 200)),
    ],
  );
  return rowCount;
}

async function stockAlerts(reference) {
  const { rows } = await query(
    `SELECT id, name, unit, current_stock, min_stock, supplier
     FROM inventory_items WHERE active AND min_stock > 0 AND current_stock <= min_stock
     ORDER BY current_stock / NULLIF(min_stock, 0)`,
  );
  // One alert per item per ISO week keeps the list useful while stock stays low.
  const week = reference.slice(0, 8) + String(Math.ceil(Number(reference.slice(8)) / 7));
  return rows.map((item) => {
    const out = item.current_stock <= 0;
    const critical = out || item.current_stock <= item.min_stock * 0.5;
    const level = out ? "out" : critical ? "critical" : "low";
    return {
      type: "inventory",
      severity: critical ? "critical" : "warning",
      title: out ? `Out of stock: ${item.name}` : `Low stock: ${item.name}`,
      message: out
        ? `None left. Minimum is ${item.min_stock} ${item.unit}.${item.supplier ? ` Reorder from ${item.supplier}.` : ""}`
        : `${item.current_stock} ${item.unit} remaining, below the minimum of ${item.min_stock} ${item.unit}.${item.supplier ? ` Supplier: ${item.supplier}.` : ""}`,
      link: "/inventory",
      key: `stock:${item.id}:${level}:${week}`,
    };
  });
}

async function invoiceAlerts(reference) {
  const { rows } = await query(
    `SELECT id, supplier, invoice_number, amount, due_date FROM invoices
     WHERE status = 'pending' AND due_date <= $1 ORDER BY due_date`,
    [addDays(reference, 3)],
  );
  return rows.map((invoice) => {
    const overdue = invoice.due_date < reference;
    const days = Math.abs(diffDays(invoice.due_date, reference));
    return {
      type: "invoice",
      severity: overdue ? "critical" : "warning",
      title: overdue ? `Invoice overdue: ${invoice.supplier}` : `Invoice due soon: ${invoice.supplier}`,
      message: overdue
        ? `${invoice.invoice_number} for ${formatAud(invoice.amount)} was due ${formatDate(invoice.due_date)} (${days} day${days === 1 ? "" : "s"} ago).`
        : `${invoice.invoice_number} for ${formatAud(invoice.amount)} is due ${formatDate(invoice.due_date)}.`,
      link: "/invoices",
      key: `invoice:${invoice.id}:${overdue ? "overdue" : "due"}`,
    };
  });
}

async function availabilityAlerts() {
  const { rows } = await query(
    `SELECT id, staff_name, type, date_from, date_to FROM availability_submissions
     WHERE status = 'pending' ORDER BY submitted_at DESC LIMIT 20`,
  );
  return rows.map((submission) => ({
    type: "availability",
    severity: "info",
    title: `${submission.staff_name} submitted ${submission.type === "unavailable" ? "a leave request" : "availability"}`,
    message: `${formatDate(submission.date_from)} to ${formatDate(submission.date_to)} — waiting for your review.`,
    link: "/availability",
    key: `availability:${submission.id}`,
  }));
}

async function suggestionAlerts() {
  const { rows } = await query(
    `SELECT s.id, s.title, s.expected_impact, t.severity
     FROM ai_suggestions s LEFT JOIN ai_triggers t ON t.id = s.trigger_id
     WHERE s.status = 'pending' AND s.expires_at > NOW() AND t.severity IN ('high', 'critical')
     ORDER BY s.created_at DESC LIMIT 5`,
  );
  return rows.map((suggestion) => ({
    type: "insight",
    severity: "info",
    title: `New recommendation: ${suggestion.title}`,
    message: suggestion.expected_impact
      ? `Expected impact: ${suggestion.expected_impact}`
      : "Review it on the AI Insights page.",
    link: "/ai-insights",
    key: `suggestion:${suggestion.id}`,
  }));
}

/**
 * Scan for conditions worth a notification and prune old ones.
 * @returns {Promise<number>} notifications created
 */
export async function refreshAlerts() {
  const reference = today();
  const groups = await Promise.all([
    stockAlerts(reference),
    invoiceAlerts(reference),
    availabilityAlerts(),
    suggestionAlerts(),
  ]);
  const created = await raise(groups.flat());
  await query(`DELETE FROM notifications WHERE created_at < NOW() - ($1 || ' days')::interval`, [
    String(RETENTION_DAYS),
  ]);
  if (created) logger.debug({ created }, "Notifications raised");
  return created;
}

export function mapNotification(row) {
  return {
    id: row.id,
    type: row.type,
    severity: row.severity,
    title: row.title,
    message: row.message,
    link: row.link,
    read: row.read_at !== null,
    createdAt: row.created_at,
  };
}
