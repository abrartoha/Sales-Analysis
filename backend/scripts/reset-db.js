/**
 * Rebuild the database from nothing: drop every table, apply all migrations
 * and load the demonstration dataset. Dashboard accounts are deleted too.
 *
 *   npm run db:reset            asks first
 *   npm run db:reset -- --yes   do not ask
 *
 * Accepts the same environment variables as the seed script.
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
      months: { type: "string", default: "14" },
      force: { type: "boolean", default: false },
    },
  });
  const months = Number(values.months);
  if (!Number.isInteger(months) || months < 2 || months > 36)
    throw new Error("--months must be a whole number from 2 to 36.");
  if (config.isProduction && !values.force) {
    throw new Error(
      "Refusing to reset the database with NODE_ENV=production. Pass --force if you really mean it.",
    );
  }
  const options = seedOptionsFromEnv();

  const { rows } = await query("SELECT current_database() AS name");
  if (!values.yes) {
    out(`This deletes EVERYTHING in the "${rows[0].name}" database, including sign-in accounts,`);
    out("then rebuilds it with demo data.");
    if (!(await confirm("Continue?"))) {
      out("Nothing was changed.");
      return;
    }
  }

  out("Dropping all tables");
  await query("DROP SCHEMA public CASCADE");
  await query("CREATE SCHEMA public");
  out("Applying migrations");
  await runMigrations();
  out("Loading demo data");
  await runSeed({ months, ...options, clientOrigin: config.primaryClientOrigin });
}

main()
  .catch((err) => fail(err.message))
  .finally(closePool);
