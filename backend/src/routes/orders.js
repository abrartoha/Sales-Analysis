/**
 * Orders (individual sales).
 *
 *   GET  /api/orders?from=&to=&branchId=&channel=&status=&search=&page=&pageSize=
 *   GET  /api/orders/meta           channels and payment methods
 *   GET  /api/orders/:id            order with line items
 *   POST /api/orders                record a sale
 *   POST /api/orders/:id/refund     refund in full
 */
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import {
  dateString,
  idParams,
  optionalText,
  paginationQuery,
  resolveRange,
  uuid,
  validate,
} from "../middleware/validate.js";
import {
  CHANNELS,
  PAYMENT_METHODS,
  createOrder,
  getOrder,
  listOrders,
  refundOrder,
} from "../services/orderService.js";
import { CHANNEL_LABELS, PAYMENT_LABELS } from "../services/salesAnalytics.js";
import { PERIODS } from "../utils/dates.js";

const router = Router();
router.use(requireAuth);

const listQuery = paginationQuery.extend({
  from: dateString.optional(),
  to: dateString.optional(),
  period: z.enum(PERIODS).optional(),
  branchId: uuid.optional(),
  channel: z.enum(CHANNELS).optional(),
  status: z.enum(["completed", "refunded"]).optional(),
  search: z.string().trim().max(100).optional(),
});

export const orderBody = z.object({
  branchId: uuid,
  customerId: uuid.nullish(),
  channel: z.enum(CHANNELS),
  paymentMethod: z.enum(PAYMENT_METHODS),
  items: z
    .array(z.object({ productId: uuid, quantity: z.number().int().min(1).max(500) }))
    .min(1, "An order needs at least one item.")
    .max(100),
  discountPercent: z.number().min(0).max(100).default(0),
  promoCode: optionalText(40),
  orderedAt: z.iso
    .datetime({ offset: true, message: "orderedAt must be an ISO 8601 date and time" })
    .nullish(),
  notes: optionalText(300),
});

router.get("/meta", (_req, res) => {
  res.json({
    channels: CHANNELS.map((key) => ({ key, label: CHANNEL_LABELS[key] })),
    paymentMethods: PAYMENT_METHODS.map((key) => ({ key, label: PAYMENT_LABELS[key] })),
  });
});

router.get("/", validate({ query: listQuery }), async (req, res) => {
  const { from, to, period, ...filters } = req.valid.query;
  res.json(await listOrders({ ...resolveRange({ from, to, period }, "last_7_days"), ...filters }));
});

router.get("/:id", validate({ params: idParams }), async (req, res) => {
  res.json(await getOrder(req.valid.params.id));
});

router.post("/", validate({ body: orderBody }), async (req, res) => {
  const order = await createOrder({ ...req.valid.body, source: "manual", createdBy: req.user.id });
  res.status(201).json(order);
});

router.post("/:id/refund", validate({ params: idParams }), async (req, res) => {
  res.json(await refundOrder(req.valid.params.id));
});

export default router;
