/**
 * Costing rosters and posting wages to the ledger.
 *
 * A published roster is the plan for a week. Every shift on it is costed at
 * the staff member's rate with weekend, public holiday and casual loadings
 * applied. Once a day is over, that day's wages and superannuation are posted
 * to the ledger against the day they were worked, so labour cost accrues
 * alongside the sales it supported rather than landing in a weekly lump.
 * Each day is posted once: a figure corrected by hand afterwards is never
 * overwritten.
 */
import { query } from "../db/pool.js";
import { addDays, formatDate, today } from "../utils/dates.js";
import { round1, round2 } from "../utils/money.js";
import { calculateShiftPay } from "../utils/penaltyRates.js";

/** Superannuation guarantee, as a fraction of ordinary earnings, from 1 July 2025. */
export const SUPER_GUARANTEE_RATE = 0.12;

/**
 * Cost every shift on the published rosters that fall wholly within a date range.
 * @param {string} from first acceptable week start, `YYYY-MM-DD`
 * @param {string} to last acceptable week end
 * @returns {Promise<Array<{ weekStartDate: string, weekEndDate: string, hours: number, shiftCount: number,
 *                           ordinaryPay: number, penaltyPay: number, wages: number, superannuation: number,
 *                           totalPayroll: number }>>} one entry per week, oldest first
 */
export async function costRosteredWeeks(from, to) {
  const { rows } = await query(
    `SELECT r.week_start_date, r.week_end_date, rs.date, rs.start_time, rs.end_time, rs.break_minutes,
            s.base_hourly_rate, s.employment_type
     FROM rosters r
     JOIN roster_shifts rs ON rs.roster_id = r.id
     JOIN staff s ON s.id = rs.staff_id
     WHERE r.status IN ('published', 'sent') AND r.week_start_date >= $1 AND r.week_end_date <= $2`,
    [from, to],
  );

  const weeks = new Map();
  for (const shift of rows) {
    if (!weeks.has(shift.week_start_date)) {
      weeks.set(shift.week_start_date, {
        weekStartDate: shift.week_start_date,
        weekEndDate: shift.week_end_date,
        hours: 0,
        shiftCount: 0,
        ordinaryPay: 0,
        penaltyPay: 0,
      });
    }
    const pay = calculateShiftPay({
      date: shift.date,
      startTime: shift.start_time.slice(0, 5),
      endTime: shift.end_time.slice(0, 5),
      breakMinutes: shift.break_minutes || 0,
      baseHourlyRate: shift.base_hourly_rate,
      employmentType: shift.employment_type,
    });
    const week = weeks.get(shift.week_start_date);
    week.hours += pay.hoursWorked;
    week.shiftCount += 1;
    week.ordinaryPay += pay.ordinaryPay;
    week.penaltyPay += pay.penaltyPay;
  }

  return [...weeks.values()]
    .sort((a, b) => a.weekStartDate.localeCompare(b.weekStartDate))
    .map((week) => {
      const wages = round2(week.ordinaryPay + week.penaltyPay);
      const superannuation = round2(wages * SUPER_GUARANTEE_RATE);
      return {
        ...week,
        hours: round1(week.hours),
        ordinaryPay: round2(week.ordinaryPay),
        penaltyPay: round2(week.penaltyPay),
        wages,
        superannuation,
        totalPayroll: round2(wages + superannuation),
      };
    });
}

/**
 * Cost the shifts on published rosters, day by day.
 * @param {string} from first date, `YYYY-MM-DD`
 * @param {string} to last date
 * @returns {Promise<Array<{ date: string, hours: number, shiftCount: number, ordinaryPay: number,
 *                           penaltyPay: number, superannuation: number }>>} one entry per day worked
 */
export async function costRosteredDays(from, to) {
  const { rows } = await query(
    `SELECT rs.date, rs.start_time, rs.end_time, rs.break_minutes, s.base_hourly_rate, s.employment_type
     FROM rosters r
     JOIN roster_shifts rs ON rs.roster_id = r.id
     JOIN staff s ON s.id = rs.staff_id
     WHERE r.status IN ('published', 'sent') AND rs.date BETWEEN $1 AND $2`,
    [from, to],
  );

  const days = new Map();
  for (const shift of rows) {
    if (!days.has(shift.date)) {
      days.set(shift.date, { date: shift.date, hours: 0, shiftCount: 0, ordinaryPay: 0, penaltyPay: 0 });
    }
    const pay = calculateShiftPay({
      date: shift.date,
      startTime: shift.start_time.slice(0, 5),
      endTime: shift.end_time.slice(0, 5),
      breakMinutes: shift.break_minutes || 0,
      baseHourlyRate: shift.base_hourly_rate,
      employmentType: shift.employment_type,
    });
    const day = days.get(shift.date);
    day.hours += pay.hoursWorked;
    day.shiftCount += 1;
    day.ordinaryPay += pay.ordinaryPay;
    day.penaltyPay += pay.penaltyPay;
  }

  return [...days.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((day) => ({
      ...day,
      hours: round1(day.hours),
      ordinaryPay: round2(day.ordinaryPay),
      penaltyPay: round2(day.penaltyPay),
      superannuation: round2((day.ordinaryPay + day.penaltyPay) * SUPER_GUARANTEE_RATE),
    }));
}

const DEFAULT_LOOKBACK_DAYS = 35;

/**
 * Post wages for every finished day in a range that is not yet in the ledger.
 * @param {{ from?: string, through?: string }} [range] `through` is today by default; a day is
 *   finished once it is before `through`. `from` defaults to five weeks earlier.
 * @returns {Promise<number>} ledger entries created
 */
export async function postPayroll({ from, through = today() } = {}) {
  const days = await costRosteredDays(from ?? addDays(through, -DEFAULT_LOOKBACK_DAYS), addDays(through, -1));

  const entries = [];
  for (const day of days) {
    const label = formatDate(day.date, { weekday: "short", day: "numeric", month: "short" });
    const lines = [
      [
        "wages-ordinary",
        "ordinary",
        day.ordinaryPay,
        `Wages — ${label} (${day.shiftCount} shifts, ${day.hours} hours)`,
      ],
      ["penalty-rates", "penalty", day.penaltyPay, `Weekend, public holiday and casual loadings — ${label}`],
      ["superannuation", "super", day.superannuation, `Superannuation guarantee at 12% — ${label}`],
    ];
    for (const [subcategory, key, amount, description] of lines) {
      if (amount > 0)
        entries.push({ subcategory, amount, description, date: day.date, ref: `${day.date}|${key}` });
    }
  }
  if (!entries.length) return 0;

  const { rowCount } = await query(
    `INSERT INTO finance_entries
       (type, category, subcategory, description, amount, date, frequency, gst_included, tax_deductible, source, source_ref, active)
     SELECT 'expense', 'labour-costs', t.subcategory, t.description, t.amount, t.date, 'daily', FALSE, TRUE, 'payroll', t.ref, TRUE
     FROM UNNEST($1::text[], $2::numeric[], $3::text[], $4::date[], $5::text[])
       AS t(subcategory, amount, description, date, ref)
     ON CONFLICT (source, source_ref) WHERE source_ref IS NOT NULL DO NOTHING`,
    [
      entries.map((entry) => entry.subcategory),
      entries.map((entry) => entry.amount),
      entries.map((entry) => entry.description),
      entries.map((entry) => entry.date),
      entries.map((entry) => entry.ref),
    ],
  );
  return rowCount;
}
