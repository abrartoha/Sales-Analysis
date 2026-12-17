/**
 * Live sales simulator.
 *
 * In a database that holds the demonstration dataset, this plays the part of
 * the tills: each time it runs it releases the orders the sales model has for
 * the time elapsed since the last run, and does the bookkeeping a real
 * business would have done in the meantime (new loyalty members, next week's
 * roster, supplier invoices, payroll and overheads). If the server has been
 * off for a week, the first run catches the whole week up.
 *
 * It does nothing at all unless the database was seeded with demo data, so
 * it can never write invented sales into a real business's records.
 */
import { getSetting, setSetting } from "../services/settingsService.js";
import { addDays, diffDays, today as businessToday } from "../utils/dates.js";
import { logger } from "../utils/logger.js";
import {
  DEMO_STATE_KEY,
  syncCampaigns,
  syncLedger,
  syncMembers,
  syncOrders,
  syncRosters,
  syncSupplierInvoices,
} from "./generators.js";

/** Suppliers are paid up to this long after an invoice is raised. */
const INVOICE_SETTLEMENT_WINDOW_DAYS = 45;

let running = false;

/**
 * Bring the demo dataset up to the present moment.
 * @param {Date} [now]
 * @returns {Promise<null | { orders: number, revenue: number, daysCaughtUp: number }>} null when this is not a
 *   demo database or a run is already in progress
 */
export async function syncDemoData(now = new Date()) {
  if (running) return null;
  running = true;
  try {
    const state = await getSetting(DEMO_STATE_KEY);
    if (!state?.enabled) return null;

    const today = businessToday(now);
    const since = state.syncedThrough && state.syncedThrough <= today ? state.syncedThrough : today;
    const daysCaughtUp = diffDays(since, today);

    await syncMembers(today, addDays(since, -1));
    if (daysCaughtUp > 0) await syncCampaigns(since, today);
    const sales = await syncOrders({ from: since, to: today, until: now });

    if (daysCaughtUp > 0) {
      await syncRosters(since, today);
      await syncSupplierInvoices(addDays(since, -INVOICE_SETTLEMENT_WINDOW_DAYS), today);
      await syncLedger(since, today);
      await setSetting(DEMO_STATE_KEY, { ...state, syncedThrough: today });
      logger.info({ days: daysCaughtUp, orders: sales.orders }, "Demo data caught up to today");
    } else if (sales.orders) {
      logger.debug({ orders: sales.orders, revenue: sales.revenue }, "Demo sales recorded");
    }
    return { orders: sales.orders, revenue: sales.revenue, daysCaughtUp };
  } finally {
    running = false;
  }
}
