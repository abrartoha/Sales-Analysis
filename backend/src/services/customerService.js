/**
 * Customer aggregates.
 *
 * `customers.visits`, `total_spent`, `last_visit` and `segment` are running
 * totals kept in step with `customer_visits`. Everything that adds or removes a
 * visit goes through this module so the totals cannot drift.
 */

export const SEGMENTS = ["VIP", "Regular", "Normal", "Low"];

/** Days without a visit after which a previously regular customer counts as lapsed. */
export const DORMANT_AFTER_DAYS = 21;

/**
 * Loyalty tier from lifetime behaviour.
 * @param {number} visits
 * @param {number} totalSpent
 * @returns {"VIP"|"Regular"|"Normal"|"Low"}
 */
export function segmentFor(visits, totalSpent) {
  if (visits >= 50 || totalSpent >= 1000) return "VIP";
  if (visits >= 20 || totalSpent >= 400) return "Regular";
  if (visits >= 5) return "Normal";
  return "Low";
}

/** The product a customer has bought most often, or null if they have no itemised orders. */
async function favouriteProduct(db, customerId) {
  const { rows } = await db.query(
    `SELECT oi.product_name
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.customer_id = $1 AND o.status = 'completed'
     GROUP BY oi.product_name
     ORDER BY SUM(oi.quantity) DESC, oi.product_name
     LIMIT 1`,
    [customerId],
  );
  return rows[0]?.product_name ?? null;
}

/**
 * Recompute a customer's totals from their visit history.
 * @param {{ query: Function }} db pool or transaction client
 * @param {string} customerId
 * @returns {Promise<object|null>} the updated customer row
 */
export async function refreshCustomerTotals(db, customerId) {
  const { rows } = await db.query(
    `SELECT COUNT(*)::int AS visits, COALESCE(SUM(amount_spent), 0)::float8 AS total_spent, MAX(visit_date) AS last_visit
     FROM customer_visits WHERE customer_id = $1`,
    [customerId],
  );
  const totals = rows[0];
  const favourite = await favouriteProduct(db, customerId);
  const updated = await db.query(
    `UPDATE customers
     SET visits = $2, total_spent = $3, last_visit = $4, segment = $5, favorite = COALESCE($6, favorite)
     WHERE id = $1 RETURNING *`,
    [
      customerId,
      totals.visits,
      totals.total_spent,
      totals.last_visit,
      segmentFor(totals.visits, totals.total_spent),
      favourite,
    ],
  );
  return updated.rows[0] ?? null;
}

/**
 * Record one visit and bring the customer's totals up to date.
 * @param {{ query: Function }} db
 * @param {{ customerId: string, date: string, amount: number, notes?: string|null, orderId?: string|null }} visit
 */
export async function recordVisit(db, { customerId, date, amount, notes = null, orderId = null }) {
  await db.query(
    "INSERT INTO customer_visits (customer_id, visit_date, amount_spent, notes, order_id) VALUES ($1, $2, $3, $4, $5)",
    [customerId, date, amount, notes, orderId],
  );
  return refreshCustomerTotals(db, customerId);
}

export function mapCustomer(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email || "",
    phone: row.phone || "",
    visits: row.visits,
    totalSpent: row.total_spent,
    lastVisit: row.last_visit ?? null,
    segment: row.segment,
    favorite: row.favorite || "",
    notes: row.notes || "",
    marketingOptIn: row.marketing_opt_in,
    joinedOn: row.joined_on,
    homeBranchId: row.home_branch_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
