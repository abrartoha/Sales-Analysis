import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { closeDatabase, query, resetData, seedCatalogue, setupDatabase, signedIn } from "../helpers/app.js";

const { today } = await import("../../src/utils/dates.js");
const { DEFAULT_SETTINGS, setSetting } = await import("../../src/services/settingsService.js");

// Fixed trading days, so totals do not depend on the day the suite runs:
// an ordinary Wednesday and an ordinary Sunday, at midday in Melbourne.
const WEDNESDAY = "2026-12-02T12:00:00+11:00";
const SUNDAY = "2026-12-06T12:00:00+11:00";

before(setupDatabase);
after(closeDatabase);

let admin;
let catalogue;
beforeEach(async () => {
  await resetData();
  catalogue = await seedCatalogue();
  admin = await signedIn();
});

const sale = (overrides = {}) => ({
  branchId: catalogue.branchId,
  channel: "takeaway",
  paymentMethod: "card",
  orderedAt: WEDNESDAY,
  items: [
    { productId: catalogue.flatWhite, quantity: 2 },
    { productId: catalogue.croissant, quantity: 1 },
  ],
  ...overrides,
});

/** A sale rung up now. Surcharges are switched off first so a weekend run prices it the same. */
async function saleToday(overrides = {}) {
  await setSetting("surcharges", { ...DEFAULT_SETTINGS.surcharges, enabled: false });
  return sale({ orderedAt: undefined, ...overrides });
}

const posLedgerTotal = async () =>
  (
    await query(
      "SELECT COALESCE(SUM(amount), 0)::float8 AS total FROM finance_entries WHERE source = 'pos' AND active",
    )
  ).rows[0].total;

describe("recording a sale", () => {
  it("prices the order from the catalogue, whatever the client sends", async () => {
    const response = await admin.post("/api/orders").send({
      ...sale(),
      total: 0.01,
      items: [
        { productId: catalogue.flatWhite, quantity: 2, unitPrice: 0.01 },
        { productId: catalogue.croissant, quantity: 1, price: 0 },
      ],
    });

    assert.equal(response.status, 201);
    const order = response.body;
    assert.match(order.orderNumber, /^M-\d{6}-\d{5}$/);
    assert.equal(order.status, "completed");
    assert.equal(order.itemCount, 3);
    assert.equal(order.subtotal, 17);
    assert.equal(order.total, 17);
    assert.equal(order.gstTotal, 1.55);
    assert.deepEqual(order.items.map((item) => [item.name, item.quantity, item.lineTotal]).sort(), [
      ["Croissant", 1, 6],
      ["Flat White", 2, 11],
    ]);
  });

  it("charges GST only on the taxable items", async () => {
    const response = await admin.post("/api/orders").send(
      sale({
        items: [
          { productId: catalogue.flatWhite, quantity: 2 },
          { productId: catalogue.beans, quantity: 1 },
        ],
      }),
    );
    assert.equal(response.body.total, 29);
    assert.equal(response.body.gstTotal, 1);
  });

  it("merges repeated lines for the same product", async () => {
    const response = await admin.post("/api/orders").send(
      sale({
        items: [
          { productId: catalogue.flatWhite, quantity: 1 },
          { productId: catalogue.flatWhite, quantity: 2 },
        ],
      }),
    );
    assert.equal(response.body.items.length, 1);
    assert.equal(response.body.items[0].quantity, 3);
    assert.equal(response.body.total, 16.5);
  });

  it("files a back-dated sale under the Melbourne trading day and hour", async () => {
    // 8.30 pm UTC on the 1st is 7.30 am on the 2nd in Melbourne.
    const response = await admin.post("/api/orders").send(sale({ orderedAt: "2026-12-01T20:30:00Z" }));
    assert.equal(response.status, 201);
    assert.equal(response.body.date, "2026-12-02");
    assert.equal(response.body.hour, 7);
  });

  it("adds the weekend surcharge in store but not on delivery apps", async () => {
    const inStore = await admin.post("/api/orders").send(sale({ orderedAt: SUNDAY, channel: "in-store" }));
    assert.equal(inStore.body.surchargeTotal, 1.7);
    assert.equal(inStore.body.total, 18.7);
    assert.equal(inStore.body.gstTotal, 1.7);

    const delivery = await admin.post("/api/orders").send(sale({ orderedAt: SUNDAY, channel: "uber-eats" }));
    assert.equal(delivery.body.surchargeTotal, 0);
    assert.equal(delivery.body.total, 17);
  });

  it("charges the public holiday rate on Christmas Day, and nothing once surcharges are switched off", async () => {
    const christmas = "2025-12-25T12:00:00+11:00";
    const holiday = await admin.post("/api/orders").send(sale({ orderedAt: christmas }));
    assert.equal(holiday.body.surchargeTotal, 2.55);

    await setSetting("surcharges", { ...DEFAULT_SETTINGS.surcharges, enabled: false });
    const plain = await admin.post("/api/orders").send(sale({ orderedAt: christmas }));
    assert.equal(plain.body.surchargeTotal, 0);
  });

  it("refuses orders it cannot price or place", async () => {
    await query("UPDATE products SET active = FALSE WHERE id = $1", [catalogue.croissant]);
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const bad = [
      sale({ items: [] }),
      sale({ items: [{ productId: catalogue.flatWhite, quantity: 0 }] }),
      sale({ items: [{ productId: catalogue.flatWhite, quantity: 1.5 }] }),
      sale({ items: [{ productId: randomUUID(), quantity: 1 }] }),
      sale(), // includes the croissant, which has just been retired
      sale({ items: [{ productId: catalogue.flatWhite, quantity: 1 }], branchId: randomUUID() }),
      sale({ items: [{ productId: catalogue.flatWhite, quantity: 1 }], channel: "carrier-pigeon" }),
      sale({ items: [{ productId: catalogue.flatWhite, quantity: 1 }], discountPercent: 150 }),
      sale({ items: [{ productId: catalogue.flatWhite, quantity: 1 }], orderedAt: tomorrow }),
      sale({ items: [{ productId: catalogue.flatWhite, quantity: 1 }], orderedAt: "last Tuesday" }),
      sale({ items: [{ productId: catalogue.flatWhite, quantity: 1 }], promoCode: "NOSUCHCODE" }),
    ];
    for (const body of bad) {
      const response = await admin.post("/api/orders").send(body);
      assert.equal(response.status, 400, JSON.stringify(body));
    }
    assert.equal((await query("SELECT COUNT(*)::int AS count FROM orders")).rows[0].count, 0);
  });
});

describe("promotions", () => {
  const campaign = (overrides = {}) => ({
    name: "Summer cold brew",
    platform: "Instagram",
    status: "active",
    startDate: "2026-11-01",
    endDate: "2026-12-31",
    promoCode: "SUMMER10",
    discountPercent: 10,
    ...overrides,
  });

  it("applies the campaign's discount, not one the client asks for", async () => {
    assert.equal((await admin.post("/api/campaigns").send(campaign())).status, 201);

    const response = await admin
      .post("/api/orders")
      .send(sale({ promoCode: "summer10", discountPercent: 90 }));
    assert.equal(response.status, 201);
    assert.equal(response.body.promoCode, "SUMMER10");
    assert.equal(response.body.discountTotal, 1.7);
    assert.equal(response.body.total, 15.3);
  });

  it("counts the sale towards the campaign's results", async () => {
    await admin.post("/api/campaigns").send(campaign());
    await admin.post("/api/orders").send(sale({ promoCode: "SUMMER10" }));
    await admin.post("/api/orders").send(sale());

    const { body } = await admin.get("/api/campaigns");
    const result = body.campaigns.find((entry) => entry.promoCode === "SUMMER10");
    assert.equal(result.conversions, 1);
    assert.equal(result.revenue, 15.3);
  });

  it("rejects a code outside its campaign's dates, or while the campaign is paused", async () => {
    await admin
      .post("/api/campaigns")
      .send(campaign({ startDate: "2026-10-01", endDate: "2026-10-31", promoCode: "ENDED10" }));
    await admin.post("/api/campaigns").send(campaign({ status: "paused", promoCode: "PAUSED10" }));

    for (const promoCode of ["ENDED10", "PAUSED10"]) {
      const response = await admin.post("/api/orders").send(sale({ promoCode }));
      assert.equal(response.status, 400, promoCode);
    }
  });

  it("will not create two campaigns with the same code", async () => {
    await admin.post("/api/campaigns").send(campaign());
    const duplicate = await admin
      .post("/api/campaigns")
      .send(campaign({ name: "Copy", promoCode: "summer10" }));
    assert.equal(duplicate.status, 409);
  });
});

describe("the ledger", () => {
  it("agrees with the orders to the cent", async () => {
    await admin.post("/api/orders").send(sale());
    await admin
      .post("/api/orders")
      .send(sale({ channel: "uber-eats", items: [{ productId: catalogue.beans, quantity: 1 }] }));
    await admin
      .post("/api/orders")
      .send(sale({ discountPercent: 33, items: [{ productId: catalogue.flatWhite, quantity: 1 }] }));

    const orders = await query("SELECT SUM(total)::float8 AS total FROM orders WHERE status = 'completed'");
    assert.equal(await posLedgerTotal(), orders.rows[0].total);
  });

  it("drops a sale when it is refunded, once", async () => {
    const first = await admin.post("/api/orders").send(sale());
    const second = await admin
      .post("/api/orders")
      .send(sale({ items: [{ productId: catalogue.beans, quantity: 1 }] }));
    assert.equal(await posLedgerTotal(), 35);

    const refund = await admin.post(`/api/orders/${first.body.id}/refund`);
    assert.equal(refund.status, 200);
    assert.equal(refund.body.status, "refunded");
    assert.equal(await posLedgerTotal(), 18);

    assert.equal((await admin.post(`/api/orders/${first.body.id}/refund`)).status, 409);
    assert.equal((await admin.post(`/api/orders/${randomUUID()}/refund`)).status, 404);
    assert.equal(await posLedgerTotal(), 18);
    assert.equal((await admin.get(`/api/orders/${second.body.id}`)).body.status, "completed");
  });
});

describe("loyalty members", () => {
  it("gain a visit with a sale and lose it with the refund", async () => {
    const { rows } = await query(
      "INSERT INTO customers (name, email) VALUES ('Mia Chen', 'mia.chen@example.com') RETURNING id",
    );
    const customerId = rows[0].id;
    const member = async () =>
      (await query("SELECT visits, total_spent, last_visit FROM customers WHERE id = $1", [customerId]))
        .rows[0];

    const order = await admin.post("/api/orders").send(await saleToday({ customerId }));
    assert.equal(order.body.customerName, "Mia Chen");
    assert.deepEqual(await member(), { visits: 1, total_spent: 17, last_visit: today() });

    await admin.post(`/api/orders/${order.body.id}/refund`);
    const afterRefund = await member();
    assert.equal(afterRefund.visits, 0);
    assert.equal(afterRefund.total_spent, 0);
  });

  it("must exist", async () => {
    const response = await admin.post("/api/orders").send(sale({ customerId: randomUUID() }));
    assert.equal(response.status, 400);
  });
});

describe("listing orders", () => {
  it("pages, filters and totals", async () => {
    await admin.post("/api/orders").send(await saleToday());
    await admin.post("/api/orders").send(await saleToday({ channel: "in-store" }));
    const third = await admin.post("/api/orders").send(await saleToday({ channel: "in-store" }));
    await admin.post(`/api/orders/${third.body.id}/refund`);
    // A sale from another day stays out of today's list.
    await admin.post("/api/orders").send(sale());

    const firstPage = await admin.get("/api/orders?period=today&pageSize=2");
    assert.equal(firstPage.body.orders.length, 2);
    assert.equal(firstPage.body.total, 3);
    assert.equal(firstPage.body.totalPages, 2);
    assert.equal((await admin.get("/api/orders?period=today&pageSize=2&page=2")).body.orders.length, 1);

    const inStore = await admin.get("/api/orders?period=today&channel=in-store");
    assert.equal(inStore.body.total, 2);

    const refunded = await admin.get("/api/orders?period=today&status=refunded");
    assert.deepEqual(
      refunded.body.orders.map((order) => order.id),
      [third.body.id],
    );

    const thatWednesday = await admin.get("/api/orders?from=2026-12-02&to=2026-12-02");
    assert.equal(thatWednesday.body.total, 1);
  });
});
