/**
 * Sales analytics and bulk import.
 *
 *   GET  /api/sales/summary       headline numbers vs the previous period
 *   GET  /api/sales/timeseries    revenue by day, week or month
 *   GET  /api/sales/hourly        average trading profile by hour
 *   GET  /api/sales/heatmap       weekday × hour
 *   GET  /api/sales/categories    revenue by product category
 *   GET  /api/sales/channels      dine in / takeaway / delivery platforms
 *   GET  /api/sales/payments      payment method mix
 *   GET  /api/sales/top-products  product league table
 *   GET  /api/sales/forecast      next days' revenue projection
 *   POST /api/sales/import        load orders from parsed CSV rows
 *
 * Every read endpoint accepts `from`, `to` (default: last 30 days) and `branchId`.
 */
import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { importLimiter } from "../middleware/rateLimiters.js";
import { dateRangeQuery, resolveRange, uuid, validate } from "../middleware/validate.js";
import { postSalesToLedger } from "../services/ledgerService.js";
import { insertOrders, syncCustomerVisits } from "../services/orderBulk.js";
import { CHANNELS, PAYMENT_METHODS, surchargeRateFor } from "../services/orderService.js";
import {
  getCategoryMix,
  getChannelMix,
  getForecast,
  getHeatmap,
  getHourlyProfile,
  getPaymentMix,
  getSummary,
  getTimeseries,
  getTopProducts,
} from "../services/salesAnalytics.js";
import { getSetting } from "../services/settingsService.js";
import { businessDateTimeToInstant, isDateString, today } from "../utils/dates.js";
import { badRequest } from "../utils/httpError.js";

const router = Router();
router.use(requireAuth);

const MAX_IMPORT_ROWS = 5000;
const MAX_REPORTED_ERRORS = 50;

const rangeQuery = dateRangeQuery.safeExtend({ branchId: uuid.optional() });

/** Register a read endpoint that only needs a range and an optional branch. */
function rangeEndpoint(path, handler, fallback) {
  router.get(path, validate({ query: rangeQuery }), async (req, res) => {
    res.json(await handler(resolveRange(req.valid.query, fallback), req.valid.query.branchId));
  });
}

rangeEndpoint("/summary", getSummary);
rangeEndpoint("/hourly", getHourlyProfile);
rangeEndpoint("/heatmap", getHeatmap, "last_90_days");
rangeEndpoint("/categories", getCategoryMix);
rangeEndpoint("/channels", getChannelMix);
rangeEndpoint("/payments", getPaymentMix);

router.get(
  "/timeseries",
  validate({ query: rangeQuery.safeExtend({ interval: z.enum(["day", "week", "month"]).default("day") }) }),
  async (req, res) => {
    const { interval, branchId } = req.valid.query;
    res.json(await getTimeseries(resolveRange(req.valid.query), interval, branchId));
  },
);

router.get(
  "/top-products",
  validate({
    query: rangeQuery.safeExtend({
      limit: z.coerce.number().int().min(1).max(50).default(10),
      sort: z.enum(["revenue", "units", "profit"]).default("revenue"),
      category: z.string().trim().max(40).optional(),
    }),
  }),
  async (req, res) => {
    const { limit, sort, branchId, category } = req.valid.query;
    res.json(await getTopProducts(resolveRange(req.valid.query), { limit, sort, branchId, category }));
  },
);

router.get(
  "/forecast",
  validate({
    query: z.object({ days: z.coerce.number().int().min(1).max(14).default(7), branchId: uuid.optional() }),
  }),
  async (req, res) => {
    res.json(await getForecast(req.valid.query));
  },
);

/* ───────────────────────────── CSV IMPORT ───────────────────────────── */

const importBody = z.object({
  rows: z.array(z.record(z.string(), z.unknown())).min(1, "The file has no rows.").max(MAX_IMPORT_ROWS),
  defaultBranchId: uuid.optional(),
  dryRun: z.boolean().default(false),
});

/** The columns the importer understands. `order_ref` groups lines into one order. */
export const IMPORT_COLUMNS = [
  { key: "order_ref", required: true, example: "POS-1001" },
  { key: "date", required: true, example: "2026-12-01" },
  { key: "time", required: true, example: "08:15" },
  { key: "product", required: true, example: "Flat White" },
  { key: "quantity", required: true, example: "2" },
  { key: "channel", required: false, example: "takeaway" },
  { key: "payment_method", required: false, example: "card" },
  { key: "branch", required: false, example: "CBD" },
  { key: "customer_email", required: false, example: "sam@example.com" },
];

const text = (value) => (value === null || value === undefined ? "" : String(value).trim());

router.get("/import/template", (_req, res) => {
  res.json({
    columns: IMPORT_COLUMNS,
    channels: CHANNELS,
    paymentMethods: PAYMENT_METHODS,
    maxRows: MAX_IMPORT_ROWS,
  });
});

router.post("/import", importLimiter, validate({ body: importBody }), async (req, res) => {
  const { rows, defaultBranchId, dryRun } = req.valid.body;

  const [products, branches, customers, surcharges] = await Promise.all([
    query("SELECT id, sku, name, category, price, cost, gst_free FROM products WHERE active"),
    query("SELECT id, code, name FROM branches WHERE active"),
    query("SELECT id, lower(email) AS email FROM customers WHERE active AND email IS NOT NULL"),
    getSetting("surcharges"),
  ]);
  const productByKey = new Map();
  for (const product of products.rows) {
    productByKey.set(product.name.toLowerCase(), product);
    productByKey.set(product.sku.toLowerCase(), product);
  }
  const branchByKey = new Map();
  for (const branch of branches.rows) {
    branchByKey.set(branch.code.toLowerCase(), branch.id);
    branchByKey.set(branch.name.toLowerCase(), branch.id);
  }
  const customerByEmail = new Map(customers.rows.map((customer) => [customer.email, customer.id]));
  const fallbackBranch = defaultBranchId ?? (branches.rows.length === 1 ? branches.rows[0].id : null);
  const latestDate = today();

  const errors = [];
  const orders = new Map();

  rows.forEach((raw, index) => {
    const rowNumber = index + 2; // header is row 1 in the file
    const fail = (message) => errors.push({ row: rowNumber, message });

    const ref = text(raw.order_ref);
    const date = text(raw.date);
    const time = text(raw.time);
    const productKey = text(raw.product).toLowerCase();
    const quantity = Number(text(raw.quantity));
    const channel = text(raw.channel).toLowerCase() || "in-store";
    const payment = text(raw.payment_method).toLowerCase() || "card";
    const branchKey = text(raw.branch).toLowerCase();
    const customerEmail = text(raw.customer_email).toLowerCase();

    if (!ref) return fail("order_ref is required.");
    if (!isDateString(date)) return fail("date must be YYYY-MM-DD.");
    if (date > latestDate) return fail("date cannot be in the future.");
    if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(time)) return fail("time must be HH:MM (24-hour).");
    const product = productByKey.get(productKey);
    if (!product) return fail(`Unknown product "${text(raw.product)}". Use the product name or SKU.`);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 500)
      return fail("quantity must be a whole number from 1 to 500.");
    if (!CHANNELS.includes(channel)) return fail(`channel must be one of: ${CHANNELS.join(", ")}.`);
    if (!PAYMENT_METHODS.includes(payment))
      return fail(`payment_method must be one of: ${PAYMENT_METHODS.join(", ")}.`);
    const branchId = branchKey ? branchByKey.get(branchKey) : fallbackBranch;
    if (!branchId) return fail(branchKey ? `Unknown branch "${text(raw.branch)}".` : "branch is required.");
    if (customerEmail && !customerByEmail.has(customerEmail))
      return fail(`No customer with email ${customerEmail}.`);

    const [hour, minute] = time.split(":").map(Number);
    if (!orders.has(ref)) {
      orders.set(ref, {
        id: randomUUID(),
        orderNumber: `IMP-${ref}`.slice(0, 30),
        branchId,
        customerId: customerEmail ? customerByEmail.get(customerEmail) : null,
        orderedAt: businessDateTimeToInstant(date, hour, minute),
        businessDate: date,
        businessHour: hour,
        channel,
        paymentMethod: payment,
        surchargePercent: surchargeRateFor(date, channel, surcharges),
        source: "import",
        items: [],
      });
    }
    orders.get(ref).items.push({
      productId: product.id,
      name: product.name,
      category: product.category,
      quantity,
      price: product.price,
      cost: product.cost,
      gstFree: product.gst_free,
    });
    return undefined;
  });

  // Refuse anything already loaded, so re-uploading a file cannot double-count sales.
  const numbers = [...orders.values()].map((order) => order.orderNumber);
  if (numbers.length) {
    const existing = await query("SELECT order_number FROM orders WHERE order_number = ANY($1::text[])", [
      numbers,
    ]);
    for (const row of existing.rows) {
      errors.push({
        row: null,
        message: `Order ${row.order_number.replace(/^IMP-/, "")} has already been imported.`,
      });
    }
  }

  if (errors.length) {
    throw badRequest(
      `${errors.length} problem${errors.length === 1 ? "" : "s"} found. Nothing was imported.`,
      {
        errors: errors.slice(0, MAX_REPORTED_ERRORS),
        totalErrors: errors.length,
      },
    );
  }

  const batch = [...orders.values()];
  const dates = batch.map((order) => order.businessDate).sort();
  const preview = {
    orders: batch.length,
    lineItems: rows.length,
    from: dates[0],
    to: dates[dates.length - 1],
  };
  if (dryRun) return res.json({ dryRun: true, ...preview });

  const result = await withTransaction(async (client) => {
    const inserted = await insertOrders(client, batch);
    await syncCustomerVisits(client, preview.from, preview.to);
    return inserted;
  });
  await postSalesToLedger(preview.from, preview.to);

  return res.status(201).json({ dryRun: false, ...preview, revenue: result.revenue });
});

export default router;
