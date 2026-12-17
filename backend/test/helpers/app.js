/**
 * Shared setup for tests that need the database and the HTTP stack.
 *
 * A test file calls `setupDatabase` before its tests, `resetData` before each
 * one and `closeDatabase` at the end. Files run in separate processes but
 * share one test database, so each file holds a Postgres advisory lock for as
 * long as it runs: however the runner schedules them, they never overlap.
 */
import "./env.js";
import pg from "pg";
import supertest from "supertest";
import { TEST_ORIGIN } from "./env.js";

const { createApp } = await import("../../src/app.js");
const { runMigrations } = await import("../../src/db/migrate.js");
const { closePool, query } = await import("../../src/db/pool.js");
const { hashPassword } = await import("../../src/services/passwordService.js");

export { query, TEST_ORIGIN };

const SUITE_LOCK_KEY = 7_302_011;
let lockClient = null;

function databaseName() {
  return decodeURIComponent(new URL(process.env.DATABASE_URL).pathname.slice(1));
}

async function createDatabaseIfMissing(name) {
  const maintenance = new URL(process.env.DATABASE_URL);
  maintenance.pathname = "/postgres";
  const client = new pg.Client({ connectionString: maintenance.toString() });
  await client.connect();
  try {
    const { rowCount } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (!rowCount) await client.query(`CREATE DATABASE "${name.replace(/"/g, '""')}"`);
  } catch (err) {
    // Another test file created it between the check and the CREATE.
    if (err.code !== "42P04" && err.code !== "23505") throw err;
  } finally {
    await client.end();
  }
}

/** Create the test database on first use, take the suite lock and migrate. */
export async function setupDatabase() {
  const name = databaseName();
  // Every test empties the tables, so refuse anything that is not a test database.
  if (!name.endsWith("_test")) {
    throw new Error(`Refusing to run tests against "${name}": the database name must end in _test.`);
  }
  await createDatabaseIfMissing(name);

  lockClient = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await lockClient.connect();
  await lockClient.query("SELECT pg_advisory_lock($1)", [SUITE_LOCK_KEY]);

  await runMigrations();
}

/** Empty every table. Settings fall back to their defaults when unset. */
export async function resetData() {
  const { rows } = await query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'",
  );
  await query(`TRUNCATE ${rows.map((row) => `"${row.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
  await query("ALTER SEQUENCE manual_order_number_seq RESTART");
  await query("ALTER SEQUENCE invoice_reference_seq RESTART");
}

export async function closeDatabase() {
  await closePool();
  if (lockClient) {
    // Ending the connection releases the lock.
    await lockClient.end();
    lockClient = null;
  }
}

const app = createApp();

/** A client that keeps cookies between requests, as a browser does. */
export function agent() {
  return supertest.agent(app);
}

/** A client with no cookie jar, for presenting a specific cookie by hand. */
export function request() {
  return supertest(app);
}

export const PASSWORD = "Correct-Horse-42";

export async function createUser({ email = "owner@example.com", name = "Test Owner", role = "admin" } = {}) {
  const { rows } = await query(
    "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, name, email, role",
    [name, email, await hashPassword(PASSWORD), role],
  );
  return rows[0];
}

export async function createStaff({ email = "sam@insightbrew.example", name = "Sam Barista" } = {}) {
  const { rows } = await query(
    `INSERT INTO staff (name, email, role, employment_type, base_hourly_rate, branch, password_hash)
     VALUES ($1, $2, 'barista', 'casual', 33.05, 'CBD', $3) RETURNING id, name, email`,
    [name, email, await hashPassword(PASSWORD)],
  );
  return rows[0];
}

/** Sign in through the API and return the client with helpers that send the access token. */
export async function signIn(email, password = PASSWORD) {
  const client = agent();
  const response = await client.post("/auth/login").set("Origin", TEST_ORIGIN).send({ email, password });
  if (response.status !== 200) {
    throw new Error(`Sign-in failed: ${response.status} ${JSON.stringify(response.body)}`);
  }
  const token = response.body.accessToken;
  const authed = (method) => (url) => client[method](url).set("Authorization", `Bearer ${token}`);
  return {
    client,
    token,
    response,
    get: authed("get"),
    post: authed("post"),
    put: authed("put"),
    patch: authed("patch"),
    del: authed("delete"),
  };
}

/** Create an account and sign it in. */
export async function signedIn(options = {}) {
  const user = await createUser(options);
  return { user, ...(await signIn(user.email)) };
}

/** A branch and a small menu to sell from. */
export async function seedCatalogue() {
  const branch = await query("INSERT INTO branches (code, name) VALUES ('CBD', 'Test CBD') RETURNING id");
  const products = await query(
    `INSERT INTO products (sku, name, category, price, cost, gst_free) VALUES
       ('COF-FLAT-WHITE', 'Flat White', 'Coffee', 5.50, 1.35, FALSE),
       ('PAS-CROISSANT', 'Croissant', 'Pastry', 6.00, 2.00, FALSE),
       ('RET-BEANS', 'House Beans 250g', 'Retail', 18.00, 9.50, TRUE)
     RETURNING id, name`,
  );
  const byName = Object.fromEntries(products.rows.map((row) => [row.name, row.id]));
  return {
    branchId: branch.rows[0].id,
    flatWhite: byName["Flat White"],
    croissant: byName.Croissant,
    beans: byName["House Beans 250g"],
  };
}

/** The refresh cookie from a response, as `name=value`. */
export function refreshCookie(response, name = "ib_refresh") {
  const header = (response.headers["set-cookie"] ?? []).find((cookie) => cookie.startsWith(`${name}=`));
  return header ? header.split(";")[0] : null;
}
