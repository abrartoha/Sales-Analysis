/**
 * Express application factory.
 *
 * Building the app is kept separate from listening on a port so tests can
 * mount it on an ephemeral server and exercise the real middleware stack.
 */
import { randomUUID } from "node:crypto";
import compression from "compression";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import pinoHttp from "pino-http";
import { config } from "./config/env.js";
import { checkDatabase } from "./db/pool.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { apiLimiter } from "./middleware/rateLimiters.js";
import alertsRouter from "./routes/alerts.js";
import authRouter from "./routes/auth.js";
import availabilityRouter from "./routes/availability.js";
import branchesRouter from "./routes/branches.js";
import campaignsRouter from "./routes/campaigns.js";
import chatRouter from "./routes/chat.js";
import complianceRouter from "./routes/compliance.js";
import customersRouter from "./routes/customers.js";
import dashboardRouter from "./routes/dashboard.js";
import emailRouter from "./routes/email.js";
import financeRouter from "./routes/finance.js";
import inventoryRouter from "./routes/inventory.js";
import invoicesRouter from "./routes/invoices.js";
import ordersRouter from "./routes/orders.js";
import productsRouter from "./routes/products.js";
import reportsRouter from "./routes/reports.js";
import rosterRouter from "./routes/roster.js";
import salesRouter from "./routes/sales.js";
import staffRouter from "./routes/staff.js";
import staffAuthRouter from "./routes/staffAuth.js";
import staffPortalRouter from "./routes/staffPortal.js";
import suggestionsRouter from "./routes/suggestions.js";
import { logger } from "./utils/logger.js";

const REQUEST_ID_RE = /^[A-Za-z0-9._-]{8,64}$/;

function requestLogger() {
  return pinoHttp({
    logger,
    // Honour a caller-supplied id when it looks sane, so one id follows a
    // request across the proxy, this API and its logs.
    genReqId(req, res) {
      const supplied = req.headers["x-request-id"];
      const id = typeof supplied === "string" && REQUEST_ID_RE.test(supplied) ? supplied : randomUUID();
      res.setHeader("X-Request-Id", id);
      return id;
    },
    autoLogging: { ignore: (req) => req.url === "/health" },
    customLogLevel(_req, res, err) {
      if (err || res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";
      return "debug";
    },
    // Paths only: query strings can carry one-time tokens.
    serializers: {
      req: (req) => ({ id: req.id, method: req.method, path: String(req.url).split("?")[0] }),
      res: (res) => ({ status: res.statusCode }),
    },
  });
}

export function createApp() {
  const app = express();

  app.disable("x-powered-by");
  if (config.trustProxy) app.set("trust proxy", 1);

  app.use(requestLogger());

  // This server only ever returns JSON and CSV, so nothing it sends should be
  // rendered, framed or allowed to load sub-resources.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"] },
      },
      crossOriginResourcePolicy: { policy: "same-site" },
      referrerPolicy: { policy: "no-referrer" },
    }),
  );

  app.use(
    cors({
      origin: [...config.clientOrigins],
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
      exposedHeaders: ["X-Request-Id", "Content-Disposition"],
      maxAge: 600,
    }),
  );

  app.use(compression());
  app.use(cookieParser());

  // Liveness and readiness in one: cheap, unauthenticated, not rate limited.
  app.get("/health", async (_req, res) => {
    try {
      await checkDatabase();
      res.json({ status: "ok", database: "up", uptime: Math.round(process.uptime()) });
    } catch {
      res.status(503).json({ status: "degraded", database: "down" });
    }
  });

  app.use(apiLimiter);

  // Business data must never be stored by browsers or intermediaries.
  app.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  // Bulk imports get a larger body allowance; everything else stays small.
  app.use("/api/sales/import", express.json({ limit: "2mb" }));
  app.use(express.json({ limit: "100kb" }));

  app.use("/auth/staff", staffAuthRouter);
  app.use("/auth", authRouter);

  // Sales and analytics
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/sales", salesRouter);
  app.use("/api/orders", ordersRouter);
  app.use("/api/products", productsRouter);
  app.use("/api/customers", customersRouter);
  app.use("/api/branches", branchesRouter);
  app.use("/api/campaigns", campaignsRouter);

  // Operations
  app.use("/api/inventory", inventoryRouter);
  app.use("/api/staff-portal", staffPortalRouter);
  app.use("/api/staff", staffRouter);
  app.use("/api/roster", rosterRouter);
  app.use("/api/availability", availabilityRouter);

  // Finance and compliance
  app.use("/api/finance", financeRouter);
  app.use("/api/invoices", invoicesRouter);
  app.use("/api/compliance", complianceRouter);
  app.use("/api/reports", reportsRouter);

  // Assistant and insights
  app.use("/api/chat", chatRouter);
  app.use("/api/suggestions", suggestionsRouter);

  // Cross-cutting
  app.use("/api/alerts", alertsRouter);
  app.use("/api/email", emailRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export default createApp;
