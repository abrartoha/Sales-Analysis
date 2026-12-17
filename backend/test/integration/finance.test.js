import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import { closeDatabase, query, resetData, seedCatalogue, setupDatabase, signedIn } from "../helpers/app.js";

before(setupDatabase);
after(closeDatabase);

let admin;
beforeEach(async () => {
  await resetData();
  admin = await signedIn();
});

const entry = (overrides = {}) => ({
  type: "expense",
  category: "rent-occupancy",
  subcategory: "rent-lease",
  amount: 7400,
  date: "2026-12-01",
  description: "December rent",
  ...overrides,
});

const add = async (overrides) => {
  const response = await admin.post("/api/finance/entries").send(entry(overrides));
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body;
};

describe("ledger entries", () => {
  it("are recorded with sensible defaults", async () => {
    const created = await add();
    assert.equal(created.amount, 7400);
    assert.equal(created.frequency, "one-time");
    assert.equal(created.gstIncluded, true);
    assert.equal(created.source, "manual");

    const fetched = await admin.get(`/api/finance/entries/${created.id}`);
    assert.deepEqual(fetched.body, created);
  });

  it("must sit in the chart of accounts, under the right heading", async () => {
    const bad = [
      entry({ category: "rent-occupancy", subcategory: "coffee-hot-drinks" }),
      entry({ type: "income" }), // rent is not an income line
      entry({ category: "made-up", subcategory: "made-up" }),
      entry({ amount: -1 }),
      entry({ amount: "7400" }),
      entry({ date: "2026-02-30" }),
      entry({ frequency: "hourly" }),
      entry({ gstIncluded: "yes" }),
      entry({ description: 42 }),
    ];
    for (const body of bad) {
      const response = await admin.post("/api/finance/entries").send(body);
      assert.equal(response.status, 400, JSON.stringify(body));
    }
    assert.equal((await query("SELECT COUNT(*)::int AS count FROM finance_entries")).rows[0].count, 0);
  });

  it("can be filtered by type, category and date", async () => {
    await add();
    await add({ category: "cogs", subcategory: "coffee-beans-tea", amount: 900, date: "2026-12-05" });
    await add({
      type: "income",
      category: "catering",
      subcategory: "corporate-catering",
      amount: 1200,
      date: "2026-11-20",
    });

    const list = async (queryString) =>
      (await admin.get(`/api/finance/entries?${queryString}`)).body.map((row) => row.amount);

    assert.deepEqual(await list(""), [900, 7400, 1200]); // newest first
    assert.deepEqual(await list("type=income"), [1200]);
    assert.deepEqual(await list("category=cogs"), [900]);
    assert.deepEqual(await list("from=2026-12-01&to=2026-12-31"), [900, 7400]);
    assert.equal((await admin.get("/api/finance/entries?from=2026-12-31&to=2026-12-01")).status, 400);
    assert.equal((await admin.get("/api/finance/entries?type=income&type=expense")).status, 400);
  });

  it("change only the fields that are sent", async () => {
    const created = await add({ notes: "Paid by direct debit" });
    const updated = await admin.put(`/api/finance/entries/${created.id}`).send({ amount: 7600 });

    assert.equal(updated.status, 200);
    assert.equal(updated.body.amount, 7600);
    assert.equal(updated.body.description, "December rent");
    assert.equal(updated.body.notes, "Paid by direct debit");

    const cleared = await admin.put(`/api/finance/entries/${created.id}`).send({ notes: "" });
    assert.equal(cleared.body.notes, "");

    // Moving a line to a subcategory from another heading is refused.
    const moved = await admin
      .put(`/api/finance/entries/${created.id}`)
      .send({ subcategory: "coffee-beans-tea" });
    assert.equal(moved.status, 400);
  });

  it("can be removed, after which they are gone from every view", async () => {
    const created = await add();
    assert.equal((await admin.del(`/api/finance/entries/${created.id}`)).status, 200);
    assert.equal((await admin.get(`/api/finance/entries/${created.id}`)).status, 404);
    assert.equal((await admin.del(`/api/finance/entries/${created.id}`)).status, 404);
    assert.equal((await admin.get("/api/finance/summary")).body.totalExpenses, 0);
    assert.equal((await admin.put(`/api/finance/entries/${randomUUID()}`).send({ amount: 1 })).status, 404);
  });
});

describe("entries posted by the system", () => {
  it("cannot be edited or deleted from the ledger", async () => {
    const catalogue = await seedCatalogue();
    await admin.post("/api/orders").send({
      branchId: catalogue.branchId,
      channel: "takeaway",
      paymentMethod: "card",
      orderedAt: "2026-12-02T12:00:00+11:00",
      items: [{ productId: catalogue.flatWhite, quantity: 2 }],
    });
    await admin.post("/api/invoices").send({ supplier: "Northside Dairy Co.", amount: 220 });

    const { body: entries } = await admin.get("/api/finance/entries");
    assert.deepEqual(entries.map((row) => row.source).sort(), ["invoice", "pos"]);

    for (const row of entries) {
      assert.equal((await admin.put(`/api/finance/entries/${row.id}`).send({ amount: 1 })).status, 409);
      assert.equal((await admin.del(`/api/finance/entries/${row.id}`)).status, 409);
    }
  });
});

describe("the profit and loss summary", () => {
  beforeEach(async () => {
    // $10,000 of sales against $3,000 of goods, $3,200 of wages and $1,500 of rent.
    await add({
      type: "income",
      category: "sales-revenue",
      subcategory: "coffee-hot-drinks",
      amount: 10_000,
      date: "2026-12-10",
    });
    await add({ category: "cogs", subcategory: "coffee-beans-tea", amount: 3000, date: "2026-12-11" });
    await add({
      category: "labour-costs",
      subcategory: "wages-ordinary",
      amount: 3200,
      date: "2026-12-12",
      gstIncluded: false,
    });
    await add({ amount: 1500, date: "2026-11-28" });
  });

  it("separates gross margin from net margin", async () => {
    const { body } = await admin.get("/api/finance/summary");

    assert.equal(body.totalIncome, 10_000);
    assert.equal(body.totalExpenses, 7700);
    assert.equal(body.netProfit, 2300);
    assert.deepEqual(body.ratios, {
      grossMargin: 70, // sales less the cost of goods
      netMargin: 23, // sales less everything
      labourPercent: 32,
      cogsPercent: 30,
      rentPercent: 15,
      primeCost: 62,
    });
  });

  it("works out the GST position from the taxable lines only", async () => {
    const { body } = await admin.get("/api/finance/summary");
    // One eleventh of $10,000 collected; one eleventh of $3,000 + $1,500 paid (wages carry no GST).
    assert.deepEqual(body.gst, { collected: 909.09, paid: 409.09, owing: 500 });
  });

  it("groups by category and by month", async () => {
    const { body } = await admin.get("/api/finance/summary");
    assert.equal(body.expenseByCategory.cogs.total, 3000);
    assert.equal(body.expenseByCategory.cogs.subcategories["coffee-beans-tea"].count, 1);
    assert.deepEqual(body.expenseMonthly, [
      { month: "2026-11", total: 1500 },
      { month: "2026-12", total: 6200 },
    ]);
    assert.deepEqual(body.entryCount, { income: 1, expenses: 3, total: 4 });
  });

  it("counts supplier invoices when they are raised, and says how much of that is still owed", async () => {
    await admin
      .post("/api/invoices")
      .send({ supplier: "Northside Dairy Co.", amount: 880, issueDate: "2026-12-14" });
    const paid = await admin
      .post("/api/invoices")
      .send({ supplier: "Market Lane Roasters", amount: 1200, issueDate: "2026-11-30" });
    await admin.post(`/api/invoices/${paid.body.id}/pay`).send({ paidOn: "2026-12-16" });

    // The unpaid December invoice is a December cost already.
    const december = await admin.get("/api/finance/summary?from=2026-12-01&to=2026-12-31");
    assert.equal(december.body.totalExpenses, 6200 + 880);
    assert.deepEqual(december.body.payables, { count: 1, amount: 880 });

    // The one raised in November stays a November cost, though it was paid in December.
    const november = await admin.get("/api/finance/summary?from=2026-11-01&to=2026-11-30");
    assert.equal(november.body.totalExpenses, 1500 + 1200);
    assert.deepEqual(november.body.payables, { count: 0, amount: 0 });
  });

  it("respects the date range, and reports no ratios without income", async () => {
    const december = await admin.get("/api/finance/summary?from=2026-12-01&to=2026-12-31");
    assert.equal(december.body.totalExpenses, 6200);

    const november = await admin.get("/api/finance/summary?from=2026-11-01&to=2026-11-30");
    assert.equal(november.body.totalIncome, 0);
    assert.deepEqual(november.body.ratios, {});
  });
});
