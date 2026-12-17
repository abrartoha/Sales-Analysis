// Scheduler — background jobs using node-cron with PostgreSQL storage
import cron from "node-cron";
import { runAllChecks } from "./patternEngine.js";
import { query } from "../db/pool.js";
import { hourlySales } from "../db/mockStore.js";

const hourLabels = {
  "6 AM": 6, "7 AM": 7, "8 AM": 8, "9 AM": 9, "10 AM": 10, "11 AM": 11,
  "12 PM": 12, "1 PM": 13, "2 PM": 14, "3 PM": 15, "4 PM": 16, "5 PM": 17,
};

// ─── Hourly Sales Snapshot (to PostgreSQL) ────────────────────────────────────
async function saveHourlySalesSnapshot() {
  const now = new Date();
  const currentHour = now.getHours();
  const dateStr = now.toISOString().slice(0, 10);

  const entry = hourlySales.find((h) => hourLabels[h.time] === currentHour);
  if (!entry) return;

  try {
    await query(
      `INSERT INTO ai_hourly_snapshots (hour, day_of_week, date, total_sales, total_orders)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (date, hour) DO NOTHING`,
      [currentHour, now.getDay(), dateStr, entry.sales, entry.orders]
    );
    console.log(`[Scheduler] Saved hourly snapshot: ${dateStr} ${entry.time} — $${entry.sales}`);
  } catch (err) {
    console.error("[Scheduler] Snapshot save failed:", err.message);
  }
}

// ─── Update Historical Averages (in PostgreSQL) ──────────────────────────────
async function updateHistoricalAverages() {
  console.log("[Scheduler] Recalculating historical averages...");
  try {
    const { rowCount } = await query(`
      INSERT INTO ai_historical_averages (day_of_week, hour, avg_sales, avg_orders, sample_count)
      SELECT
        day_of_week, hour,
        ROUND(AVG(total_sales), 2),
        ROUND(AVG(total_orders), 2),
        COUNT(*)
      FROM ai_hourly_snapshots
      WHERE captured_at > NOW() - INTERVAL '8 weeks'
      GROUP BY day_of_week, hour
      ON CONFLICT (day_of_week, hour) DO UPDATE SET
        avg_sales = EXCLUDED.avg_sales,
        avg_orders = EXCLUDED.avg_orders,
        sample_count = EXCLUDED.sample_count,
        updated_at = NOW()
    `);
    console.log(`[Scheduler] Updated ${rowCount} historical average entries`);
  } catch (err) {
    console.error("[Scheduler] Historical average update failed:", err.message);
  }
}

// ─── Start Scheduler ──────────────────────────────────────────────────────────
export function startScheduler() {
  console.log("[Scheduler] AI Agent scheduler started");

  // Run pattern engine every 30 minutes
  cron.schedule("*/30 * * * *", async () => {
    console.log("[Scheduler] Running pattern engine (30-min cycle)...");
    try {
      const results = await runAllChecks();
      console.log(`[Scheduler] Cycle complete: ${results.triggers.length} triggers, ${results.suggestions.length} suggestions`);
    } catch (err) {
      console.error("[Scheduler] Pattern engine error:", err.message);
    }
  });

  // Capture hourly sales snapshot every hour at :05
  cron.schedule("5 * * * *", () => {
    saveHourlySalesSnapshot();
  });

  // Recalculate historical averages weekly (Sunday midnight)
  cron.schedule("0 0 * * 0", () => {
    updateHistoricalAverages();
  });

  // Run an initial check 5 seconds after server starts
  setTimeout(async () => {
    console.log("[Scheduler] Running initial pattern engine check...");
    try {
      const results = await runAllChecks();
      console.log(`[Scheduler] Initial: ${results.triggers.length} triggers, ${results.suggestions.length} suggestions`);
    } catch (err) {
      console.error("[Scheduler] Initial check error:", err.message);
    }
  }, 5000);
}
