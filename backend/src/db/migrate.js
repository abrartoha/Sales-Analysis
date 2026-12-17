/**
 * Forward-only SQL migration runner.
 *
 *   npm run db:migrate            apply pending migrations
 *   npm run db:migrate -- status  list applied and pending migrations
 *
 * Migrations are the `NNN_name.sql` files in ./migrations, applied in name
 * order, each inside its own transaction. Applied files are recorded with a
 * checksum so an edited migration is noticed instead of silently ignored.
 */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pool, closePool } from "./pool.js";
import { logger } from "../utils/logger.js";

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");
// Arbitrary constant: serialises concurrent runners (two servers starting at once).
const ADVISORY_LOCK_KEY = 4_815_162_342;
const FIRST_MIGRATION = "001_initial_schema";

async function loadMigrations() {
  const files = (await readdir(MIGRATIONS_DIR)).filter((file) => /^\d{3}_.+\.sql$/.test(file)).sort();
  return Promise.all(
    files.map(async (file) => {
      const sql = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
      return {
        version: file.replace(/\.sql$/, ""),
        sql,
        checksum: createHash("sha256").update(sql).digest("hex"),
      };
    }),
  );
}

async function ensureLedger(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    TEXT PRIMARY KEY,
      checksum   TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
}

/**
 * Databases created from the original schema.sql predate this runner. Adopt
 * them by recording the first migration as applied instead of re-running it.
 */
async function adoptLegacyDatabase(client, migrations) {
  const { rows } = await client.query("SELECT COUNT(*)::int AS count FROM schema_migrations");
  if (rows[0].count > 0) return;
  const legacy = await client.query("SELECT to_regclass('public.users') AS users");
  if (!legacy.rows[0].users) return;
  const first = migrations.find((migration) => migration.version === FIRST_MIGRATION);
  if (!first) return;
  await client.query("INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)", [
    first.version,
    first.checksum,
  ]);
  logger.info({ version: first.version }, "Existing schema detected; baselined at first migration");
}

/**
 * Apply every pending migration.
 * @param {import("pg").Pool} [db] the database to migrate; the application's own by default
 * @returns {Promise<string[]>} versions applied in this run
 */
export async function runMigrations(db = pool) {
  const migrations = await loadMigrations();
  const client = await db.connect();
  const applied = [];
  try {
    await client.query("SELECT pg_advisory_lock($1)", [ADVISORY_LOCK_KEY]);
    await ensureLedger(client);
    await adoptLegacyDatabase(client, migrations);

    const { rows } = await client.query("SELECT version, checksum FROM schema_migrations");
    const done = new Map(rows.map((row) => [row.version, row.checksum]));

    for (const migration of migrations) {
      const recorded = done.get(migration.version);
      if (recorded) {
        if (recorded !== migration.checksum) {
          logger.warn(
            { version: migration.version },
            "Migration file changed after it was applied; add a new migration instead of editing an old one",
          );
        }
        continue;
      }
      try {
        await client.query("BEGIN");
        await client.query(migration.sql);
        await client.query("INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)", [
          migration.version,
          migration.checksum,
        ]);
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw new Error(`Migration ${migration.version} failed: ${err.message}`, { cause: err });
      }
      applied.push(migration.version);
      logger.info({ version: migration.version }, "Applied migration");
    }
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [ADVISORY_LOCK_KEY]).catch(() => {});
    client.release();
  }
  return applied;
}

export async function migrationStatus(db = pool) {
  const migrations = await loadMigrations();
  const client = await db.connect();
  try {
    await ensureLedger(client);
    const { rows } = await client.query("SELECT version, applied_at FROM schema_migrations");
    const done = new Map(rows.map((row) => [row.version, row.applied_at]));
    return migrations.map((migration) => ({
      version: migration.version,
      appliedAt: done.get(migration.version) ?? null,
    }));
  } finally {
    client.release();
  }
}

async function main() {
  const command = process.argv[2] ?? "up";
  if (command === "status") {
    for (const row of await migrationStatus()) {
      process.stdout.write(`${row.appliedAt ? "applied" : "pending"}  ${row.version}\n`);
    }
    return;
  }
  if (command !== "up") throw new Error(`Unknown command "${command}". Use "up" or "status".`);
  const applied = await runMigrations();
  logger.info(applied.length ? `Applied ${applied.length} migration(s)` : "Database is up to date");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main()
    .catch((err) => {
      logger.error({ err }, "Migration run failed");
      process.exitCode = 1;
    })
    .finally(closePool);
}
