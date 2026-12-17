/**
 * Load the demonstration dataset.
 *
 *   npm run db:seed                  replace business data with fresh demo data (asks first)
 *   npm run db:seed -- --yes         do not ask
 *   npm run db:seed -- --if-empty    only when the database has no orders yet
 *   npm run db:seed -- --months=6    shorter sales history (default 14)
 *
 * Dashboard accounts are kept. Optional environment variables:
 *   SEED_STAFF_PASSWORD                    password for every demo staff member (random if unset)
 *   SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD  create or update an administrator
 *   SEED_ADMIN_NAME                        that administrator's display name
 */
import "./lib/quiet-logs.js";
import { parseArgs } from "node:util";
import { config } from "../src/config/env.js";
import { runMigrations } from "../src/db/migrate.js";
import { closePool, query } from "../src/db/pool.js";
import { confirm, fail, out } from "./lib/cli.js";
import { runSeed, seedOptionsFromEnv } from "./lib/seeding.js";

async function main() {
  const { values } = parseArgs({
    options: {
      yes: { type: "boolean", short: "y", default: false },
      "if-empty": { type: "boolean", default: false },
      months: { type: "string", default: "14" },
      force: { type: "boolean", default: false },
    },
  });

  const months = Number(values.months);
  if (!Number.isInteger(months) || months < 2 || months > 36)
    throw new Error("--months must be a whole number from 2 to 36.");
  if (config.isProduction && !values.force) {
    throw new Error(
      "Refusing to load demo data with NODE_ENV=production. Pass --force if you really mean it.",
    );
  }
  const options = seedOptionsFromEnv();

  await runMigrations();
  // Anything a person may have entered counts, not only sales: a database
  // carried over from an earlier version has staff and ledger rows but no orders.
  const { rows } = await query(
    `SELECT (SELECT COUNT(*)::int FROM orders) AS orders,
            (SELECT COUNT(*)::int FROM staff) AS staff,
            (SELECT COUNT(*)::int FROM customers) AS customers,
            (SELECT COUNT(*)::int FROM inventory_items) AS "stock lines",
            (SELECT COUNT(*)::int FROM finance_entries) AS "ledger entries",
            (SELECT COUNT(*)::int FROM products) AS products`,
  );
  const existing = Object.entries(rows[0]).filter(([, count]) => count > 0);
  const holding = existing.map(([what, count]) => `${count.toLocaleString("en-AU")} ${what}`).join(", ");

  if (values["if-empty"] && existing.length) {
    out(`The database already holds data (${holding}), so the demo data was not loaded.`);
    out("  npm run db:seed    replace it with the demo data (sign-in accounts are kept)");
    out("  npm run db:reset   rebuild the whole database from nothing");
    return;
  }
  if (existing.length && !values.yes) {
    out(`This replaces ALL business data in the database (${holding},`);
    out("along with rosters, invoices and everything else) with demo data.");
    out("Dashboard sign-in accounts are kept.");
    if (!(await confirm("Continue?"))) {
      out("Nothing was changed.");
      return;
    }
  }

  out("Loading demo data");
  await runSeed({ months, ...options, clientOrigin: config.primaryClientOrigin });
}

main()
  .catch((err) => fail(err.message))
  .finally(closePool);
