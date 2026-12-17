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
  const { rows } = await query(
    "SELECT (SELECT COUNT(*)::int FROM orders) AS orders, (SELECT COUNT(*)::int FROM staff) AS staff",
  );
  const existing = rows[0];

  if (values["if-empty"] && (existing.orders || existing.staff)) {
    out("The database already has data — left unchanged. Run `npm run db:seed` to replace it.");
    return;
  }
  if ((existing.orders || existing.staff) && !values.yes) {
    out(
      `This replaces ALL business data in the database (${existing.orders.toLocaleString("en-AU")} orders,`,
    );
    out("along with customers, staff, rosters, stock, invoices and the ledger) with demo data.");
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
