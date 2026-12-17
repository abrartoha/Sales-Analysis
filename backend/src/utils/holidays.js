/**
 * Victorian public holidays, computed for any year.
 *
 * Fixed-date holidays follow Victoria's substitution rules, and movable ones
 * (Easter, Labour Day, King's Birthday, Melbourne Cup) are derived from the
 * calendar. The Friday before the AFL Grand Final is gazetted each year, so
 * known dates are listed and later years fall back to the last Friday of
 * September until the date is announced.
 *
 * Reference: https://business.vic.gov.au/business-information/public-holidays
 */
import { addDays, dayOfWeek, diffDays, today } from "./dates.js";

/** Gazetted "Friday before the AFL Grand Final" dates. */
const GRAND_FINAL_FRIDAY = {
  2024: "2024-09-27",
  2025: "2025-09-26",
  2026: "2026-09-25",
};

const pad = (value) => String(value).padStart(2, "0");
const iso = (year, month, day) => `${year}-${pad(month)}-${pad(day)}`;

/** The nth given weekday (0 = Sunday) of a month, e.g. the 2nd Monday of March. */
function nthWeekday(year, month, weekday, n) {
  const first = iso(year, month, 1);
  const offset = (weekday - dayOfWeek(first) + 7) % 7;
  return addDays(first, offset + (n - 1) * 7);
}

function lastWeekday(year, month, weekday) {
  const firstOfNext = month === 12 ? iso(year + 1, 1, 1) : iso(year, month + 1, 1);
  const last = addDays(firstOfNext, -1);
  return addDays(last, -((dayOfWeek(last) - weekday + 7) % 7));
}

/** Easter Sunday by the anonymous Gregorian (Meeus/Jones/Butcher) algorithm. */
export function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(year, month, day);
}

const cache = new Map();

/**
 * All Victorian public holidays in a year, in date order.
 * @param {number} year
 * @returns {Array<{ date: string, name: string, observed: boolean }>}
 */
export function getVicHolidays(year) {
  if (cache.has(year)) return cache.get(year);

  const holidays = [];
  const add = (date, name, observed = false) => holidays.push({ date, name, observed });

  // New Year's Day, plus an additional Monday when it falls on a weekend.
  const newYear = iso(year, 1, 1);
  add(newYear, "New Year's Day");
  if (dayOfWeek(newYear) === 6) add(addDays(newYear, 2), "New Year's Day (additional)", true);
  if (dayOfWeek(newYear) === 0) add(addDays(newYear, 1), "New Year's Day (additional)", true);

  // Australia Day moves to the Monday when it falls on a weekend.
  const australiaDay = iso(year, 1, 26);
  if (dayOfWeek(australiaDay) === 6) add(addDays(australiaDay, 2), "Australia Day (observed)", true);
  else if (dayOfWeek(australiaDay) === 0) add(addDays(australiaDay, 1), "Australia Day (observed)", true);
  else add(australiaDay, "Australia Day");

  add(nthWeekday(year, 3, 1, 2), "Labour Day");

  const easter = easterSunday(year);
  add(addDays(easter, -2), "Good Friday");
  add(addDays(easter, -1), "Saturday before Easter Sunday");
  add(easter, "Easter Sunday");
  add(addDays(easter, 1), "Easter Monday");

  // ANZAC Day is not substituted in Victoria.
  add(iso(year, 4, 25), "ANZAC Day");

  add(nthWeekday(year, 6, 1, 2), "King's Birthday");
  add(GRAND_FINAL_FRIDAY[year] ?? lastWeekday(year, 9, 5), "Friday before the AFL Grand Final");
  add(nthWeekday(year, 11, 2, 1), "Melbourne Cup Day");

  // Christmas and Boxing Day each gain a weekday when they land on a weekend.
  const christmas = iso(year, 12, 25);
  const boxingDay = iso(year, 12, 26);
  add(christmas, "Christmas Day");
  add(boxingDay, "Boxing Day");
  const christmasDow = dayOfWeek(christmas);
  if (christmasDow === 6) {
    add(iso(year, 12, 27), "Christmas Day (additional)", true);
    add(iso(year, 12, 28), "Boxing Day (additional)", true);
  } else if (christmasDow === 0) {
    add(iso(year, 12, 27), "Christmas Day (additional)", true);
  } else if (christmasDow === 5) {
    add(iso(year, 12, 28), "Boxing Day (additional)", true);
  }

  // ANZAC Day can coincide with an Easter holiday; keep one entry per date.
  const byDate = new Map();
  for (const holiday of holidays) if (!byDate.has(holiday.date)) byDate.set(holiday.date, holiday);
  const result = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));

  cache.set(year, result);
  return result;
}

/**
 * Is the given date a Victorian public holiday?
 * @param {string} dateStr `YYYY-MM-DD`
 * @returns {{ isHoliday: boolean, name?: string }}
 */
export function isPublicHoliday(dateStr) {
  const match = getVicHolidays(Number(dateStr.slice(0, 4))).find((holiday) => holiday.date === dateStr);
  return match ? { isHoliday: true, name: match.name } : { isHoliday: false };
}

/**
 * The next public holidays on or after a date.
 * @param {number} [limit]
 * @param {string} [from] `YYYY-MM-DD`, defaults to today in the business time zone
 * @returns {Array<{ date: string, name: string, observed: boolean, daysAway: number }>}
 */
export function getUpcomingHolidays(limit = 10, from = today()) {
  const year = Number(from.slice(0, 4));
  return [...getVicHolidays(year), ...getVicHolidays(year + 1)]
    .filter((holiday) => holiday.date >= from)
    .slice(0, limit)
    .map((holiday) => ({ ...holiday, daysAway: diffDays(from, holiday.date) }));
}
