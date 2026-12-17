/**
 * Background jobs.
 *
 * Every job is small, idempotent and safe to miss: if the server is off when
 * one is due, the next run picks up where it left off. All schedules are in
 * the business time zone.
 */
import cron from "node-cron";
import { runAllChecks } from "../ai/patternEngine.js";
import { config } from "../config/env.js";
import { query } from "../db/pool.js";
import { syncDemoData } from "../demo/liveSales.js";
import { refreshAlerts } from "../services/alertService.js";
import { postUnpostedSales } from "../services/ledgerService.js";
import { postPayroll } from "../services/payrollService.js";
import { sendWeeklyDigest } from "../services/reportService.js";
import { getSetting, setSetting } from "../services/settingsService.js";
import { purgeExpiredTokens } from "../services/tokenService.js";
import { businessParts, startOfWeek, today } from "../utils/dates.js";
import { isEmailConfigured } from "../utils/mailer.js";
import { logger } from "../utils/logger.js";

const STARTUP_DELAY_MS = 4000;

const tasks = [];
let startupTimer = null;

/** Wrap a job so a failure is logged and never takes the process down. */
function job(name, work) {
  return async () => {
    try {
      await work();
    } catch (err) {
      logger.error({ err, job: name }, "Scheduled job failed");
    }
  };
}

function every(expression, name, work) {
  tasks.push(
    cron.schedule(expression, job(name, work), { timezone: config.business.timezone, noOverlap: true, name }),
  );
}

/** Look for patterns worth acting on, then refresh the notification list. */
async function scanForInsights() {
  await runAllChecks();
  await refreshAlerts();
}

/** Suggestions are only useful for a day; after that they are history. */
async function expireSuggestions() {
  await query(
    "UPDATE ai_suggestions SET status = 'expired' WHERE status = 'pending' AND expires_at <= NOW()",
  );
}

/** A campaign whose end date has passed is finished, whether or not anyone closed it. */
async function completeFinishedCampaigns() {
  await query("UPDATE campaigns SET status = 'completed' WHERE status = 'active' AND end_date < $1", [
    today(),
  ]);
}

async function nightlyHousekeeping() {
  await purgeExpiredTokens();
  await completeFinishedCampaigns();
  // Safety nets: sales are normally posted as they happen, wages once each day is over.
  await postUnpostedSales();
  await postPayroll();
}

/** Send the weekly digest once, in the hour the owner chose. */
async function sendWeeklyReportIfDue() {
  const schedule = await getSetting("weeklyReport");
  if (!schedule?.enabled || !schedule.recipients?.length || !isEmailConfigured()) return;

  const now = businessParts();
  if (now.dayOfWeek !== schedule.weekday || now.hour !== schedule.hour) return;

  const week = startOfWeek(now.date);
  const state = (await getSetting("weeklyReportState")) ?? {};
  if (state.lastSentWeek === week) return;

  const result = await sendWeeklyDigest();
  await setSetting("weeklyReportState", { lastSentWeek: week, sentAt: new Date().toISOString() });
  logger.info({ sent: result.sent.length, failed: result.failed.length }, "Weekly report sent");
}

/** Start every background job. Safe to call once per process. */
export function startScheduler() {
  if (tasks.length) return;

  if (config.ai.schedulerEnabled) {
    // Every half hour across the trading day.
    every("*/30 6-18 * * *", "insight-scan", scanForInsights);
  }
  every("*/15 * * * *", "alerts", refreshAlerts);
  every("5 * * * *", "expire-suggestions", expireSuggestions);
  every("0 * * * *", "weekly-report", sendWeeklyReportIfDue);
  every("20 3 * * *", "nightly-housekeeping", nightlyHousekeeping);
  if (config.demo.liveSales) every("* * * * *", "demo-live-sales", syncDemoData);

  // Catch up shortly after boot rather than waiting for the first tick.
  startupTimer = setTimeout(
    job("startup", async () => {
      if (config.demo.liveSales) await syncDemoData();
      await expireSuggestions();
      await completeFinishedCampaigns();
      await postPayroll();
      if (config.ai.schedulerEnabled) await runAllChecks();
      await refreshAlerts();
    }),
    STARTUP_DELAY_MS,
  );
  startupTimer.unref();

  logger.info(
    { jobs: tasks.length, liveSales: config.demo.liveSales, insights: config.ai.schedulerEnabled },
    "Background jobs started",
  );
}

/** Stop every background job (used during shutdown). */
export async function stopScheduler() {
  clearTimeout(startupTimer);
  await Promise.allSettled(tasks.map((task) => task.stop()));
  tasks.length = 0;
}
