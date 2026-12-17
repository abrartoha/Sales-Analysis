/**
 * Create the database named in DATABASE_URL if it does not exist yet.
 *
 *   npm run db:create
 */
import pg from "pg";
import { config } from "../src/config/env.js";
import { fail, out } from "./lib/cli.js";

async function main() {
  const target = new URL(config.db.url);
  const name = decodeURIComponent(target.pathname.replace(/^\//, ""));
  if (!name) throw new Error("DATABASE_URL does not name a database.");

  // Connect to the maintenance database that every PostgreSQL server has.
  const maintenance = new URL(target);
  maintenance.pathname = "/postgres";
  const client = new pg.Client({ connectionString: maintenance.toString(), ssl: config.db.ssl });

  try {
    await client.connect();
  } catch (err) {
    throw new Error(
      `Could not connect to PostgreSQL at ${target.hostname}:${target.port || 5432} (${err.message}).\n` +
        "Check that the server is running and that DATABASE_URL in backend/.env is correct.",
      { cause: err },
    );
  }

  try {
    const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (rowCount) {
      out(`Database "${name}" already exists.`);
      return;
    }
    // Identifiers cannot be bound as parameters, so quote the name by hand.
    await client.query(`CREATE DATABASE "${name.replace(/"/g, '""')}"`);
    out(`Created database "${name}".`);
  } finally {
    await client.end();
  }
}

main().catch((err) => fail(err.message));
