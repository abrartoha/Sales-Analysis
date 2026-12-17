/**
 * Calendar-date helpers.
 *
 * A cafe's "today" is a wall-clock day in the business time zone, not a UTC
 * day. Deriving dates with `toISOString()` silently shifts them for anyone east
 * or west of Greenwich (in Melbourne it reports yesterday until late morning),
 * so every date in the API is a plain `YYYY-MM-DD` string produced here.
 *
 * Calendar arithmetic is done on UTC-noon anchors, which sidesteps daylight
 * saving transitions entirely.
 */
import { config } from "../config/env.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

const partsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: config.business.timezone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
  weekday: "short",
});

const WEEKDAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** True for a well-formed, real calendar date string. */
export function isDateString(value) {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const anchor = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(anchor.getTime()) && anchor.toISOString().slice(0, 10) === value;
}

/**
 * Break an instant into business-local calendar fields.
 * @param {Date} [instant]
 * @returns {{ date: string, hour: number, minute: number, dayOfWeek: number }}
 */
export function businessParts(instant = new Date()) {
  const fields = Object.fromEntries(
    partsFormatter.formatToParts(instant).map((part) => [part.type, part.value]),
  );
  return {
    date: `${fields.year}-${fields.month}-${fields.day}`,
    hour: Number(fields.hour),
    minute: Number(fields.minute),
    dayOfWeek: WEEKDAY_INDEX[fields.weekday],
  };
}

/** Today's date in the business time zone, as `YYYY-MM-DD`. */
export function today(instant = new Date()) {
  return businessParts(instant).date;
}

function anchor(dateString) {
  return new Date(`${dateString}T12:00:00Z`);
}

function fromAnchor(date) {
  return date.toISOString().slice(0, 10);
}

/** Add (or subtract) whole days. */
export function addDays(dateString, days) {
  return fromAnchor(new Date(anchor(dateString).getTime() + days * DAY_MS));
}

/** Add (or subtract) whole months, clamping to the end of shorter months. */
export function addMonths(dateString, months) {
  const [year, month, day] = dateString.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1, 12));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0, 12)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return fromAnchor(target);
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function diffDays(from, to) {
  return Math.round((anchor(to).getTime() - anchor(from).getTime()) / DAY_MS);
}

/** 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(dateString) {
  return anchor(dateString).getUTCDay();
}

/** Monday of the ISO week containing the date. */
export function startOfWeek(dateString) {
  const dow = dayOfWeek(dateString);
  return addDays(dateString, dow === 0 ? -6 : 1 - dow);
}

export function endOfWeek(dateString) {
  return addDays(startOfWeek(dateString), 6);
}

export function startOfMonth(dateString) {
  return `${dateString.slice(0, 7)}-01`;
}

export function endOfMonth(dateString) {
  return addDays(addMonths(startOfMonth(dateString), 1), -1);
}

export function startOfQuarter(dateString) {
  const [year, month] = dateString.split("-").map(Number);
  const quarterMonth = Math.floor((month - 1) / 3) * 3 + 1;
  return `${year}-${String(quarterMonth).padStart(2, "0")}-01`;
}

export function startOfYear(dateString) {
  return `${dateString.slice(0, 4)}-01-01`;
}

/** Every date from `from` to `to`, inclusive. */
export function eachDay(from, to) {
  const days = [];
  for (let cursor = from; cursor <= to; cursor = addDays(cursor, 1)) days.push(cursor);
  return days;
}

/**
 * Format a date string for people, without going through the server's zone.
 * @param {string} dateString
 * @param {Intl.DateTimeFormatOptions} options
 */
export function formatDate(dateString, options = { day: "numeric", month: "short", year: "numeric" }) {
  return new Intl.DateTimeFormat("en-AU", { ...options, timeZone: "UTC" }).format(anchor(dateString));
}

/** Short weekday name ("Mon") for a date string. */
export function weekdayShort(dateString) {
  return formatDate(dateString, { weekday: "short" });
}

/**
 * The UTC instant at which a business-local wall-clock time occurs.
 * Used when synthesising order timestamps for a given trading day.
 */
export function businessDateTimeToInstant(dateString, hour = 0, minute = 0, second = 0) {
  const [year, month, day] = dateString.split("-").map(Number);
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);
  // Work out the zone's offset at that moment and correct for it (twice, to
  // settle correctly on either side of a daylight-saving change).
  let instant = guess;
  for (let i = 0; i < 2; i += 1) {
    const local = businessParts(new Date(instant));
    const [ly, lm, ld] = local.date.split("-").map(Number);
    const asUtc = Date.UTC(ly, lm - 1, ld, local.hour, local.minute, second);
    instant -= asUtc - guess;
  }
  return new Date(instant);
}

/** Named reporting periods understood by `resolvePeriod`. */
export const PERIODS = Object.freeze([
  "today",
  "yesterday",
  "this_week",
  "last_week",
  "this_month",
  "last_month",
  "last_7_days",
  "last_30_days",
  "last_90_days",
  "this_quarter",
  "this_year",
  "last_12_months",
]);

/**
 * Resolve a named reporting period into an inclusive date range.
 * @param {string} period
 * @param {{ from?: string, to?: string, reference?: string }} [options]
 * @returns {{ from: string, to: string }}
 */
export function resolvePeriod(period, { from, to, reference = today() } = {}) {
  switch (period) {
    case "today":
      return { from: reference, to: reference };
    case "yesterday": {
      const day = addDays(reference, -1);
      return { from: day, to: day };
    }
    case "this_week":
      return { from: startOfWeek(reference), to: reference };
    case "last_week": {
      const monday = addDays(startOfWeek(reference), -7);
      return { from: monday, to: addDays(monday, 6) };
    }
    case "this_month":
      return { from: startOfMonth(reference), to: reference };
    case "last_month": {
      const start = addMonths(startOfMonth(reference), -1);
      return { from: start, to: endOfMonth(start) };
    }
    case "last_7_days":
      return { from: addDays(reference, -6), to: reference };
    case "last_30_days":
      return { from: addDays(reference, -29), to: reference };
    case "last_90_days":
      return { from: addDays(reference, -89), to: reference };
    case "this_quarter":
      return { from: startOfQuarter(reference), to: reference };
    case "this_year":
      return { from: startOfYear(reference), to: reference };
    case "last_12_months":
      return { from: addMonths(startOfMonth(reference), -11), to: reference };
    case "custom":
      return {
        from: isDateString(from) ? from : reference,
        to: isDateString(to) ? to : reference,
      };
    default:
      return { from: reference, to: reference };
  }
}

/**
 * The period a range should be compared against, like for like.
 *
 *  - Whole calendar months compare with the same number of months before them.
 *  - Ranges of about a year compare with the same dates a year earlier.
 *  - Anything else moves back by whole weeks, so the same weekdays line up.
 *    A cafe's Saturday looks nothing like its Monday; comparing a Saturday
 *    with the day before would always report a "rise".
 *
 * @param {{ from: string, to: string }} range
 * @returns {{ from: string, to: string }}
 */
export function previousRange({ from, to }) {
  const length = diffDays(from, to) + 1;

  if (from === startOfMonth(from) && to === endOfMonth(to)) {
    const months =
      (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
      Number(to.slice(5, 7)) -
      Number(from.slice(5, 7)) +
      1;
    return { from: addMonths(from, -months), to: endOfMonth(addMonths(startOfMonth(to), -months)) };
  }
  if (length >= 300) return { from: addMonths(from, -12), to: addMonths(to, -12) };

  const shift = Math.ceil(length / 7) * 7;
  return { from: addDays(from, -shift), to: addDays(to, -shift) };
}

/** Hour of day (0–23) as a short label, e.g. 7 → "7 AM". */
export function hourLabel(hour) {
  if (hour === 0) return "12 AM";
  if (hour === 12) return "12 PM";
  return hour < 12 ? `${hour} AM` : `${hour - 12} PM`;
}
