import "../helpers/env.js";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const money = await import("../../src/utils/money.js");
const gst = await import("../../src/utils/gst.js");
const csv = await import("../../src/utils/csv.js");
const { calculateOrderTotals } = await import("../../src/services/orderService.js");

describe("money helpers", () => {
  it("rounds a split so the parts still add up to the total", () => {
    const parts = money.roundPreservingTotal([33.333, 33.333, 33.334]);
    assert.equal(
      parts.reduce((sum, value) => sum + Math.round(value * 100), 0),
      10000,
    );
    for (const value of parts) assert.equal(Math.round(value * 100) / 100, value);
  });

  it("gives no percentage change when there is nothing to compare with", () => {
    assert.equal(money.percentChange(100, 0), null);
    assert.equal(money.percentChange(110, 100), 10);
    assert.equal(money.percentChange(90, 100), -10);
  });
});

describe("GST", () => {
  it("is one eleventh of a GST-inclusive amount", () => {
    assert.equal(gst.extractGST(110), 10);
    assert.equal(gst.removeGST(110), 100);
    assert.equal(gst.addGST(100), 110);
  });

  it("places a date in the right BAS quarter with the ATO due date", () => {
    const december = gst.getBASQuarter("2026-12-17");
    assert.equal(december.start, "2026-10-01");
    assert.equal(december.end, "2026-12-31");
    assert.equal(december.dueDate, "2027-02-28");

    const august = gst.getBASQuarter("2026-08-01");
    assert.equal(august.start, "2026-07-01");
    assert.equal(august.dueDate, "2026-10-28");
  });

  it("starts the financial year on 1 July", () => {
    assert.equal(gst.fiscalYearOf("2026-06-30"), gst.fiscalYearOf("2025-07-01"));
    assert.notEqual(gst.fiscalYearOf("2026-06-30"), gst.fiscalYearOf("2026-07-01"));
  });
});

describe("order totals", () => {
  const flatWhite = { price: 5.5, cost: 1.35, quantity: 2, gstFree: false };
  const beans = { price: 18, cost: 9.5, quantity: 1, gstFree: true };

  it("charges GST only on the taxable share of a mixed order", () => {
    const totals = calculateOrderTotals([flatWhite, beans]);
    assert.equal(totals.subtotal, 29);
    assert.equal(totals.total, 29);
    assert.equal(totals.gstTotal, 1); // one eleventh of the $11 of coffee
    assert.equal(totals.costTotal, 12.2);
    assert.equal(totals.itemCount, 3);
  });

  it("applies a discount before a surcharge", () => {
    const totals = calculateOrderTotals([flatWhite], { discountPercent: 10, surchargePercent: 10 });
    assert.equal(totals.discountTotal, 1.1);
    assert.equal(totals.surchargeTotal, 0.99);
    assert.equal(totals.total, 10.89);
    assert.equal(totals.gstTotal, 0.99);
  });
});

describe("CSV output", () => {
  it("quotes cells that contain separators or quotes", () => {
    assert.equal(csv.csvCell('He said "hi"'), '"He said ""hi"""');
    assert.equal(csv.csvCell("a,b"), '"a,b"');
  });

  it("neutralises cells a spreadsheet would run as a formula", () => {
    assert.ok(csv.csvCell('=HYPERLINK("http://evil.example")').startsWith("\"'="));
    assert.ok(csv.csvCell("@SUM(A1)").startsWith("'@"));
    // A negative number is data, not a formula.
    assert.equal(csv.csvCell(-12.5), "-12.5");
  });
});
