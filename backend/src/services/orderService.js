/**
 * Recording and reversing sales.
 *
 * Prices, costs and tax are always taken from the catalogue on the server;
 * the client says what was sold and how many, never what it cost.
 */
import { query, withTransaction } from "../db/pool.js";
import { businessParts, dayOfWeek } from "../utils/dates.js";
import { isPublicHoliday } from "../utils/holidays.js";
import { badRequest, conflict, notFound } from "../utils/httpError.js";
import { round2 } from "../utils/money.js";
import { recordVisit, refreshCustomerTotals } from "./customerService.js";
import { DELIVERY_PLATFORMS, postSalesToLedger } from "./ledgerService.js";
import { getSetting } from "./settingsService.js";

export const CHANNELS = ["in-store", "takeaway", "online", "uber-eats", "doordash", "menulog"];
export const PAYMENT_METHODS = ["card", "mobile-wallet", "cash", "gift-card"];

const MAX_FUTURE_SKEW_MS = 5 * 60_000;

/**
 * Weekend / public-holiday surcharge for a trading day, as a percentage.
 * Delivery platforms set their own prices, so no surcharge applies there.
 */
export function surchargeRateFor(date, channel, surcharges) {
  if (!surcharges?.enabled || DELIVERY_PLATFORMS.includes(channel)) return 0;
  if (isPublicHoliday(date).isHoliday) return Number(surcharges.publicHolidayRate) || 0;
  const dow = dayOfWeek(date);
  return dow === 0 || dow === 6 ? Number(surcharges.weekendRate) || 0 : 0;
}

/**
 * Money maths for one order.
 * @param {Array<{ price: number, cost: number, quantity: number, gstFree: boolean }>} lines
 * @param {{ discountPercent?: number, surchargePercent?: number }} adjustments
 */
export function calculateOrderTotals(lines, { discountPercent = 0, surchargePercent = 0 } = {}) {
  const subtotal = round2(lines.reduce((sum, line) => sum + line.price * line.quantity, 0));
  const taxableSubtotal = lines.reduce(
    (sum, line) => sum + (line.gstFree ? 0 : line.price * line.quantity),
    0,
  );
  const discountTotal = round2((subtotal * discountPercent) / 100);
  const surchargeTotal = round2(((subtotal - discountTotal) * surchargePercent) / 100);
  const total = round2(subtotal - discountTotal + surchargeTotal);
  // Shelf prices include GST, so the tax is one eleventh of the taxable share.
  const taxableShare = subtotal > 0 ? taxableSubtotal / subtotal : 0;
  return {
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    subtotal,
    discountTotal,
    surchargeTotal,
    total,
    gstTotal: round2((total * taxableShare) / 11),
    costTotal: round2(lines.reduce((sum, line) => sum + line.cost * line.quantity, 0)),
  };
}

async function resolvePromo(promoCode, businessDate) {
  if (!promoCode) return null;
  const { rows } = await query(
    `SELECT promo_code, discount_percent FROM campaigns
     WHERE upper(promo_code) = upper($1) AND status = 'active'
       AND start_date <= $2 AND (end_date IS NULL OR end_date >= $2)`,
    [promoCode, businessDate],
  );
  if (!rows.length) throw badRequest("That promo code is not valid for this date.");
  return { code: rows[0].promo_code, discountPercent: rows[0].discount_percent };
}

/**
 * Record a sale.
 * @param {{ branchId: string, customerId?: string|null, channel: string, paymentMethod: string,
 *           items: Array<{ productId: string, quantity: number }>, discountPercent?: number,
 *           promoCode?: string|null, orderedAt?: string|null, notes?: string|null,
 *           source?: "manual"|"import", createdBy?: string|null }} input
 * @returns {Promise<object>} the stored order with its line items
 */
export async function createOrder(input) {
  const orderedAt = input.orderedAt ? new Date(input.orderedAt) : new Date();
  if (Number.isNaN(orderedAt.getTime())) throw badRequest("orderedAt is not a valid date and time.");
  if (orderedAt.getTime() > Date.now() + MAX_FUTURE_SKEW_MS)
    throw badRequest("orderedAt cannot be in the future.");
  const { date: businessDate, hour: businessHour } = businessParts(orderedAt);

  // Merge duplicate lines so each product appears once.
  const quantities = new Map();
  for (const item of input.items) {
    quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
  }

  const [branch, products, surcharges, promo] = await Promise.all([
    query("SELECT id FROM branches WHERE id = $1 AND active", [input.branchId]),
    query(
      "SELECT id, name, category, price, cost, gst_free FROM products WHERE id = ANY($1::uuid[]) AND active",
      [[...quantities.keys()]],
    ),
    getSetting("surcharges"),
    resolvePromo(input.promoCode, businessDate),
  ]);
  if (!branch.rows.length) throw badRequest("Branch not found.");
  if (products.rows.length !== quantities.size) throw badRequest("One or more products are not available.");

  if (input.customerId) {
    const customer = await query("SELECT 1 FROM customers WHERE id = $1 AND active", [input.customerId]);
    if (!customer.rows.length) throw badRequest("Customer not found.");
  }

  const lines = products.rows.map((product) => ({
    productId: product.id,
    name: product.name,
    category: product.category,
    price: product.price,
    cost: product.cost,
    gstFree: product.gst_free,
    quantity: quantities.get(product.id),
  }));
  const totals = calculateOrderTotals(lines, {
    discountPercent: promo ? promo.discountPercent : (input.discountPercent ?? 0),
    surchargePercent: surchargeRateFor(businessDate, input.channel, surcharges),
  });

  const orderId = await withTransaction(async (client) => {
    const sequence = await client.query("SELECT nextval('manual_order_number_seq') AS n");
    const orderNumber = `M-${businessDate.replace(/-/g, "").slice(2)}-${String(sequence.rows[0].n).padStart(5, "0")}`;

    const { rows } = await client.query(
      `INSERT INTO orders (order_number, branch_id, customer_id, ordered_at, business_date, business_hour, channel,
                           payment_method, item_count, subtotal, discount_total, surcharge_total, total, gst_total,
                           cost_total, promo_code, source, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING id`,
      [
        orderNumber,
        input.branchId,
        input.customerId ?? null,
        orderedAt.toISOString(),
        businessDate,
        businessHour,
        input.channel,
        input.paymentMethod,
        totals.itemCount,
        totals.subtotal,
        totals.discountTotal,
        totals.surchargeTotal,
        totals.total,
        totals.gstTotal,
        totals.costTotal,
        promo?.code ?? null,
        input.source ?? "manual",
        input.notes ?? null,
        input.createdBy ?? null,
      ],
    );
    const id = rows[0].id;

    await client.query(
      `INSERT INTO order_items (order_id, product_id, product_name, category, quantity, unit_price, unit_cost, line_total, gst_free)
       SELECT $1, t.product_id, t.name, t.category, t.quantity, t.price, t.cost, t.price * t.quantity, t.gst_free
       FROM UNNEST($2::uuid[], $3::text[], $4::text[], $5::int[], $6::numeric[], $7::numeric[], $8::boolean[])
         AS t(product_id, name, category, quantity, price, cost, gst_free)`,
      [
        id,
        lines.map((line) => line.productId),
        lines.map((line) => line.name),
        lines.map((line) => line.category),
        lines.map((line) => line.quantity),
        lines.map((line) => line.price),
        lines.map((line) => line.cost),
        lines.map((line) => line.gstFree),
      ],
    );

    if (input.customerId) {
      await recordVisit(client, {
        customerId: input.customerId,
        date: businessDate,
        amount: totals.total,
        orderId: id,
      });
    }
    return id;
  });

  await postSalesToLedger(businessDate);
  return getOrder(orderId);
}

/** Refund a completed order in full. */
export async function refundOrder(orderId) {
  const order = await withTransaction(async (client) => {
    const { rows } = await client.query("SELECT * FROM orders WHERE id = $1 FOR UPDATE", [orderId]);
    if (!rows.length) throw notFound("Order not found.");
    if (rows[0].status === "refunded") throw conflict("This order has already been refunded.");

    await client.query("UPDATE orders SET status = 'refunded', refunded_at = NOW() WHERE id = $1", [orderId]);
    if (rows[0].customer_id) {
      await client.query("DELETE FROM customer_visits WHERE order_id = $1", [orderId]);
      await refreshCustomerTotals(client, rows[0].customer_id);
    }
    return rows[0];
  });

  await postSalesToLedger(order.business_date);
  return getOrder(orderId);
}

export function mapOrder(row) {
  return {
    id: row.id,
    orderNumber: row.order_number,
    branchId: row.branch_id,
    branch: row.branch_code ?? null,
    customerId: row.customer_id,
    customerName: row.customer_name ?? null,
    orderedAt: row.ordered_at,
    date: row.business_date,
    hour: row.business_hour,
    channel: row.channel,
    paymentMethod: row.payment_method,
    status: row.status,
    itemCount: row.item_count,
    subtotal: row.subtotal,
    discountTotal: row.discount_total,
    surchargeTotal: row.surcharge_total,
    total: row.total,
    gstTotal: row.gst_total,
    promoCode: row.promo_code,
    source: row.source,
    notes: row.notes,
  };
}

const ORDER_SELECT = `
  SELECT o.*, b.code AS branch_code, c.name AS customer_name
  FROM orders o
  JOIN branches b ON b.id = o.branch_id
  LEFT JOIN customers c ON c.id = o.customer_id`;

export async function getOrder(orderId) {
  const { rows } = await query(`${ORDER_SELECT} WHERE o.id = $1`, [orderId]);
  if (!rows.length) throw notFound("Order not found.");
  const items = await query(
    `SELECT product_id, product_name, category, quantity, unit_price, line_total
     FROM order_items WHERE order_id = $1 ORDER BY id`,
    [orderId],
  );
  return {
    ...mapOrder(rows[0]),
    items: items.rows.map((item) => ({
      productId: item.product_id,
      name: item.product_name,
      category: item.category,
      quantity: item.quantity,
      unitPrice: item.unit_price,
      lineTotal: item.line_total,
    })),
  };
}

/**
 * A page of orders, newest first.
 * @param {{ from: string, to: string, branchId?: string, channel?: string, status?: string,
 *           search?: string, page: number, pageSize: number }} filters
 */
export async function listOrders({ from, to, branchId, channel, status, search, page, pageSize }) {
  const conditions = ["o.business_date BETWEEN $1 AND $2"];
  const params = [from, to];
  /** Bind a value and add the condition built around its placeholder. */
  const add = (value, condition) => {
    params.push(value);
    conditions.push(condition(`$${params.length}`));
  };
  if (branchId) add(branchId, (p) => `o.branch_id = ${p}`);
  if (channel) add(channel, (p) => `o.channel = ${p}`);
  if (status) add(status, (p) => `o.status = ${p}`);
  if (search) {
    // Escape LIKE wildcards so the term is matched literally.
    const term = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    add(term, (p) => `(o.order_number ILIKE ${p} OR c.name ILIKE ${p})`);
  }
  const where = conditions.join(" AND ");

  const [count, rows] = await Promise.all([
    query(
      `SELECT COUNT(*)::int AS total, COALESCE(SUM(o.total) FILTER (WHERE o.status = 'completed'), 0)::float8 AS revenue
       FROM orders o LEFT JOIN customers c ON c.id = o.customer_id WHERE ${where}`,
      params,
    ),
    query(
      `${ORDER_SELECT} WHERE ${where} ORDER BY o.ordered_at DESC, o.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    ),
  ]);

  return {
    orders: rows.rows.map(mapOrder),
    page,
    pageSize,
    total: count.rows[0].total,
    totalPages: Math.max(1, Math.ceil(count.rows[0].total / pageSize)),
    revenue: round2(count.rows[0].revenue),
  };
}
