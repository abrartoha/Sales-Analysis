/**
 * Process entry point: validate configuration, connect to the database, start
 * the HTTP server and background jobs, and shut all of it down cleanly.
 */
import { config } from "./config/env.js";
import { createApp } from "./app.js";
import { migrationStatus, runMigrations } from "./db/migrate.js";
import { checkDatabase, closePool } from "./db/pool.js";
import { startScheduler, stopScheduler } from "./jobs/scheduler.js";
import { lockPublishedDefaultAccount } from "./services/legacyAccounts.js";
import { logger } from "./utils/logger.js";

const SHUTDOWN_GRACE_MS = 10_000;

async function connectDatabase() {
  try {
    await checkDatabase();
  } catch (err) {
    logger.fatal(
      { reason: err.message },
      "Cannot reach PostgreSQL. Check DATABASE_URL in backend/.env and that the server is running " +
        "(run `npm run db:reset` to create and seed the database).",
    );
    process.exit(1);
  }
  if (config.db.autoMigrate) {
    try {
      await runMigrations();
    } catch (err) {
      logger.fatal(
        { reason: err.message },
        "The database could not be brought up to date. If it holds nothing you need, " +
          "`npm run db:reset` rebuilds it from scratch with the demo data.",
      );
      process.exit(1);
    }
  }
  // Never serve from a schema older than the code expects: every request would fail in its own way.
  const pending = (await migrationStatus()).filter((migration) => !migration.appliedAt);
  if (pending.length) {
    logger.fatal(
      { pending: pending.map((migration) => migration.version) },
      `The database is ${pending.length} migration(s) behind this version of the code. ` +
        "Run `npm run db:migrate`, or set AUTO_MIGRATE=true in backend/.env to have the server do it.",
    );
    process.exit(1);
  }
  await retireDefaultAccount();
}

/** See services/legacyAccounts.js. Skipped quietly on a database that has no accounts table yet. */
async function retireDefaultAccount() {
  try {
    const locked = await lockPublishedDefaultAccount();
    if (locked) {
      logger.warn(
        `The account ${locked} still had the default password from an earlier version, which is public. ` +
          `It has been locked. Set a new password with: npm run user:create -- --email ${locked} --reset-password`,
      );
    }
  } catch (err) {
    if (err.code !== "42P01") throw err;
  }
}

async function main() {
  for (const warning of config.warnings) logger.warn(warning);

  await connectDatabase();

  const app = createApp();
  const loopback = ["127.0.0.1", "::1", "localhost"].includes(config.host);
  const server = app.listen(config.port, config.host, () => {
    logger.info(
      { host: config.host, port: config.port, env: config.env, timezone: config.business.timezone },
      `${config.business.name} API listening on http://${loopback ? "localhost" : config.host}:${config.port}`,
    );
    if (!loopback)
      logger.warn("HOST is not a loopback address: the API accepts connections from the network.");
    startScheduler();
  });

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      logger.fatal(
        `Port ${config.port} is already in use. Stop the other process or change PORT in backend/.env.`,
      );
    } else {
      logger.fatal({ err }, "HTTP server error");
    }
    process.exit(1);
  });

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Shutting down");

    // Stop accepting connections, let in-flight requests finish, then release
    // the pool. A timer guarantees the process exits even if a socket hangs.
    const forced = setTimeout(() => {
      logger.warn("Shutdown timed out; exiting");
      process.exit(1);
    }, SHUTDOWN_GRACE_MS);
    forced.unref();

    await stopScheduler().catch(() => {});
    server.close(async () => {
      await closePool().catch(() => {});
      logger.info("Shutdown complete");
      process.exit(0);
    });
    server.closeIdleConnections?.();
  }

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled promise rejection");
});
process.on("uncaughtException", (err) => {
  logger.fatal({ err }, "Uncaught exception");
  process.exit(1);
});

main().catch((err) => {
  logger.fatal({ err }, "Failed to start");
  process.exit(1);
});
