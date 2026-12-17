/**
 * Shift pay under the Restaurant Industry Award 2020 (MA000119).
 *
 * Rates below are the adult minimums from the Fair Work pay guide effective
 * from the first full pay period on or after 1 July 2026. They change every
 * July, so confirm against the current pay guide before paying wages:
 * https://www.fairwork.gov.au/pay-and-wages/minimum-wages/pay-guides
 *
 * Simplifications this calculator makes, stated so nobody is surprised:
 *   - one multiplier per day type; late-night and early-morning loadings and
 *     overtime are not applied
 *   - casual Sunday uses 175%, the rate for Level 3 and above (Introductory to
 *     Level 2 casuals are entitled to 150%), so estimates err on the high side
 *   - junior rates are not modelled
 */
import { dayOfWeek } from "./dates.js";
import { isPublicHoliday } from "./holidays.js";

export const AWARD = Object.freeze({
  name: "Restaurant Industry Award 2020 (MA000119)",
  url: "https://www.fairwork.gov.au/employment-conditions/awards/awards-summary/ma000119-summary",
  effectiveFrom: "2026-07-01",
});

/** National Minimum Wage, per hour, from 1 July 2026. */
export const NATIONAL_MINIMUM_WAGE = 26.44;

/** Multipliers on the base hourly rate. Casual figures include the 25% casual loading. */
export const PENALTY_RATES = {
  "full-time": {
    weekday: { multiplier: 1.0, label: "Ordinary Time" },
    saturday: { multiplier: 1.25, label: "Saturday Penalty" },
    sunday: { multiplier: 1.5, label: "Sunday Penalty" },
    holiday: { multiplier: 2.25, label: "Public Holiday" },
  },
  "part-time": {
    weekday: { multiplier: 1.0, label: "Ordinary Time" },
    saturday: { multiplier: 1.25, label: "Saturday Penalty" },
    sunday: { multiplier: 1.5, label: "Sunday Penalty" },
    holiday: { multiplier: 2.25, label: "Public Holiday" },
  },
  casual: {
    weekday: { multiplier: 1.25, label: "Casual Weekday" },
    saturday: { multiplier: 1.5, label: "Casual Saturday" },
    sunday: { multiplier: 1.75, label: "Casual Sunday" },
    holiday: { multiplier: 2.5, label: "Casual Public Holiday" },
  },
};

/** Reference only; not applied by the calculator. */
export const OVERTIME_RATES = {
  first2Hours: { multiplier: 1.5, label: "Overtime (first 2h)" },
  after2Hours: { multiplier: 2.0, label: "Overtime (after 2h)" },
};

/** Adult full-time/part-time ordinary hourly rates by classification. */
export const MINIMUM_HOURLY_RATES = {
  introductory: 25.74,
  level1: 26.44,
  level2: 27.08,
  level3: 27.97,
  level4: 29.45,
  level5: 31.3,
  level6: 32.13,
};

/**
 * @param {string} dateStr `YYYY-MM-DD`
 * @returns {"weekday"|"saturday"|"sunday"|"holiday"}
 */
export function getDayType(dateStr) {
  if (isPublicHoliday(dateStr).isHoliday) return "holiday";
  const day = dayOfWeek(dateStr);
  if (day === 6) return "saturday";
  if (day === 0) return "sunday";
  return "weekday";
}

/**
 * @param {string} dateStr `YYYY-MM-DD`
 * @param {"full-time"|"part-time"|"casual"} employmentType
 * @returns {{ dayType: string, multiplier: number, label: string }}
 */
export function getPenaltyInfo(dateStr, employmentType) {
  const type = employmentType in PENALTY_RATES ? employmentType : "casual";
  const dayType = getDayType(dateStr);
  return { dayType, ...PENALTY_RATES[type][dayType] };
}

/**
 * Paid hours between two `HH:MM` times on the same day, less an unpaid break.
 * @returns {number} decimal hours, never negative
 */
export function calcHoursWorked(startTime, endTime, breakMinutes = 0) {
  const [startHour, startMinute] = startTime.split(":").map(Number);
  const [endHour, endMinute] = endTime.split(":").map(Number);
  const totalMinutes = endHour * 60 + endMinute - (startHour * 60 + startMinute) - breakMinutes;
  return Math.max(0, totalMinutes / 60);
}

const cents = (value) => Math.round(value * 100) / 100;

/**
 * @returns {{ grossPay: number, ordinaryPay: number, penaltyPay: number, effectiveRate: number }}
 */
export function calcShiftPay(baseHourlyRate, hoursWorked, multiplier) {
  const effectiveRate = baseHourlyRate * multiplier;
  const grossPay = cents(effectiveRate * hoursWorked);
  const ordinaryPay = cents(baseHourlyRate * hoursWorked);
  return { grossPay, ordinaryPay, penaltyPay: cents(grossPay - ordinaryPay), effectiveRate };
}

/**
 * Full pay breakdown for one rostered shift.
 * @param {{ date: string, startTime: string, endTime: string, breakMinutes?: number,
 *           baseHourlyRate: number, employmentType: "full-time"|"part-time"|"casual" }} shift
 */
export function calculateShiftPay({
  date,
  startTime,
  endTime,
  breakMinutes = 0,
  baseHourlyRate,
  employmentType,
}) {
  const penaltyInfo = getPenaltyInfo(date, employmentType);
  const hoursWorked = calcHoursWorked(startTime, endTime, breakMinutes);
  const { grossPay, ordinaryPay, penaltyPay, effectiveRate } = calcShiftPay(
    baseHourlyRate,
    hoursWorked,
    penaltyInfo.multiplier,
  );
  const holiday = isPublicHoliday(date);

  return {
    date,
    startTime,
    endTime,
    breakMinutes,
    hoursWorked: cents(hoursWorked),
    baseHourlyRate,
    multiplier: penaltyInfo.multiplier,
    effectiveRate: cents(effectiveRate),
    penaltyLabel: penaltyInfo.label,
    dayType: penaltyInfo.dayType,
    isPublicHoliday: holiday.isHoliday,
    holidayName: holiday.name ?? null,
    ordinaryPay,
    penaltyPay,
    grossPay,
  };
}

const DAY_TYPE_DESCRIPTIONS = {
  weekday: "Monday – Friday (ordinary hours)",
  saturday: "Saturday",
  sunday: "Sunday",
  holiday: "VIC Public Holiday",
};

/** Penalty rates laid out for display. */
export function getPenaltyRatesReference() {
  return Object.entries(PENALTY_RATES).map(([employmentType, rates]) => ({
    employmentType,
    rates: Object.entries(rates).map(([dayType, info]) => ({
      dayType,
      ...info,
      description: DAY_TYPE_DESCRIPTIONS[dayType] ?? dayType,
    })),
  }));
}
