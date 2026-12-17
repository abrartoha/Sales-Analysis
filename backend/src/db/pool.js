import pg from "pg";

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL || `postgresql://${process.env.USER}@localhost:5432/insightbrew`,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on("error", (err) => {
  console.error("Unexpected PostgreSQL pool error:", err.message);
});

// Convenience: run a single query
export function query(text, params) {
  return pool.query(text, params);
}

// Convenience: get a client for transactions
export function getClient() {
  return pool.connect();
}

export default pool;
