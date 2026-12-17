import { readFileSync, existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

// Load .env manually (no dotenv dependency)
const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = resolve(__dirname, "..", ".env");
if (existsSync(envPath)) {
  const lines = readFileSync(envPath, "utf-8").split("\n");
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const value = trimmed.slice(idx + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import { query } from "./db/pool.js";
import authRouter from "./routes/auth.js";
import staffAuthRouter from "./routes/staffAuth.js";
import dataRouter from "./routes/data.js";
import emailRouter from "./routes/email.js";
import staffRouter from "./routes/staff.js";
import staffPortalRouter from "./routes/staffPortal.js";
import rosterRouter from "./routes/roster.js";
import availabilityRouter from "./routes/availability.js";
import financeRouter from "./routes/finance.js";
import inventoryRouter from "./routes/inventory.js";
import suggestionsRouter from "./routes/suggestions.js";
import chatRouter from "./routes/chat.js";
import customersRouter from "./routes/customers.js";
import dashboardRouter from "./routes/dashboard.js";
import { generalLimiter } from "./middleware/rateLimiter.js";
import { startScheduler } from "./ai/scheduler.js";

const app = express();
const PORT = process.env.PORT || 5000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";

// Security headers
app.use(helmet());

// CORS — allow frontend origin with credentials (for cookies)
app.use(
  cors({
    origin: CLIENT_ORIGIN,
    credentials: true,
  }),
);

app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

// Apply general rate limiter to all routes
app.use(generalLimiter);

// Routes
app.use("/auth/staff", staffAuthRouter);
app.use("/auth", authRouter);
// Specific /api routes must come BEFORE the generic /api dataRouter
app.use("/api/staff-portal", staffPortalRouter);
app.use("/api/staff", staffRouter);
app.use("/api/roster", rosterRouter);
app.use("/api/availability", availabilityRouter);
app.use("/api/finance", financeRouter);
app.use("/api/inventory", inventoryRouter);
app.use("/api/email", emailRouter);
app.use("/api/suggestions", suggestionsRouter);
app.use("/api/chat", chatRouter);
app.use("/api/customers", customersRouter);
app.use("/api/dashboard", dashboardRouter);
app.use("/api", dataRouter);

// Health check
app.get("/health", (_req, res) => res.json({ status: "ok" }));

// 404 handler
app.use((_req, res) => res.status(404).json({ error: "Route not found." }));

// Global error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error." });
});

// Seed default admin user if not exists
async function seedAdmin() {
  try {
    const { rows } = await query("SELECT id FROM users WHERE email = $1", [
      "admin@insightbrew.com",
    ]);
    if (!rows.length) {
      const hash = await bcrypt.hash("password123", 12);
      await query(
        "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)",
        ["Admin", "admin@insightbrew.com", hash, "admin"],
      );
      console.log("Seeded default admin: admin@insightbrew.com / password123");
    }
  } catch (err) {
    console.error("Failed to seed admin:", err.message);
  }
}

seedAdmin().then(() => {
  app.listen(PORT, () => {
    console.log(`InsightBrew backend running on http://localhost:${PORT}`);
    console.log(`Default login: admin@insightbrew.com / password123`);
    startScheduler();
  });
});
