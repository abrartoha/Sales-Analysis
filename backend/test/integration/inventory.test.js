import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { closeDatabase, query, resetData, setupDatabase, signedIn } from "../helpers/app.js";

const { addDays, today } = await import("../../src/utils/dates.js");

before(setupDatabase);
after(closeDatabase);

let admin;
beforeEach(async () => {
  await resetData();
  admin = await signedIn();
});

const oatMilk = (overrides = {}) => ({
  name: "Oat Milk",
  unit: "L",
  category: "milk-dairy",
  currentStock: 24,
  minStock: 12,
  costPerUnit: 3.1,
  supplier: "Bonsoy Wholesale",
  ...overrides,
});

const addItem = async (overrides) => {
  const response = await admin.post("/api/inventory/items").send(oatMilk(overrides));
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body;
};

const move = (itemId, type, quantity, overrides = {}) =>
  admin.post("/api/inventory/transactions").send({ itemId, type, quantity, date: today(), ...overrides });

describe("stock items", () => {
  it("start with an opening balance in their history", async () => {
    const item = await addItem();
    assert.equal(item.currentStock, 24);
    assert.equal(item.status, "ok");

    const { body: history } = await admin.get(`/api/inventory/transactions?itemId=${item.id}`);
    assert.equal(history.length, 1);
    assert.equal(history[0].type, "stock-in");
    assert.equal(history[0].newStock, 24);
    assert.equal(history[0].totalCost, 74.4);
  });

  it("are graded against their reorder level", async () => {
    const levels = { "Full Cream Milk": 30, "Skim Milk": 12, "Soy Milk": 6, "Almond Milk": 0 };
    for (const [name, currentStock] of Object.entries(levels)) await addItem({ name, currentStock });

    const { body } = await admin.get("/api/inventory/items");
    assert.deepEqual(Object.fromEntries(body.map((item) => [item.name, item.status])), {
      "Almond Milk": "out-of-stock",
      "Full Cream Milk": "ok",
      "Skim Milk": "low",
      "Soy Milk": "critical",
    });

    const low = await admin.get("/api/inventory/items?status=low");
    assert.deepEqual(
      low.body.map((item) => item.name),
      ["Skim Milk"],
    );

    const { body: summary } = await admin.get("/api/inventory/summary");
    assert.deepEqual(summary.statusCounts, { "out-of-stock": 1, critical: 1, low: 1, ok: 1 });
    assert.equal(summary.totalValue, 148.8);
  });

  it("have unique names, whatever the case", async () => {
    const item = await addItem();
    assert.equal((await admin.post("/api/inventory/items").send(oatMilk({ name: "oat milk" }))).status, 409);

    const other = await addItem({ name: "Soy Milk" });
    assert.equal(
      (await admin.put(`/api/inventory/items/${other.id}`).send({ name: "OAT MILK" })).status,
      409,
    );
    // Saving an item under its own name is not a clash.
    assert.equal((await admin.put(`/api/inventory/items/${item.id}`).send({ name: "Oat Milk" })).status, 200);
  });

  it("refuse input that is not what it claims to be", async () => {
    const bad = [
      oatMilk({ name: "" }),
      oatMilk({ name: 42 }),
      oatMilk({ unit: "gallons" }),
      oatMilk({ category: "contraband" }),
      oatMilk({ currentStock: -1 }),
      oatMilk({ minStock: "12" }),
      oatMilk({ costPerUnit: -3 }),
      oatMilk({ supplier: ["a", "b"] }),
    ];
    for (const body of bad) {
      assert.equal((await admin.post("/api/inventory/items").send(body)).status, 400, JSON.stringify(body));
    }
    assert.equal((await admin.get("/api/inventory/items?search=a&search=b")).status, 400);
    assert.equal((await admin.get("/api/inventory/items?status=plenty")).status, 400);
  });

  it("change only the details that are sent, and never the stock level", async () => {
    const item = await addItem({ notes: "Keep refrigerated after opening" });
    const updated = await admin
      .put(`/api/inventory/items/${item.id}`)
      .send({ minStock: 18, currentStock: 9999, supplier: "" });

    assert.equal(updated.status, 200);
    assert.equal(updated.body.minStock, 18);
    assert.equal(updated.body.currentStock, 24);
    assert.equal(updated.body.supplier, "");
    assert.equal(updated.body.notes, "Keep refrigerated after opening");

    assert.equal((await admin.put(`/api/inventory/items/${item.id}`).send({ unit: "gallons" })).status, 400);
    assert.equal((await admin.put(`/api/inventory/items/${randomUUID()}`).send({ minStock: 1 })).status, 404);
  });

  it("match search text literally", async () => {
    await addItem();
    await addItem({ name: "100% Arabica Beans", unit: "kg", category: "coffee-tea" });
    const names = async (term) =>
      (await admin.get(`/api/inventory/items?search=${encodeURIComponent(term)}`)).body.map(
        (item) => item.name,
      );

    assert.deepEqual(await names("bonsoy"), ["100% Arabica Beans", "Oat Milk"]);
    assert.deepEqual(await names("100%"), ["100% Arabica Beans"]);
    assert.deepEqual(await names("%"), ["100% Arabica Beans"]);
    assert.deepEqual(await names("_"), []);
  });
});

describe("stock movements", () => {
  it("raise and lower the level, and remember what it was", async () => {
    const item = await addItem();

    const delivery = await move(item.id, "stock-in", 12, { reason: "supplier-delivery", costPerUnit: 3.3 });
    assert.equal(delivery.status, 201);
    assert.equal(delivery.body.previousStock, 24);
    assert.equal(delivery.body.newStock, 36);
    assert.equal(delivery.body.totalCost, 39.6);

    const usage = await move(item.id, "stock-out", 30.5, { reason: "daily-usage" });
    assert.equal(usage.body.newStock, 5.5);

    const { body: after } = await admin.get(`/api/inventory/items/${item.id}`);
    assert.equal(after.currentStock, 5.5);
    assert.equal(after.status, "critical");
    // A delivery at a new price becomes the item's unit cost.
    assert.equal(after.costPerUnit, 3.3);
    assert.equal(after.lastStockIn, today());
    assert.equal(after.lastStockOut, today());
  });

  it("cannot take out more than is on the shelf", async () => {
    const item = await addItem({ currentStock: 5 });
    const response = await move(item.id, "stock-out", 5.001);
    assert.equal(response.status, 400);
    assert.match(response.body.error, /Only 5 L available/);
    assert.equal((await move(item.id, "stock-out", 5)).status, 201);
  });

  it("never lose an update when two arrive together", async () => {
    const item = await addItem({ currentStock: 10 });
    const results = await Promise.all(Array.from({ length: 8 }, () => move(item.id, "stock-out", 2)));

    // Ten litres cover five withdrawals of two; the other three must be refused.
    assert.equal(results.filter((response) => response.status === 201).length, 5);
    assert.equal(results.filter((response) => response.status === 400).length, 3);
    assert.equal((await admin.get(`/api/inventory/items/${item.id}`)).body.currentStock, 0);
  });

  it("are validated before anything is written", async () => {
    const item = await addItem();
    const bad = [
      { quantity: 0 },
      { quantity: -4 },
      { quantity: "4" },
      { type: "stock-sideways" },
      { date: addDays(today(), 1) },
      { date: "yesterday" },
      { reason: "daily-usage" }, // a usage reason on a delivery
      { costPerUnit: -1 },
    ];
    for (const overrides of bad) {
      const response = await move(item.id, "stock-in", 5, overrides);
      assert.equal(response.status, 400, JSON.stringify(overrides));
    }
    assert.equal((await move(randomUUID(), "stock-in", 5)).status, 404);
    assert.equal((await move("not-an-id", "stock-in", 5)).status, 400);
    assert.equal((await admin.get(`/api/inventory/items/${item.id}`)).body.currentStock, 24);
  });

  it("can be reversed, unless the stock has since been used", async () => {
    const item = await addItem({ currentStock: 0 });
    const delivery = await move(item.id, "stock-in", 10);
    const usage = await move(item.id, "stock-out", 8);

    const blocked = await admin.del(`/api/inventory/transactions/${delivery.body.id}`);
    assert.equal(blocked.status, 409);

    const undone = await admin.del(`/api/inventory/transactions/${usage.body.id}`);
    assert.deepEqual(undone.body, { success: true, newStock: 10 });
    assert.equal((await admin.del(`/api/inventory/transactions/${usage.body.id}`)).status, 404);

    assert.equal((await admin.del(`/api/inventory/transactions/${delivery.body.id}`)).status, 200);
    assert.equal((await admin.get(`/api/inventory/items/${item.id}`)).body.currentStock, 0);
    assert.deepEqual((await admin.get(`/api/inventory/transactions?itemId=${item.id}`)).body, []);
  });

  it("are listed newest first, filtered and capped", async () => {
    const item = await addItem({ currentStock: 0 });
    await move(item.id, "stock-in", 20, { date: addDays(today(), -3) });
    await move(item.id, "stock-out", 4, { date: addDays(today(), -2), reason: "waste-spoilage" });
    await move(item.id, "stock-out", 6, { date: addDays(today(), -1) });

    const list = async (queryString = "") =>
      (await admin.get(`/api/inventory/transactions?${queryString}`)).body.map(
        (movement) => movement.quantity,
      );

    assert.deepEqual(await list(), [6, 4, 20]);
    assert.deepEqual(await list("type=stock-out"), [6, 4]);
    assert.deepEqual(await list("reason=waste-spoilage"), [4]);
    assert.deepEqual(await list(`from=${addDays(today(), -2)}`), [6, 4]);
    assert.deepEqual(await list("limit=1"), [6]);
    assert.equal((await admin.get("/api/inventory/transactions?limit=0")).status, 400);
    assert.equal((await admin.get("/api/inventory/transactions?itemId=abc")).status, 400);
  });
});

describe("the database", () => {
  it("refuses a negative stock level even when the API is bypassed", async () => {
    const item = await addItem();
    await assert.rejects(
      query("UPDATE inventory_items SET current_stock = -1 WHERE id = $1", [item.id]),
      /inventory_items_current_stock_check/,
    );
  });
});
