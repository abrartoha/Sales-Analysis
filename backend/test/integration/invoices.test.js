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

const bill = (overrides = {}) => ({
  supplier: "Northside Dairy Co.",
  invoiceNumber: "ND-1001",
  description: "Milk, week 49",
  category: "cogs",
  subcategory: "food-ingredients",
  amount: 440,
  ...overrides,
});

const expenses = async () =>
  (
    await query(
      "SELECT amount, date, category, source_ref FROM finance_entries WHERE source = 'invoice' AND active",
    )
  ).rows;

describe("supplier invoices", () => {
  it("default to fourteen-day terms and show the GST inside the amount", async () => {
    const response = await admin.post("/api/invoices").send(bill({ issueDate: "2026-12-01" }));
    assert.equal(response.status, 201);
    assert.equal(response.body.dueDate, "2026-12-15");
    assert.equal(response.body.gstAmount, 40);
    assert.equal(response.body.categoryLabel.length > 0, true);
  });

  it("get a reference number when the supplier's is not given", async () => {
    const first = await admin.post("/api/invoices").send(bill({ invoiceNumber: undefined }));
    const second = await admin.post("/api/invoices").send(bill({ invoiceNumber: "" }));
    assert.equal(first.body.invoiceNumber, "BILL-00001");
    assert.equal(second.body.invoiceNumber, "BILL-00002");
  });

  it("cannot be entered twice for the same supplier", async () => {
    await admin.post("/api/invoices").send(bill());
    const again = await admin
      .post("/api/invoices")
      .send(bill({ supplier: "NORTHSIDE DAIRY CO.", invoiceNumber: "nd-1001" }));
    assert.equal(again.status, 409);

    const otherSupplier = await admin.post("/api/invoices").send(bill({ supplier: "Market Lane Roasters" }));
    assert.equal(otherSupplier.status, 201);
  });

  it("become overdue the day after they fall due", async () => {
    await admin
      .post("/api/invoices")
      .send(bill({ invoiceNumber: "LATE", issueDate: addDays(today(), -30), dueDate: addDays(today(), -1) }));
    await admin
      .post("/api/invoices")
      .send(bill({ invoiceNumber: "TODAY", issueDate: addDays(today(), -14), dueDate: today() }));

    const { body } = await admin.get("/api/invoices");
    const status = Object.fromEntries(
      body.invoices.map((invoice) => [invoice.invoiceNumber, invoice.status]),
    );
    assert.deepEqual(status, { LATE: "overdue", TODAY: "pending" });
    assert.equal(body.summary.overdueCount, 1);
    assert.equal(body.summary.overdueAmount, 440);
    assert.equal((await admin.get("/api/invoices?status=overdue")).body.invoices.length, 1);
  });

  it("refuse impossible input", async () => {
    const bad = [
      bill({ supplier: "" }),
      bill({ amount: 0 }),
      bill({ amount: -50 }),
      bill({ amount: "440" }),
      bill({ category: "cogs", subcategory: "rocket-fuel" }),
      bill({ issueDate: "2026-12-10", dueDate: "2026-12-01" }),
      bill({ issueDate: "10/12/2026" }),
    ];
    for (const body of bad) {
      assert.equal((await admin.post("/api/invoices").send(body)).status, 400, JSON.stringify(body));
    }
  });
});

describe("paying an invoice", () => {
  it("puts the expense in the ledger on the day it was paid", async () => {
    const created = await admin.post("/api/invoices").send(bill());
    assert.deepEqual(await expenses(), []);

    const paidOn = addDays(today(), -2);
    const paid = await admin.post(`/api/invoices/${created.body.id}/pay`).send({ paidOn });
    assert.equal(paid.status, 200);
    assert.equal(paid.body.status, "paid");
    assert.deepEqual(await expenses(), [
      { amount: 440, date: paidOn, category: "cogs", source_ref: created.body.id },
    ]);
  });

  it("happens once, and not in the future", async () => {
    const created = await admin.post("/api/invoices").send(bill());
    const pay = (body = {}) => admin.post(`/api/invoices/${created.body.id}/pay`).send(body);

    assert.equal((await pay({ paidOn: addDays(today(), 1) })).status, 400);
    assert.equal((await pay()).status, 200);
    assert.equal((await pay()).status, 409);
    assert.equal((await expenses()).length, 1);
    assert.equal((await admin.post(`/api/invoices/${randomUUID()}/pay`).send({})).status, 404);
  });

  it("locks the invoice until it is reopened, which takes the expense back out", async () => {
    const created = await admin.post("/api/invoices").send(bill());
    const url = `/api/invoices/${created.body.id}`;
    await admin.post(`${url}/pay`).send({});

    assert.equal((await admin.put(url).send(bill({ amount: 1 }))).status, 409);

    const reopened = await admin.post(`${url}/reopen`);
    assert.equal(reopened.body.status, "pending");
    assert.deepEqual(await expenses(), []);

    assert.equal((await admin.put(url).send(bill({ amount: 462 }))).body.amount, 462);
    await admin.post(`${url}/pay`).send({});
    assert.equal((await expenses())[0].amount, 462);
  });
});

describe("voiding an invoice", () => {
  it("removes it and its expense, and frees its number for a corrected entry", async () => {
    const created = await admin.post("/api/invoices").send(bill());
    await admin.post(`/api/invoices/${created.body.id}/pay`).send({});

    assert.equal((await admin.del(`/api/invoices/${created.body.id}`)).status, 200);
    assert.deepEqual(await expenses(), []);
    assert.equal((await admin.get("/api/invoices")).body.invoices.length, 0);
    assert.equal((await admin.del(`/api/invoices/${created.body.id}`)).status, 404);

    const corrected = await admin.post("/api/invoices").send(bill({ amount: 404 }));
    assert.equal(corrected.status, 201);
  });
});
