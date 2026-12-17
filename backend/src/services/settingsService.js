import { query } from "../db/pool.js";

/** Defaults for every key in the `settings` table. */
export const DEFAULT_SETTINGS = Object.freeze({
  surcharges: { enabled: true, weekendRate: 10, publicHolidayRate: 15, disclosedOnMenu: true },
  deliveryPlatforms: [
    { id: "uber-eats", name: "Uber Eats", commissionRate: 30, enabled: true },
    { id: "doordash", name: "DoorDash", commissionRate: 30, enabled: true },
    { id: "menulog", name: "Menulog", commissionRate: 35, enabled: true },
  ],
  weeklyReport: { enabled: false, recipients: [], weekday: 1, hour: 7 },
});

/**
 * Read a setting, falling back to its default when it has never been saved.
 * @template T
 * @param {keyof typeof DEFAULT_SETTINGS} key
 * @returns {Promise<T>}
 */
export async function getSetting(key) {
  const { rows } = await query("SELECT value FROM settings WHERE key = $1", [key]);
  return rows.length ? rows[0].value : structuredClone(DEFAULT_SETTINGS[key]);
}

export async function setSetting(key, value) {
  await query(
    `INSERT INTO settings (key, value) VALUES ($1, $2::jsonb)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, JSON.stringify(value)],
  );
  return value;
}
