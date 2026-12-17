/**
 * Costing rosters and posting wages to the ledger.
 *
 * A published roster is the plan for a week. Once that week is over, every
 * shift on it is costed at the staff member's rate with weekend, public
 * holiday and casual loadings applied, and the result is posted to the ledger
 * as that week's wages and superannuation. Each week is posted once, so a
 * figure corrected by hand afterwards is never overwritten.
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

const DEFAULT_LOOKBACK_DAYS = 70;

/**
 * Post wages for every completed roster week in a range that is not yet in
 * the ledger.
 * @param {{ from?: string, through?: string }} [range] `through` is today by default; a week is
 *   complete once its last day is before `through`. `from` defaults to ten weeks earlier.
 * @returns {Promise<number>} ledger entries created
 */
export async function postPayroll({ from, through = today() } = {}) {
  const weeks = await costRosteredWeeks(
    from ?? addDays(through, -DEFAULT_LOOKBACK_DAYS),
    addDays(through, -1),
  );

  const entries = [];
  for (const week of weeks) {
    const label = `week ending ${formatDate(week.weekEndDate, { day: "numeric", month: "short" })}`;
    const lines = [
      [
        "wages-ordinary",
        "ordinary",
        week.ordinaryPay,
        `Wages — ${label} (${week.shiftCount} shifts, ${week.hours} hours)`,
      ],
      ["penalty-rates", "penalty", week.penaltyPay, `Weekend, public holiday and casual loadings — ${label}`],
      ["superannuation", "super", week.superannuation, `Superannuation guarantee at 12% — ${label}`],
    ];
    for (const [subcategory, key, amount, description] of lines) {
      if (amount > 0) {
        entries.push({
          subcategory,
          amount,
          description,
          date: week.weekEndDate,
          ref: `${week.weekStartDate}|${key}`,
        });
      }
    }
  }
  if (!entries.length) return 0;

  const { rowCount } = await query(
    `INSERT INTO finance_entries
       (type, category, subcategory, description, amount, date, frequency, gst_included, tax_deductible, source, source_ref, active)
     SELECT 'expense', 'labour-costs', t.subcategory, t.description, t.amount, t.date, 'weekly', FALSE, TRUE, 'payroll', t.ref, TRUE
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
