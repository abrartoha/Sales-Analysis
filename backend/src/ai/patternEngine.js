// Pattern Engine — detects business triggers using PostgreSQL + store.js data
import { query } from "../db/pool.js";
import { hourlySales, inventory, customers, products } from "../db/mockStore.js";
import { fetchWeather } from "./weather.js";
import { generateSuggestion } from "./aiBrain.js";

let lastScanAt = null;
export function getLastScanAt() { return lastScanAt; }

// Deduplication: skip if same trigger type was detected in the last 6 hours
async function recentlyTriggered(triggerType) {
  const { rows } = await query(
    "SELECT 1 FROM ai_triggers WHERE trigger_type = $1 AND detected_at > NOW() - INTERVAL '6 hours' LIMIT 1",
    [triggerType]
  );
  return rows.length > 0;
}

// Get historical average from PostgreSQL
async function getHistoricalAverage(dayOfWeek, hour) {
  const { rows } = await query(
    "SELECT avg_sales, avg_orders FROM ai_historical_averages WHERE day_of_week = $1 AND hour = $2",
    [dayOfWeek, hour]
  );
  return rows[0] || null;
}

// Save trigger to PostgreSQL, return the row
async function saveTrigger(trigger) {
  const { rows } = await query(
    `INSERT INTO ai_triggers (trigger_type, severity, title, details)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [trigger.triggerType, trigger.severity, trigger.title, JSON.stringify(trigger.details)]
  );
  return rows[0];
}

// Save suggestion to PostgreSQL, return the row
async function saveSuggestion(triggerId, aiResult) {
  const { rows } = await query(
    `INSERT INTO ai_suggestions (trigger_id, suggestion_type, title, description, action_items, reasoning, expected_impact)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [
      triggerId,
      aiResult.suggestionType,
      aiResult.title,
      aiResult.description,
      JSON.stringify(aiResult.actionItems),
      aiResult.reasoning,
      aiResult.expectedImpact,
    ]
  );
  return rows[0];
}

// ─── Check 1: Sales Drop ──────────────────────────────────────────────────────
async function checkSalesTrigger() {
  if (await recentlyTriggered("sales_drop")) return [];

  const now = new Date();
  const currentHour = now.getHours();
  const dayOfWeek = now.getDay();

  const hourMap = {
    6: "6 AM", 7: "7 AM", 8: "8 AM", 9: "9 AM", 10: "10 AM", 11: "11 AM",
    12: "12 PM", 13: "1 PM", 14: "2 PM", 15: "3 PM", 16: "4 PM", 17: "5 PM",
  };

  const timeLabel = hourMap[currentHour];
  if (!timeLabel) return [];

  const currentData = hourlySales.find((h) => h.time === timeLabel);
  if (!currentData) return [];

  const historical = await getHistoricalAverage(dayOfWeek, currentHour);
  if (!historical || Number(historical.avg_sales) === 0) return [];

  const avgSales = Number(historical.avg_sales);
  const avgOrders = Number(historical.avg_orders);
  const dropPercent = Math.round(((avgSales - currentData.sales) / avgSales) * 100);

  if (dropPercent >= 30) {
    const lowStockItems = inventory.filter((i) => i.status === "critical" || i.status === "low");
    const dormantCustomerCount = customers.filter((c) => {
      if (c.visits < 3) return false;
      const daysSince = Math.floor((Date.now() - new Date(c.lastVisit).getTime()) / (1000 * 60 * 60 * 24));
      return daysSince >= 14;
    }).length;

    return [{
      triggerType: "sales_drop",
      severity: dropPercent >= 50 ? "critical" : "high",
      title: `Sales ${dropPercent}% below average this hour`,
      details: {
        currentSales: currentData.sales,
        currentOrders: currentData.orders,
        avgSales,
        avgOrders,
        dropPercent,
        hour: timeLabel,
        lowStockItems: lowStockItems.map((i) => ({ name: i.name, stock: i.stock, unit: i.unit })),
        dormantCustomerCount,
      },
    }];
  }

  return [];
}

// ─── Check 2: Inventory Alert ─────────────────────────────────────────────────
async function checkInventoryTrigger() {
  if (await recentlyTriggered("inventory_alert")) return [];

  // Check PostgreSQL inventory_items first, fallback to store.js
  let alertItems = [];
  try {
    const { rows } = await query(
      "SELECT name, current_stock, min_stock, unit, supplier FROM inventory_items WHERE active = true AND current_stock < min_stock"
    );
    if (rows.length > 0) {
      alertItems = rows.map((r) => ({
        name: r.name,
        stock: Number(r.current_stock),
        unit: r.unit,
        minStock: Number(r.min_stock),
        supplier: r.supplier || "Unknown",
        status: Number(r.current_stock) === 0 ? "critical" : "low",
      }));
    }
  } catch {
    // Fallback to store.js static data
  }

  // Also check store.js static inventory
  const storeAlerts = inventory.filter((i) => i.stock < i.minStock || i.status === "critical");
  for (const item of storeAlerts) {
    if (!alertItems.some((a) => a.name === item.name)) {
      alertItems.push({
        name: item.name, stock: item.stock, unit: item.unit,
        minStock: item.minStock, supplier: item.supplier, status: item.status,
      });
    }
  }

  if (alertItems.length === 0) return [];

  return [{
    triggerType: "inventory_alert",
    severity: alertItems.some((i) => i.status === "critical") ? "critical" : "high",
    title: `${alertItems.length} inventory item${alertItems.length > 1 ? "s" : ""} need attention`,
    details: { items: alertItems },
  }];
}

// ─── Check 3: Dormant Customers ───────────────────────────────────────────────
async function checkCustomerTrigger() {
  const hour = new Date().getHours();
  if (hour < 8 || hour >= 10) return [];
  if (await recentlyTriggered("dormant_customer")) return [];

  const dormant = customers.filter((c) => {
    if (c.visits < 3) return false;
    const daysSince = Math.floor((Date.now() - new Date(c.lastVisit).getTime()) / (1000 * 60 * 60 * 24));
    return daysSince >= 14;
  });

  if (dormant.length === 0) return [];

  return [{
    triggerType: "dormant_customer",
    severity: dormant.length >= 5 ? "high" : "medium",
    title: `${dormant.length} loyal customer${dormant.length > 1 ? "s" : ""} haven't visited in 14+ days`,
    details: {
      count: dormant.length,
      sampleCustomers: dormant.slice(0, 5).map((c) => ({
        name: c.name, visits: c.visits, totalSpent: c.totalSpent,
        favorite: c.favorite, lastVisit: c.lastVisit,
      })),
    },
  }];
}

// ─── Check 4: Slow Period Prediction ──────────────────────────────────────────
async function checkSlowPeriodTrigger() {
  const hour = new Date().getHours();
  if (hour !== 17) return [];
  if (await recentlyTriggered("slow_period_prediction")) return [];

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowDOW = tomorrow.getDay();
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  const { rows } = await query(
    "SELECT hour, avg_sales, avg_orders FROM ai_historical_averages WHERE day_of_week = $1 AND hour BETWEEN 6 AND 17 ORDER BY hour",
    [tomorrowDOW]
  );

  if (rows.length === 0) return [];

  const tomorrowHours = rows.map((r) => ({ hour: r.hour, avgSales: Number(r.avg_sales), avgOrders: Number(r.avg_orders) }));
  const dailyMean = tomorrowHours.reduce((s, h) => s + h.avgSales, 0) / tomorrowHours.length;
  const slowHours = tomorrowHours.filter((h) => h.avgSales < dailyMean * 0.6);

  if (slowHours.length === 0) return [];

  const weather = await fetchWeather();
  let tomorrowWeather = "Unknown";
  if (weather?.tomorrow) {
    tomorrowWeather = `${weather.tomorrow.condition}, ${weather.tomorrow.minTemp}-${weather.tomorrow.maxTemp}C, ${weather.tomorrow.precipitationProbability}% rain chance`;
  }

  return [{
    triggerType: "slow_period_prediction",
    severity: "medium",
    title: `${slowHours.length} slow hour${slowHours.length > 1 ? "s" : ""} predicted for ${dayNames[tomorrowDOW]}`,
    details: { day: dayNames[tomorrowDOW], slowHours, tomorrowWeather },
  }];
}

// ─── Build Cafe Context ───────────────────────────────────────────────────────
function buildCafeContext(weather) {
  const totalSales = hourlySales.reduce((sum, h) => sum + h.sales, 0);
  const totalOrders = hourlySales.reduce((sum, h) => sum + h.orders, 0);
  const topProds = [...products].sort((a, b) => b.sold - a.sold).slice(0, 3).map((p) => p.name).join(", ");
  return { todaySales: totalSales, todayOrders: totalOrders, topProducts: topProds, weather };
}

// ─── Main Entry Point ─────────────────────────────────────────────────────────
export async function runAllChecks() {
  console.log("[PatternEngine] Running all trigger checks...");
  lastScanAt = new Date().toISOString();

  const results = { triggers: [], suggestions: [] };

  const salesTriggers = await checkSalesTrigger();
  const inventoryTriggers = await checkInventoryTrigger();
  const customerTriggers = await checkCustomerTrigger();
  const slowPeriodTriggers = await checkSlowPeriodTrigger();

  const allTriggers = [...salesTriggers, ...inventoryTriggers, ...customerTriggers, ...slowPeriodTriggers];

  if (allTriggers.length === 0) {
    console.log("[PatternEngine] No triggers detected");
    return results;
  }

  const weather = await fetchWeather();
  const cafeContext = buildCafeContext(weather);

  for (const trigger of allTriggers) {
    const stored = await saveTrigger(trigger);
    // Normalize column names for downstream use
    const normalized = {
      id: stored.id,
      triggerType: stored.trigger_type,
      severity: stored.severity,
      title: stored.title,
      details: stored.details,
      detectedAt: stored.detected_at,
    };
    results.triggers.push(normalized);

    try {
      const aiResult = await generateSuggestion({ ...normalized, cafeContext });
      if (aiResult) {
        const saved = await saveSuggestion(stored.id, aiResult);
        results.suggestions.push(saved);
        console.log(`[PatternEngine] Suggestion generated: ${saved.title}`);
      }
    } catch (err) {
      console.error(`[PatternEngine] AI suggestion failed for trigger ${stored.id}:`, err.message);
    }
  }

  console.log(`[PatternEngine] Done — ${results.triggers.length} triggers, ${results.suggestions.length} suggestions`);
  return results;
}
