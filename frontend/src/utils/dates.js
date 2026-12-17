/**
 * Calendar-date arithmetic on `YYYY-MM-DD` strings.
 *
 * Each date is anchored at midday UTC and stepped in UTC, so the result never
 * depends on the browser's time zone or lands on the wrong side of a
 * daylight-saving change.
 */
const anchor = (dateString) => new Date(`${dateString}T12:00:00Z`);

export function addDays(dateString, days) {
  const date = anchor(dateString);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The Monday of the week a date falls in. */
export function startOfWeek(dateString) {
  const daysSinceMonday = (anchor(dateString).getUTCDay() + 6) % 7;
  return addDays(dateString, -daysSinceMonday);
}

/** The seven dates of the week starting on `monday`. */
export const weekDays = (monday) => Array.from({ length: 7 }, (_, index) => addDays(monday, index));

/** Whole days from one date to another. */
export function diffDays(from, to) {
  return Math.round((anchor(to) - anchor(from)) / 86_400_000);
}

/** Decimal hours between two `HH:MM` times, less an unpaid break. */
export function shiftHours(startTime, endTime, breakMinutes = 0) {
  const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  return Math.max(0, (minutes(endTime) - minutes(startTime) - breakMinutes) / 60);
}
