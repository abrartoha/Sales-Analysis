/**
 * Rosters: one per branch per week, each a set of shifts.
 *
 * A roster is a draft while it is being built, `published` once staff can see
 * it in their portal, and `sent` once it has also been emailed to them.
 */
import { query } from "../db/pool.js";
import { addDays, dayOfWeek, eachDay } from "../utils/dates.js";
import { isPublicHoliday } from "../utils/holidays.js";
import { round2 } from "../utils/money.js";
import { calculateShiftPay } from "../utils/penaltyRates.js";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const LEAVE_REASONS = {
  "annual-leave": "Annual leave",
  "sick-leave": "Sick leave",
  personal: "Personal leave",
  other: "Leave",
};

const hhmm = (time) => (typeof time === "string" ? time.slice(0, 5) : time);

export function mapShift(row) {
  return {
    id: row.id,
    staffId: row.staff_id,
    staffName: row.staff_name,
    date: row.date,
    startTime: hhmm(row.start_time),
    endTime: hhmm(row.end_time),
    breakMinutes: row.break_minutes,
    isPublicHoliday: row.is_public_holiday,
    holidayName: row.holiday_name,
    note: row.note,
  };
}

export function mapRoster(row) {
  return {
    id: row.id,
    weekStartDate: row.week_start_date,
    weekEndDate: row.week_end_date,
    branch: row.branch,
    status: row.status,
    note: row.note,
    sentAt: row.sent_at,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Everyone who can be paid for a shift, keyed by id. Former staff are included so old rosters still cost correctly. */
export async function staffIndex() {
  const { rows } = await query(
    "SELECT id, name, email, role, employment_type, base_hourly_rate, branch, active FROM staff",
  );
  return new Map(rows.map((row) => [row.id, row]));
}

export async function shiftsOf(rosterId) {
  const { rows } = await query(
    "SELECT * FROM roster_shifts WHERE roster_id = $1 ORDER BY date, start_time, staff_name",
    [rosterId],
  );
  return rows.map(mapShift);
}

function payFor(shift, member) {
  return calculateShiftPay({
    date: shift.date,
    startTime: shift.startTime,
    endTime: shift.endTime,
    breakMinutes: shift.breakMinutes ?? 0,
    baseHourlyRate: member.base_hourly_rate,
    employmentType: member.employment_type,
  });
}

/** Attach the pay breakdown to each shift. */
export function withPay(shifts, staff) {
  return shifts.map((shift) => {
    const member = staff.get(shift.staffId);
    return { ...shift, pay: member ? payFor(shift, member) : null };
  });
}

/** Wage cost of a set of shifts, in total and per person. */
export function paySummary(shifts, staff) {
  const totals = { hours: 0, gross: 0, ordinary: 0, penalty: 0 };
  const byStaff = new Map();

  for (const shift of shifts) {
    const member = staff.get(shift.staffId);
    if (!member) continue;
    const pay = payFor(shift, member);
    totals.hours += pay.hoursWorked;
    totals.gross += pay.grossPay;
    totals.ordinary += pay.ordinaryPay;
    totals.penalty += pay.penaltyPay;

    if (!byStaff.has(member.id)) {
      byStaff.set(member.id, {
        staffId: member.id,
        name: member.name,
        role: member.role,
        employmentType: member.employment_type,
        baseHourlyRate: member.base_hourly_rate,
        hours: 0,
        grossPay: 0,
        shifts: 0,
      });
    }
    const line = byStaff.get(member.id);
    line.hours += pay.hoursWorked;
    line.grossPay += pay.grossPay;
    line.shifts += 1;
  }

  return {
    totalShifts: shifts.length,
    totalHours: round2(totals.hours),
    totalGross: round2(totals.gross),
    totalOrdinaryPay: round2(totals.ordinary),
    totalPenaltyPay: round2(totals.penalty),
    byStaff: [...byStaff.values()]
      .map((line) => ({ ...line, hours: round2(line.hours), grossPay: round2(line.grossPay) }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/** How strongly each kind of note should stand out; the strongest one for a day is shown. */
const PRIORITY = { leave: 5, "leave-requested": 4, unavailable: 3, preferred: 2, "extra-shifts": 1 };

/**
 * What staff have told the business about a week: approved and requested
 * leave, offers to work extra, and their answers to that week's availability
 * request.
 *
 * @param {string} weekStart Monday, `YYYY-MM-DD`
 * @returns {Promise<Record<string, Record<string, { kind: string, label: string }>>>} by staff id, then date
 */
export async function availabilityForWeek(weekStart) {
  const weekEnd = addDays(weekStart, 6);
  const result = {};
  const note = (staffId, date, kind, label) => {
    const days = (result[staffId] ??= {});
    if (!days[date] || PRIORITY[kind] > PRIORITY[days[date].kind]) days[date] = { kind, label };
  };

  const [submissions, weeklyForms] = await Promise.all([
    query(
      `SELECT staff_id, type, status, reason, date_from, date_to FROM availability_submissions
       WHERE status IN ('approved', 'pending') AND date_from <= $2 AND date_to >= $1`,
      [weekStart, weekEnd],
    ),
    query(
      "SELECT staff_id, availability FROM availability_requests WHERE requested_week = $1 AND status = 'submitted'",
      [weekStart],
    ),
  ]);

  for (const row of submissions.rows) {
    const from = row.date_from > weekStart ? row.date_from : weekStart;
    const to = row.date_to < weekEnd ? row.date_to : weekEnd;
    for (const date of eachDay(from, to)) {
      if (row.type === "available") {
        note(row.staff_id, date, "extra-shifts", "Available for extra shifts");
      } else if (row.status === "approved") {
        note(row.staff_id, date, "leave", LEAVE_REASONS[row.reason] ?? "Leave");
      } else {
        note(row.staff_id, date, "leave-requested", "Leave requested");
      }
    }
  }

  for (const row of weeklyForms.rows) {
    for (const date of eachDay(weekStart, weekEnd)) {
      const answer = row.availability?.[WEEKDAYS[dayOfWeek(date)]];
      if (!answer) continue;
      if (!answer.available) {
        note(row.staff_id, date, "unavailable", "Not available");
      } else if (answer.preferredStart && answer.preferredEnd) {
        note(row.staff_id, date, "preferred", `Prefers ${answer.preferredStart}–${answer.preferredEnd}`);
      }
    }
  }
  return result;
}

/**
 * Start a new roster from another week's shifts, moved to the new dates.
 * Former staff, and anyone on approved leave that day, are left off.
 *
 * @param {import("pg").PoolClient} client
 * @param {{ id: string, week_start_date: string }} source
 * @param {{ id: string, week_start_date: string }} target
 * @returns {Promise<number>} shifts copied
 */
export async function copyShifts(client, source, target) {
  const offsetDays = Math.round(
    (Date.parse(`${target.week_start_date}T00:00:00Z`) - Date.parse(`${source.week_start_date}T00:00:00Z`)) /
      86_400_000,
  );
  const { rows } = await client.query(
    `SELECT rs.staff_id, s.name AS staff_name, rs.date, rs.start_time, rs.end_time, rs.break_minutes, rs.note
     FROM roster_shifts rs JOIN staff s ON s.id = rs.staff_id AND s.active
     WHERE rs.roster_id = $1`,
    [source.id],
  );
  if (!rows.length) return 0;

  const moved = rows.map((row) => ({ ...row, date: addDays(row.date, offsetDays) }));
  const { rows: leave } = await client.query(
    `SELECT staff_id, date_from, date_to FROM availability_submissions
     WHERE type = 'unavailable' AND status = 'approved' AND date_from <= $2 AND date_to >= $1`,
    [target.week_start_date, addDays(target.week_start_date, 6)],
  );
  const onLeave = (shift) =>
    leave.some(
      (entry) =>
        entry.staff_id === shift.staff_id && entry.date_from <= shift.date && entry.date_to >= shift.date,
    );
  const shifts = moved.filter((shift) => !onLeave(shift));
  if (!shifts.length) return 0;

  await client.query(
    `INSERT INTO roster_shifts (roster_id, staff_id, staff_name, date, start_time, end_time, break_minutes,
                                is_public_holiday, holiday_name, note)
     SELECT $1, t.staff_id, t.staff_name, t.date, t.start_time, t.end_time, t.break_minutes,
            t.holiday_name IS NOT NULL, t.holiday_name, t.note
     FROM UNNEST($2::uuid[], $3::text[], $4::date[], $5::time[], $6::time[], $7::int[], $8::text[], $9::text[])
       AS t(staff_id, staff_name, date, start_time, end_time, break_minutes, holiday_name, note)`,
    [
      target.id,
      shifts.map((shift) => shift.staff_id),
      shifts.map((shift) => shift.staff_name),
      shifts.map((shift) => shift.date),
      shifts.map((shift) => shift.start_time),
      shifts.map((shift) => shift.end_time),
      shifts.map((shift) => shift.break_minutes),
      shifts.map((shift) => isPublicHoliday(shift.date).name ?? null),
      shifts.map((shift) => shift.note),
    ],
  );
  return shifts.length;
}
