import "../helpers/env.js";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const { createRng, hashString, stableUuid } = await import("../../src/demo/random.js");
const { BRANCHES, FICTIONAL_MOBILES, MENU, STAFF } = await import("../../src/demo/catalog.js");
const { memberCountOn, memberProfile } = await import("../../src/demo/members.js");
const { expectedOrders, generateDay } = await import("../../src/demo/salesModel.js");
const { staffEmail } = await import("../../src/demo/generators.js");

const cbd = BRANCHES[0];

describe("seeded randomness", () => {
  it("repeats exactly for the same seed and differs for another", () => {
    const draw = (seed) => {
      const rng = createRng(seed);
      return [rng.next(), rng.next(), rng.int(1, 100), rng.float(0, 5)];
    };
    assert.deepEqual(draw("day:CBD:2026-12-17"), draw("day:CBD:2026-12-17"));
    assert.notDeepEqual(draw("day:CBD:2026-12-17"), draw("day:CBD:2026-12-18"));
  });

  it("spreads strings that differ only in their last character", () => {
    // Consecutive dates must not land in neighbouring buckets, or members
    // would visit on the same days every week.
    const buckets = new Set();
    for (let day = 10; day < 30; day += 1) buckets.add(hashString(`visit:42:2026-12-${day}`) % 16);
    assert.ok(buckets.size >= 8, `only ${buckets.size} of 16 buckets used`);
  });

  it("derives a valid, stable identifier from a name", () => {
    const id = stableUuid("order:CBD-20261217-0001");
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(id, stableUuid("order:CBD-20261217-0001"));
    assert.notEqual(id, stableUuid("order:CBD-20261217-0002"));
  });
});

describe("the demo trading day", () => {
  const orders = generateDay(cbd, "2026-12-16");

  it("is identical every time it is generated", () => {
    assert.equal(JSON.stringify(generateDay(cbd, "2026-12-16")), JSON.stringify(orders));
  });

  it("gives every order a unique number and identifier", () => {
    assert.ok(orders.length > 100);
    assert.equal(new Set(orders.map((order) => order.orderNumber)).size, orders.length);
    assert.equal(new Set(orders.map((order) => order.id)).size, orders.length);
  });

  it("sells only what is on the menu", () => {
    const menu = new Set(MENU.map((product) => product.name));
    for (const order of orders) {
      assert.ok(order.items.length >= 1, `${order.orderNumber} has no items`);
      for (const item of order.items) {
        assert.ok(menu.has(item.name), `${item.name} is not on the menu`);
        assert.ok(Number.isInteger(item.quantity) && item.quantity >= 1);
      }
    }
  });

  it("keeps orders in time order, inside Melbourne trading hours", () => {
    for (let index = 1; index < orders.length; index += 1) {
      assert.ok(orders[index].orderedAt >= orders[index - 1].orderedAt);
    }
    // 6 am and 5 pm in Melbourne on 16 December (UTC+11).
    assert.ok(orders[0].orderedAt >= new Date("2026-12-15T19:00:00Z"));
    assert.ok(orders.at(-1).orderedAt < new Date("2026-12-16T06:00:00Z"));
    for (const order of orders) assert.equal(order.businessDate, "2026-12-16");
  });

  it("never applies an in-house promotion to a delivery-app order", () => {
    const delivery = orders.filter((order) => ["uber-eats", "doordash", "menulog"].includes(order.channel));
    assert.ok(delivery.length > 0);
    for (const order of delivery) assert.equal(order.promoCode, null);
  });

  it("is busier on a weekday than on a Sunday in the CBD", () => {
    assert.ok(expectedOrders(cbd, "2026-12-16") > expectedOrders(cbd, "2026-12-13"));
  });

  it("closes on Christmas Day", () => {
    for (const branch of BRANCHES) assert.deepEqual(generateDay(branch, "2026-12-25"), []);
  });
});

describe("demo people", () => {
  it("only ever uses reserved addresses and fictional phone numbers", () => {
    const fictionalMobile = /^0491 57\d \d{3}$/;
    for (const mobile of FICTIONAL_MOBILES) assert.match(mobile, fictionalMobile);

    const total = memberCountOn("2026-12-17");
    assert.ok(total > 500);
    const emails = new Set();
    for (let index = 0; index < total; index += 1) {
      const member = memberProfile(index);
      assert.ok(member.email.endsWith("@example.com"), member.email);
      if (member.phone) assert.match(member.phone, fictionalMobile);
      emails.add(member.email);
    }
    assert.equal(emails.size, total, "two members share an email address");

    for (const person of STAFF) assert.ok(staffEmail(person.name).endsWith("@insightbrew.example"));
  });

  it("grows the membership over time and never shrinks it", () => {
    assert.ok(memberCountOn("2026-06-01") < memberCountOn("2026-12-01"));
    assert.equal(memberCountOn("2025-01-01"), 0);
  });
});
