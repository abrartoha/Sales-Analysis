/**
 * Upgrading a database from the first version of the application.
 *
 * That version created its tables from a single schema.sql and had no
 * migrations. The fixtures rebuild a database of that vintage, filled with rows
 * the old version allowed and the current schema does not, in a scratch
 * database beside the test database.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, describe, it } from "node:test";
import pg from "pg";
import {
  PASSWORD,
  TEST_ORIGIN,
  agent,
  closeDatabase,
  query,
  resetData,
  setupDatabase,
  signIn,
} from "../helpers/app.js";

const { runMigrations } = await import("../../src/db/migrate.js");
const { hashPassword } = await import("../../src/services/passwordService.js");
const { LOCKED_PASSWORD_HASH, lockPublishedDefaultAccount } =
  await import("../../src/services/legacyAccounts.js");

const fixture = (name) => readFile(new URL(`../fixtures/${name}`, import.meta.url), "utf8");
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

const DEFAULT_ADMIN = { email: "admin@insightbrew.com", password: "password123" };

// The scratch database is named after the test database, which setupDatabase
// has already refused to use unless its name ends in _test.
const scratchUrl = new URL(process.env.DATABASE_URL);
const scratchName = `${decodeURIComponent(scratchUrl.pathname.slice(1))}_upgrade`;
scratchUrl.pathname = `/${scratchName}`;

async function maintenance(sql) {
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = "/postgres";
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** Everything that defines a schema, in a form two databases can be compared by. */
async function describeSchema(run) {
  const [columns, constraints, indexes, triggers] = await Promise.all([
    run(
      `SELECT table_name, column_name, ordinal_position, udt_name, character_maximum_length,
              numeric_precision, numeric_scale, is_nullable, column_default
       FROM information_schema.columns WHERE table_schema = 'public'
       ORDER BY table_name, ordinal_position`,
    ),
    run(
      `SELECT conrelid::regclass::text AS on_table, conname, pg_get_constraintdef(oid) AS definition
       FROM pg_constraint WHERE connamespace = 'public'::regnamespace
       ORDER BY 1, 2`,
    ),
    run("SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1, 2"),
    run(
      `SELECT event_object_table, trigger_name, action_timing, event_manipulation, action_statement
       FROM information_schema.triggers WHERE trigger_schema = 'public'
       ORDER BY 1, 2, 4`,
    ),
  ]);
  return {
    columns: columns.rows,
    constraints: constraints.rows,
    indexes: indexes.rows,
    triggers: triggers.rows,
  };
}

let legacy;
let applied;
const old = async (sql, params) => (await legacy.query(sql, params)).rows;

before(async () => {
  await setupDatabase();
  await maintenance(`DROP DATABASE IF EXISTS "${scratchName}"`);
  await maintenance(`CREATE DATABASE "${scratchName}"`);
  // A fixed session time zone, so dates derived from timestamps do not depend on the machine.
  legacy = new pg.Pool({ connectionString: scratchUrl.toString(), max: 2, options: "-c timezone=UTC" });

  await legacy.query(await fixture("legacy-schema.sql"));
  await legacy.query(await fixture("legacy-data.sql"));
  await legacy.query(
    `INSERT INTO users (name, email, password_hash, role) VALUES
       ('Admin', $1, $2, 'admin'), ('Helper', 'helper@example.com', $3, 'user')`,
    [DEFAULT_ADMIN.email, await hashPassword(DEFAULT_ADMIN.password), await hashPassword(PASSWORD)],
  );

  applied = await runMigrations(legacy);
});

after(async () => {
  await legacy.end();
  await maintenance(`DROP DATABASE IF EXISTS "${scratchName}"`);
  await closeDatabase();
});

describe("upgrading a database from the first version", () => {
  it("adopts the tables that are already there and applies everything since", async () => {
    assert.ok(!applied.includes("001_initial_schema"));
    assert.equal(applied[0], "002_customers");

    const [{ recorded }] = await old("SELECT COUNT(*)::int AS recorded FROM schema_migrations");
    const [{ current }] = (await query("SELECT COUNT(*)::int AS current FROM schema_migrations")).rows;
    assert.equal(recorded, current);
    assert.deepEqual(await runMigrations(legacy), []);
  });

  it("ends with exactly the schema a new database gets", async () => {
    const upgraded = await describeSchema((sql) => legacy.query(sql));
    const fresh = await describeSchema((sql) => query(sql));
    assert.ok(fresh.columns.length > 200);
    for (const part of ["columns", "constraints", "indexes", "triggers"]) {
      assert.deepEqual(upgraded[part], fresh[part], part);
    }
  });

  it("turns the old 'user' role into a read-only viewer", async () => {
    assert.deepEqual(await old("SELECT email, role FROM users ORDER BY email"), [
      { email: "admin@insightbrew.com", role: "admin" },
      { email: "helper@example.com", role: "viewer" },
    ]);
  });

  it("makes branches of the labels staff and rosters already carried", async () => {
    assert.deepEqual(await old("SELECT code, name, active FROM branches ORDER BY code"), [
      { code: "CBD", name: "CBD", active: true },
      { code: "Richmond", name: "Richmond", active: true },
    ]);
    // "cbd " and "CBD" were the same place.
    assert.deepEqual(await old("SELECT name, branch FROM staff ORDER BY name"), [
      { name: "Gone Cleaner", branch: "CBD" },
      { name: "Old Barista", branch: "CBD" },
      { name: "Richmond Manager", branch: "Richmond" },
    ]);
  });

  it("merges two rosters for the same week, keeping each person's first shift of a day", async () => {
    assert.deepEqual(
      await old(
        `SELECT r.week_start_date, r.branch, r.status, r.note, COUNT(s.id)::int AS shifts
         FROM rosters r LEFT JOIN roster_shifts s ON s.roster_id = r.id
         GROUP BY r.id ORDER BY r.week_start_date`,
      ),
      [
        { week_start_date: "2026-06-08", branch: "CBD", status: "sent", note: "first", shifts: 2 },
        { week_start_date: "2026-06-15", branch: "Richmond", status: "published", note: null, shifts: 1 },
      ],
    );
    assert.deepEqual(
      await old(
        `SELECT staff_name, date, start_time, end_time, break_minutes FROM roster_shifts
         WHERE roster_id = 'aaaaaaaa-0000-4000-8000-000000000001' ORDER BY date`,
      ),
      [
        // Rostered three times that day across the two rosters; the first entered stands.
        {
          staff_name: "Old Barista",
          date: "2026-06-09",
          start_time: "07:00:00",
          end_time: "15:00:00",
          break_minutes: 30,
        },
        // Moved across from the duplicate. An impossible shift is kept as it was, not guessed at.
        {
          staff_name: "Richmond Manager",
          date: "2026-06-10",
          start_time: "15:00:00",
          end_time: "09:00:00",
          break_minutes: -15,
        },
      ],
    );
  });

  it("leaves one open availability request per person and week, and stores only token hashes", async () => {
    const requests = await old(
      `SELECT staff_name, requested_week, status, token_hash FROM availability_requests
       ORDER BY staff_name, created_at`,
    );
    assert.deepEqual(
      requests.map((request) => `${request.staff_name} ${request.requested_week} ${request.status}`),
      [
        // The answered one is kept over the unanswered ones on either side of it.
        "Old Barista 2026-06-22 cancelled",
        "Old Barista 2026-06-22 submitted",
        "Old Barista 2026-06-22 cancelled",
        "Richmond Manager 2026-06-15 expired",
        // Neither was answered, so the more recent is kept.
        "Richmond Manager 2026-06-22 cancelled",
        "Richmond Manager 2026-06-22 pending",
      ],
    );
    // A link already sent out still works: what is stored is the hash of its token.
    assert.equal(requests[1].token_hash, sha256("plain-token-two"));
    assert.equal(requests[5].token_hash, sha256("plain-token-five"));
    for (const request of requests) assert.match(request.token_hash, /^[0-9a-f]{64}$/);
  });

  it("raises impossible stock figures to zero", async () => {
    assert.deepEqual(
      await old("SELECT name, current_stock, min_stock, cost_per_unit FROM inventory_items ORDER BY name"),
      [
        { name: "Coffee Beans", current_stock: 12, min_stock: 5, cost_per_unit: 28.5 },
        { name: "Mystery Syrup", current_stock: 0, min_stock: 0, cost_per_unit: 0 },
      ],
    );
    // The movement that caused it is history, and is kept as recorded.
    const [{ movements }] = await old("SELECT COUNT(*)::int AS movements FROM inventory_transactions");
    assert.equal(movements, 2);
  });

  it("brings hand-made customer tables up to shape without losing a customer", async () => {
    assert.deepEqual(
      await old(
        `SELECT name, visits, total_spent, segment, active, marketing_opt_in, joined_on
         FROM customers ORDER BY name`,
      ),
      [
        {
          name: "Legacy Regular",
          visits: 12,
          total_spent: 164.5,
          segment: "Regular",
          active: true,
          marketing_opt_in: true,
          // Joined when the record was created, not on the day of the upgrade.
          joined_on: "2026-03-02",
        },
        {
          name: "No Details",
          visits: 0,
          total_spent: 0,
          segment: "Normal",
          active: true,
          marketing_opt_in: true,
          joined_on: (await old("SELECT CURRENT_DATE::text AS today"))[0].today,
        },
        {
          name: "Odd Values",
          visits: 0,
          total_spent: 0,
          segment: "Normal",
          active: true,
          marketing_opt_in: true,
          joined_on: "2026-04-01",
        },
      ],
    );
    // The visit that belonged to nobody is gone; the one with no amount counts as zero.
    assert.deepEqual(await old("SELECT visit_date, amount_spent FROM customer_visits ORDER BY visit_date"), [
      { visit_date: "2026-06-02", amount_spent: 0 },
      { visit_date: "2026-06-09", amount_spent: 14.5 },
    ]);
  });

  it("keeps the ledger as entries made by hand", async () => {
    assert.deepEqual(
      await old("SELECT category, amount, source, active FROM finance_entries ORDER BY date"),
      [
        { category: "rent-occupancy", amount: 4200, source: "manual", active: true },
        { category: "cogs", amount: 640.25, source: "manual", active: true },
        { category: "sales-revenue", amount: 1830.4, source: "manual", active: true },
        { category: "made-up-category", amount: 100, source: "manual", active: true },
      ],
    );
  });
});

describe("the first version's default administrator", () => {
  beforeEach(resetData);

  const addDefaultAdmin = async (password = DEFAULT_ADMIN.password) =>
    query("INSERT INTO users (name, email, password_hash, role) VALUES ('Admin', $1, $2, 'admin')", [
      DEFAULT_ADMIN.email,
      await hashPassword(password),
    ]);
  const signInAttempt = (password) =>
    agent().post("/auth/login").set("Origin", TEST_ORIGIN).send({ email: DEFAULT_ADMIN.email, password });

  it("is locked while it still has the password that was published", async () => {
    await addDefaultAdmin();
    const session = await signIn(DEFAULT_ADMIN.email, DEFAULT_ADMIN.password);

    assert.equal(await lockPublishedDefaultAccount(), DEFAULT_ADMIN.email);

    assert.equal((await signInAttempt(DEFAULT_ADMIN.password)).status, 401);
    assert.equal((await signInAttempt(LOCKED_PASSWORD_HASH)).status, 401);
    // Anyone already signed in with it is signed out.
    assert.equal((await session.client.post("/auth/refresh").set("Origin", TEST_ORIGIN)).status, 401);
    // The account itself is kept, and locking it twice changes nothing.
    assert.equal((await query("SELECT COUNT(*)::int AS n FROM users")).rows[0].n, 1);
    assert.equal(await lockPublishedDefaultAccount(), null);
  });

  it("is left alone once its password has been changed", async () => {
    await addDefaultAdmin(PASSWORD);
    assert.equal(await lockPublishedDefaultAccount(), null);
    assert.equal((await signInAttempt(PASSWORD)).status, 200);
  });

  it("works again after a new password is set", async () => {
    await addDefaultAdmin();
    await lockPublishedDefaultAccount();
    // What `npm run user:create -- --reset-password` does.
    await query("UPDATE users SET password_hash = $2, is_active = TRUE WHERE lower(email) = $1", [
      DEFAULT_ADMIN.email,
      await hashPassword(PASSWORD),
    ]);
    assert.equal((await signInAttempt(PASSWORD)).status, 200);
    assert.equal(await lockPublishedDefaultAccount(), null);
  });

  it("does nothing in a database that never had the account", async () => {
    assert.equal(await lockPublishedDefaultAccount(), null);
  });
});
