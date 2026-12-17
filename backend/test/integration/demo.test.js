import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  PASSWORD,
  agent,
  closeDatabase,
  createUser,
  query,
  resetData,
  setupDatabase,
  signIn,
} from "../helpers/app.js";

const { seedDatabase } = await import("../../src/demo/seed.js");
const { syncDemoData } = await import("../../src/demo/liveSales.js");
const { DEMO_STATE_KEY } = await import("../../src/demo/generators.js");
const { getSetting, setSetting } = await import("../../src/services/settingsService.js");
const { addDays, businessParts, today } = await import("../../src/utils/dates.js");
const { TOOL_DEFINITIONS, executeTool } = await import("../../src/ai/tools.js");
const { detectDormantCustomers, detectSalesDrop, detectSlowPeriod } =
  await import("../../src/ai/patternEngine.js");

const one = async (sql, params) => (await query(sql, params)).rows[0];

let summary;
before(async () => {
  await setupDatabase();
  await resetData();
  await createUser();
  // One month back to the first of the month: long enough to cross a month end.
  summary = await seedDatabase({ months: 1, staffPassword: PASSWORD });
});
after(closeDatabase);

describe("the demonstration dataset", () => {
  it("fills every part of the business", async () => {
    assert.equal(summary.branches, 3);
    assert.ok(summary.products >= 30);
    assert.ok(summary.orders > 10_000);
    assert.ok(summary.members > 500);
    assert.ok(summary.rosters > 0 && summary.invoices > 0 && summary.inventoryItems > 0);

    for (const table of [
      "orders",
      "order_items",
      "customers",
      "customer_visits",
      "staff",
      "rosters",
      "roster_shifts",
      "inventory_items",
      "inventory_transactions",
      "invoices",
      "campaigns",
      "finance_entries",
      "notifications",
    ]) {
      const { count } = await one(`SELECT COUNT(*)::int AS count FROM ${table}`);
      assert.ok(count > 0, `${table} is empty`);
    }
  });

  it("always has overdue supplier invoices to chase, with the reason on file", async () => {
    assert.ok(summary.overdueInvoices >= 2);
    const { rows } = await query(
      "SELECT notes FROM invoices WHERE status = 'pending' AND due_date < $1 AND notes IS NOT NULL",
      [today()],
    );
    assert.equal(rows.length, 2);
    assert.match(rows[0].notes, /Payment on hold/);
  });

  it("books every supplier invoice as an expense on the day it was raised, paid or not", async () => {
    const mismatched = await one(
      `SELECT COUNT(*)::int AS count
       FROM invoices i
       LEFT JOIN finance_entries f ON f.source = 'invoice' AND f.source_ref = i.id::text AND f.active
       WHERE i.status <> 'void' AND (f.id IS NULL OR f.amount <> i.amount OR f.date <> i.issue_date)`,
    );
    assert.equal(mismatched.count, 0);

    const counts = await one(
      `SELECT (SELECT COUNT(*) FROM invoices WHERE status <> 'void')::int AS invoices,
              (SELECT COUNT(*) FROM finance_entries WHERE source = 'invoice' AND active)::int AS entries`,
    );
    assert.equal(counts.entries, counts.invoices);
  });

  it("leaves accounts alone and stores no password in the clear", async () => {
    assert.equal(summary.accounts, 1);
    assert.equal((await one("SELECT COUNT(*)::int AS count FROM users")).count, 1);

    const { rows } = await query("SELECT password_hash FROM staff WHERE password_hash IS NOT NULL");
    assert.ok(rows.length > 0);
    for (const row of rows) assert.match(row.password_hash, /^\$2[aby]\$/);
  });

  it("keeps the ledger equal to the tills, to the cent", async () => {
    const sales = await one("SELECT SUM(total)::float8 AS total FROM orders WHERE status = 'completed'");
    const ledger = await one(
      "SELECT SUM(amount)::float8 AS total FROM finance_entries WHERE source = 'pos' AND active",
    );
    assert.equal(ledger.total.toFixed(2), sales.total.toFixed(2));
    assert.equal(summary.revenue.toFixed(2), sales.total.toFixed(2));
  });

  it("adds every order up from its lines", async () => {
    const mismatched = await one(
      `SELECT COUNT(*)::int AS count
       FROM orders o
       JOIN (SELECT order_id, SUM(line_total) AS lines, SUM(quantity) AS items FROM order_items GROUP BY 1) i
         ON i.order_id = o.id
       WHERE i.lines <> o.subtotal
          OR i.items <> o.item_count
          OR o.total <> o.subtotal - o.discount_total + o.surcharge_total`,
    );
    assert.equal(mismatched.count, 0);
    const withoutLines = await one(
      "SELECT COUNT(*)::int AS count FROM orders o WHERE NOT EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id)",
    );
    assert.equal(withoutLines.count, 0);
  });

  it("matches each member's totals to their recorded visits", async () => {
    const mismatched = await one(
      `SELECT COUNT(*)::int AS count
       FROM customers c
       LEFT JOIN (SELECT customer_id, COUNT(*) AS visits, SUM(amount_spent) AS spent, MAX(visit_date) AS last_visit
                  FROM customer_visits GROUP BY 1) v ON v.customer_id = c.id
       WHERE c.visits <> COALESCE(v.visits, 0)
          OR c.total_spent <> COALESCE(v.spent, 0)
          OR c.last_visit IS DISTINCT FROM v.last_visit`,
    );
    assert.equal(mismatched.count, 0);
  });

  it("contains nobody who could be contacted by mistake", async () => {
    const customers = await one(
      `SELECT COUNT(*) FILTER (WHERE email NOT LIKE '%@example.com')::int AS emails,
              COUNT(*) FILTER (WHERE phone IS NOT NULL AND phone !~ '^0491 57[0-9] [0-9]{3}$')::int AS phones
       FROM customers`,
    );
    assert.deepEqual(customers, { emails: 0, phones: 0 });

    const staff = await one(
      "SELECT COUNT(*) FILTER (WHERE email NOT LIKE '%@insightbrew.example')::int AS emails FROM staff",
    );
    assert.equal(staff.emails, 0);
  });

  it("gives every staff member an emergency contact other than themselves", async () => {
    const { rows } = await query(
      `SELECT name FROM staff
       WHERE emergency_contact_name IS NULL
          OR emergency_contact_name = name
          OR emergency_contact_phone IS NULL
          OR emergency_contact_phone = phone`,
    );
    assert.deepEqual(rows, []);
  });

  it("has no sales in the future or outside trading hours", async () => {
    const stray = await one(
      `SELECT COUNT(*) FILTER (WHERE ordered_at > NOW())::int AS future,
              COUNT(*) FILTER (WHERE business_hour NOT BETWEEN 6 AND 16)::int AS after_hours,
              COUNT(*) FILTER (WHERE business_date <> (ordered_at AT TIME ZONE 'Australia/Melbourne')::date)::int AS wrong_day
       FROM orders`,
    );
    assert.deepEqual(stray, { future: 0, after_hours: 0, wrong_day: 0 });
  });

  it("gives the dashboard and the assistant something to say", async () => {
    const session = await signIn("owner@example.com");

    const dashboard = await session.get("/api/sales/summary?period=last_30_days");
    assert.equal(dashboard.status, 200);
    assert.ok(dashboard.body.revenue > 0);

    const reply = await session.post("/api/chat").send({ message: "What are my top selling products?" });
    assert.equal(reply.status, 200);
    assert.match(reply.body.reply, /Flat White|Latte|Cappuccino/);
  });

  it("lets a seeded staff member into the portal with the seed's password", async () => {
    const { email } = await one(
      "SELECT email FROM staff WHERE password_hash IS NOT NULL ORDER BY name LIMIT 1",
    );
    const login = await agent().post("/auth/staff/login").send({ email, password: PASSWORD });
    assert.equal(login.status, 200);
    assert.ok(login.body.accessToken);
  });
});

describe("the assistant's tools", () => {
  /** One call per option a tool offers, so no branch of any tool goes unrun. */
  function callsFor({ name, input_schema: schema }) {
    const base = Object.fromEntries(
      schema.required.map((key) => [key, key === "period" ? "last_30_days" : schema.properties[key].enum[0]]),
    );
    const calls = [{ name, input: base }];
    for (const [key, property] of Object.entries(schema.properties)) {
      if (key === "period" || !property.enum) continue;
      for (const value of property.enum) calls.push({ name, input: { ...base, [key]: value } });
    }
    return calls;
  }

  /** Row count and an order-independent content hash for every table. */
  async function fingerprint() {
    const { rows: tables } = await query(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    const prints = {};
    for (const { tablename } of tables) {
      const row = await one(
        `SELECT COUNT(*)::int AS rows, COALESCE(SUM(hashtext(t::text)::bigint), 0)::text AS hash
         FROM "${tablename}" t`,
      );
      prints[tablename] = `${row.rows}:${row.hash}`;
    }
    return prints;
  }

  let answers;
  let before;
  let after;

  it("answer every kind of question from the data", async () => {
    before = await fingerprint();
    answers = [];
    for (const definition of TOOL_DEFINITIONS) {
      for (const call of callsFor(definition)) {
        const result = await executeTool(call.name, call.input);
        assert.equal(result.error, undefined, `${call.name} ${JSON.stringify(call.input)}`);
        assert.ok(Object.keys(result).length > 0, `${call.name} returned nothing`);
        answers.push(JSON.stringify(result));
      }
    }
    after = await fingerprint();
    assert.ok(answers.length > TOOL_DEFINITIONS.length);
  });

  it("leave every table exactly as they found it", () => {
    assert.ok(Object.keys(before).length > 20);
    assert.deepEqual(after, before);
  });

  it("never hand a model contact, tax or sign-in details", async () => {
    const { rows } = await query(
      `SELECT email AS value FROM customers WHERE email IS NOT NULL
       UNION SELECT phone FROM customers WHERE phone IS NOT NULL
       UNION SELECT email FROM staff
       UNION SELECT phone FROM staff WHERE phone IS NOT NULL
       UNION SELECT emergency_contact_phone FROM staff WHERE emergency_contact_phone IS NOT NULL
       UNION SELECT password_hash FROM staff WHERE password_hash IS NOT NULL
       UNION SELECT email FROM users
       UNION SELECT password_hash FROM users`,
    );
    assert.ok(rows.length > 500);

    // What the suggestion engine would hand to a model: fresh findings and the stored ones.
    const now = businessParts();
    const findings = await Promise.all([
      detectSalesDrop(now),
      detectDormantCustomers(now),
      detectSlowPeriod(now),
    ]);
    const stored = await query(
      `SELECT concat_ws(' ', t.details::text, s.title, s.description, s.action_items::text) AS text
       FROM ai_triggers t JOIN ai_suggestions s ON s.trigger_id = t.id`,
    );
    assert.ok(stored.rows.length > 0);

    const everything = [...answers, JSON.stringify(findings), ...stored.rows.map((row) => row.text)].join(
      "\n",
    );
    const leaked = rows.map((row) => row.value).filter((value) => everything.includes(value));
    assert.deepEqual(leaked, []);
    assert.doesNotMatch(everything, /@[a-z0-9-]+\.[a-z]/i);
    assert.doesNotMatch(everything, /tfn|password|token/i);
  });

  it("treat unknown tools and bad input as an answer, not an exception", async () => {
    assert.match((await executeTool("delete_orders", {})).error, /Unknown tool/);
    assert.match((await executeTool("get_sales_summary", { period: "forever" })).error, /Invalid input/);
    assert.match((await executeTool("get_top_sellers", { period: "today", limit: 1e6 })).error, /Invalid/);

    // Free text only ever travels as a bound parameter.
    const hostile = await executeTool("get_inventory_status", { category: "'; DROP TABLE orders; --" });
    assert.equal(hostile.error, undefined);
    assert.ok((await one("SELECT COUNT(*)::int AS n FROM orders")).n > 10_000);
  });
});

describe("the live sales simulator", () => {
  const counts = () =>
    one(
      `SELECT (SELECT COUNT(*) FROM orders)::int AS orders,
              (SELECT COUNT(*) FROM customers)::int AS customers,
              (SELECT COUNT(*) FROM invoices)::int AS invoices,
              (SELECT COUNT(*) FROM finance_entries WHERE active)::int AS ledger`,
    );

  it("adds nothing when no time has passed", async () => {
    const before = await counts();
    const state = await getSetting(DEMO_STATE_KEY);
    const result = await syncDemoData(new Date(state.seededAt));
    assert.equal(result.orders, 0);
    assert.deepEqual(await counts(), before);
  });

  it("rebuilds exactly the same sales after losing three days", async () => {
    const from = addDays(today(), -3);
    const measure = () =>
      one(
        `SELECT COUNT(*)::int AS orders, SUM(total)::float8 AS revenue, SUM(item_count)::int AS items,
                MD5(STRING_AGG(order_number || ':' || total::text, ',' ORDER BY order_number)) AS fingerprint
         FROM orders WHERE source = 'pos' AND business_date >= $1`,
        [from],
      );
    const original = await measure();
    const state = await getSetting(DEMO_STATE_KEY);

    await query("DELETE FROM orders WHERE source = 'pos' AND business_date >= $1", [from]);
    await setSetting(DEMO_STATE_KEY, { ...state, syncedThrough: from });

    const result = await syncDemoData(new Date(state.seededAt));
    assert.equal(result.daysCaughtUp, 3);
    assert.deepEqual(await measure(), original);

    const sales = await one("SELECT SUM(total)::float8 AS total FROM orders WHERE status = 'completed'");
    const ledger = await one(
      "SELECT SUM(amount)::float8 AS total FROM finance_entries WHERE source = 'pos' AND active",
    );
    assert.equal(ledger.total.toFixed(2), sales.total.toFixed(2));
  });

  it("never invents sales in a database that was not seeded as a demo", async () => {
    const state = await getSetting(DEMO_STATE_KEY);
    await setSetting(DEMO_STATE_KEY, { ...state, enabled: false });
    assert.equal(await syncDemoData(), null);
    await setSetting(DEMO_STATE_KEY, state);
  });
});
