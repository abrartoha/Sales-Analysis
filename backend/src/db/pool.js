import pg from "pg";
import { config } from "../config/env.js";
import { logger } from "../utils/logger.js";

// DATE columns come back as plain `YYYY-MM-DD` strings. The driver's default is
// a JS Date at local midnight, which changes day as soon as it is serialised in
// another time zone.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);
// Money and quantities are NUMERIC; counts are BIGINT. Both fit comfortably in
// a double at the magnitudes this application handles.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value) => Number(value));
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));

export const pool = new pg.Pool({
  connectionString: config.db.url,
  ssl: config.db.ssl ? { rejectUnauthorized: true } : undefined,
  max: config.db.poolMax,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
  statement_timeout: 20_000,
  application_name: "insightbrew-api",
});

pool.on("error", (err) => {
  // Raised for idle clients, e.g. when the database restarts.
  logger.error({ err }, "Unexpected PostgreSQL pool error");
});

/**
 * Run a single parameterised statement.
 * @param {string} text
 * @param {unknown[]} [params]
 */
export async function query(text, params) {
  const startedAt = performance.now();
  const result = await pool.query(text, params);
  const elapsed = performance.now() - startedAt;
  if (config.db.slowQueryMs > 0 && elapsed > config.db.slowQueryMs) {
    logger.warn({ ms: Math.round(elapsed), sql: text.replace(/\s+/g, " ").slice(0, 200) }, "Slow query");
  }
  return result;
}

/**
 * Run `work` inside a transaction. Commits when it resolves, rolls back when
 * it throws, and always returns the client to the pool.
 * @template T
 * @param {(client: import("pg").PoolClient) => Promise<T>} work
 * @returns {Promise<T>}
 */
export async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Cheap connectivity probe for the health endpoint. */
export async function checkDatabase() {
  await pool.query("SELECT 1");
}

export async function closePool() {
  await pool.end();
}

export default pool;
