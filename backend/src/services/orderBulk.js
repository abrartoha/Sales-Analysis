/**
 * Set-based order loading, shared by the CSV import, the demo data seed and
 * the live sales simulator. Thousands of orders go in with a handful of
 * statements instead of one round trip per row.
 */
import { calculateOrderTotals } from "./orderService.js";

const CHUNK_SIZE = 4000;

function chunks(list, size) {
  const result = [];
  for (let index = 0; index < list.length; index += size) result.push(list.slice(index, index + size));
  return result;
}

/**
 * @typedef {object} BulkOrder
 * @property {string} id pre-generated UUID
 * @property {string} orderNumber
 * @property {string} branchId
 * @property {string|null} customerId
 * @property {Date} orderedAt
 * @property {string} businessDate
 * @property {number} businessHour
 * @property {string} channel
 * @property {string} paymentMethod
 * @property {number} [discountPercent]
 * @property {number} [surchargePercent]
 * @property {string|null} [promoCode]
 * @property {"pos"|"manual"|"import"} [source]
 * @property {Array<{ productId: string|null, name: string, category: string, quantity: number,
 *                    price: number, cost: number, gstFree: boolean }>} items
 */

/**
 * Insert orders and their line items.
 * @param {{ query: Function }} db pool or transaction client
 * @param {BulkOrder[]} orders
 * @returns {Promise<{ orders: number, items: number, revenue: number }>}
 */
export async function insertOrders(db, orders) {
  let itemCount = 0;
  let revenue = 0;

  for (const batch of chunks(orders, CHUNK_SIZE)) {
    const header = {
      id: [],
      number: [],
      branch: [],
      customer: [],
      orderedAt: [],
      date: [],
      hour: [],
      channel: [],
      payment: [],
      items: [],
      subtotal: [],
      discount: [],
      surcharge: [],
      total: [],
      gst: [],
      cost: [],
      promo: [],
      source: [],
    };
    const line = {
      order: [],
      product: [],
      name: [],
      category: [],
      quantity: [],
      price: [],
      cost: [],
      total: [],
      gstFree: [],
    };

    for (const order of batch) {
      const totals = calculateOrderTotals(order.items, {
        discountPercent: order.discountPercent ?? 0,
        surchargePercent: order.surchargePercent ?? 0,
      });
      header.id.push(order.id);
      header.number.push(order.orderNumber);
      header.branch.push(order.branchId);
      header.customer.push(order.customerId ?? null);
      header.orderedAt.push(order.orderedAt.toISOString());
      header.date.push(order.businessDate);
      header.hour.push(order.businessHour);
      header.channel.push(order.channel);
      header.payment.push(order.paymentMethod);
      header.items.push(totals.itemCount);
      header.subtotal.push(totals.subtotal);
      header.discount.push(totals.discountTotal);
      header.surcharge.push(totals.surchargeTotal);
      header.total.push(totals.total);
      header.gst.push(totals.gstTotal);
      header.cost.push(totals.costTotal);
      header.promo.push(order.promoCode ?? null);
      header.source.push(order.source ?? "pos");
      revenue += totals.total;

      for (const item of order.items) {
        line.order.push(order.id);
        line.product.push(item.productId ?? null);
        line.name.push(item.name);
        line.category.push(item.category);
        line.quantity.push(item.quantity);
        line.price.push(item.price);
        line.cost.push(item.cost);
        line.total.push(Math.round(item.price * item.quantity * 100) / 100);
        line.gstFree.push(Boolean(item.gstFree));
        itemCount += 1;
      }
    }

    await db.query(
      `INSERT INTO orders (id, order_number, branch_id, customer_id, ordered_at, business_date, business_hour, channel,
                           payment_method, item_count, subtotal, discount_total, surcharge_total, total, gst_total,
                           cost_total, promo_code, source)
       SELECT * FROM UNNEST($1::uuid[], $2::text[], $3::uuid[], $4::uuid[], $5::timestamptz[], $6::date[], $7::smallint[],
                            $8::text[], $9::text[], $10::int[], $11::numeric[], $12::numeric[], $13::numeric[],
                            $14::numeric[], $15::numeric[], $16::numeric[], $17::text[], $18::text[])`,
      [
        header.id,
        header.number,
        header.branch,
        header.customer,
        header.orderedAt,
        header.date,
        header.hour,
        header.channel,
        header.payment,
        header.items,
        header.subtotal,
        header.discount,
        header.surcharge,
        header.total,
        header.gst,
        header.cost,
        header.promo,
        header.source,
      ],
    );

    await db.query(
      `INSERT INTO order_items (order_id, product_id, product_name, category, quantity, unit_price, unit_cost, line_total, gst_free)
       SELECT * FROM UNNEST($1::uuid[], $2::uuid[], $3::text[], $4::text[], $5::int[], $6::numeric[], $7::numeric[],
                            $8::numeric[], $9::boolean[])`,
      [
        line.order,
        line.product,
        line.name,
        line.category,
        line.quantity,
        line.price,
        line.cost,
        line.total,
        line.gstFree,
      ],
    );
  }

  return { orders: orders.length, items: itemCount, revenue: Math.round(revenue * 100) / 100 };
}

/**
 * After a bulk load, create the visit records for member orders in a date
 * range and bring every affected customer's totals and tier up to date.
 * @param {{ query: Function }} db
 * @param {string} from
 * @param {string} to
 */
export async function syncCustomerVisits(db, from, to) {
  await db.query(
    `INSERT INTO customer_visits (customer_id, visit_date, amount_spent, order_id)
     SELECT o.customer_id, o.business_date, o.total, o.id
     FROM orders o
     WHERE o.customer_id IS NOT NULL AND o.status = 'completed' AND o.business_date BETWEEN $1 AND $2
     ON CONFLICT (order_id) WHERE order_id IS NOT NULL DO NOTHING`,
    [from, to],
  );

  // Same thresholds as segmentFor() in customerService.js.
  await db.query(
    `UPDATE customers c
     SET visits = v.visits,
         total_spent = v.total_spent,
         last_visit = v.last_visit,
         segment = CASE
           WHEN v.visits >= 50 OR v.total_spent >= 1000 THEN 'VIP'
           WHEN v.visits >= 20 OR v.total_spent >= 400 THEN 'Regular'
           WHEN v.visits >= 5 THEN 'Normal'
           ELSE 'Low'
         END
     FROM (
       SELECT customer_id, COUNT(*)::int AS visits, SUM(amount_spent) AS total_spent, MAX(visit_date) AS last_visit
       FROM customer_visits
       WHERE customer_id IN (
         SELECT DISTINCT customer_id FROM orders WHERE customer_id IS NOT NULL AND business_date BETWEEN $1 AND $2
       )
       GROUP BY customer_id
     ) v
     WHERE c.id = v.customer_id`,
    [from, to],
  );

  await db.query(
    `UPDATE customers c SET favorite = f.product_name
     FROM (
       SELECT DISTINCT ON (o.customer_id) o.customer_id, oi.product_name
       FROM orders o JOIN order_items oi ON oi.order_id = o.id
       WHERE o.status = 'completed' AND o.customer_id IN (
         SELECT DISTINCT customer_id FROM orders WHERE customer_id IS NOT NULL AND business_date BETWEEN $1 AND $2
       )
       GROUP BY o.customer_id, oi.product_name
       ORDER BY o.customer_id, SUM(oi.quantity) DESC, oi.product_name
     ) f
     WHERE c.id = f.customer_id AND c.favorite IS DISTINCT FROM f.product_name`,
    [from, to],
  );
}
