/**
 * Australian Fair Work Penalty Rate Calculator
 * Based on: Restaurant Industry Award 2020 (MA000119)
 * Last updated: 2025 (FY2024-25 minimum wages)
 *
 * Reference: https://www.fairwork.gov.au/employment-conditions/awards/awards-summary/ma000119-summary
 */

import { isPublicHoliday } from "./holidays.js";

/**
 * Penalty rate multipliers per employment type and day type.
 * casual includes the 25% casual loading on top of base.
 */
export const PENALTY_RATES = {
  "full-time": {
    weekday:   { multiplier: 1.00, label: "Ordinary Time" },
    saturday:  { multiplier: 1.25, label: "Saturday Penalty" },
    sunday:    { multiplier: 1.50, label: "Sunday Penalty" },
    holiday:   { multiplier: 2.25, label: "Public Holiday" },
  },
  "part-time": {
    weekday:   { multiplier: 1.00, label: "Ordinary Time" },
    saturday:  { multiplier: 1.25, label: "Saturday Penalty" },
    sunday:    { multiplier: 1.50, label: "Sunday Penalty" },
    holiday:   { multiplier: 2.25, label: "Public Holiday" },
  },
  casual: {
    weekday:   { multiplier: 1.25, label: "Casual Weekday" },
    saturday:  { multiplier: 1.50, label: "Casual Saturday" },
    sunday:    { multiplier: 1.75, label: "Casual Sunday" },
    holiday:   { multiplier: 2.50, label: "Casual Public Holiday" },
  },
};

/**
 * Overtime rates (applied when working >38h/week for FT/PT, or per shift for some awards)
 */
export const OVERTIME_RATES = {
  first2Hours:  { multiplier: 1.50, label: "Overtime (first 2h)" },
  after2Hours:  { multiplier: 2.00, label: "Overtime (after 2h)" },
};

/**
 * Minimum hourly rates under Restaurant Industry Award (MA000119)
 * as of 1 July 2024 wage increase (estimated).
 * Actual rate depends on employee level and classification.
 */
export const MINIMUM_HOURLY_RATES = {
  level1: 24.73,   // Entry level (barista, kitchen hand)
  level2: 25.41,   // Level 2 (experienced)
  level3: 26.96,   // Level 3 (team leader, senior barista)
  level4: 28.12,   // Level 4 (supervisor)
  level5: 29.55,   // Level 5 (manager)
};

/**
 * Determines the day type for penalty rate purposes.
 * @param {string} dateStr - YYYY-MM-DD
 * @returns {"weekday"|"saturday"|"sunday"|"holiday"}
 */
export function getDayType(dateStr) {
  const { isHoliday } = isPublicHoliday(dateStr);
  if (isHoliday) return "holiday";

  const day = new Date(dateStr + "T12:00:00").getDay(); // 0=Sun, 6=Sat
  if (day === 6) return "saturday";
  if (day === 0) return "sunday";
  return "weekday";
}

/**
 * Returns the penalty rate info for a given date and employment type.
 * @param {string} dateStr - YYYY-MM-DD
 * @param {"full-time"|"part-time"|"casual"} employmentType
 * @returns {{ dayType: string, multiplier: number, label: string }}
 */
export function getPenaltyInfo(dateStr, employmentType) {
  const type = employmentType in PENALTY_RATES ? employmentType : "casual";
  const dayType = getDayType(dateStr);
  const rate = PENALTY_RATES[type][dayType];
  return { dayType, ...rate };
}

/**
 * Calculates hours worked between startTime and endTime, minus break.
 * @param {string} startTime - "HH:MM"
 * @param {string} endTime   - "HH:MM"
 * @param {number} breakMinutes - break duration in minutes
 * @returns {number} hours worked (decimal)
 */
export function calcHoursWorked(startTime, endTime, breakMinutes = 0) {
  const [sh, sm] = startTime.split(":").map(Number);
  const [eh, em] = endTime.split(":").map(Number);
  const totalMinutes = (eh * 60 + em) - (sh * 60 + sm) - breakMinutes;
  return Math.max(0, totalMinutes / 60);
}

/**
 * Calculates gross pay for a single shift.
 * @param {number} baseHourlyRate - employee's base hourly rate
 * @param {number} hoursWorked
 * @param {number} multiplier - penalty rate multiplier
 * @param {boolean} [applyOvertimeAfter] - hours after which overtime kicks in (default none)
 * @returns {{ grossPay: number, ordinaryPay: number, penaltyPay: number }}
 */
export function calcShiftPay(baseHourlyRate, hoursWorked, multiplier) {
  const effectiveRate = baseHourlyRate * multiplier;
  const grossPay = parseFloat((effectiveRate * hoursWorked).toFixed(2));
  const ordinaryPay = parseFloat((baseHourlyRate * hoursWorked).toFixed(2));
  const penaltyPay = parseFloat((grossPay - ordinaryPay).toFixed(2));
  return { grossPay, ordinaryPay, penaltyPay, effectiveRate };
}

/**
 * Full shift pay calculation including penalty rates.
 * @param {object} params
 * @param {string} params.date - YYYY-MM-DD
 * @param {string} params.startTime - "HH:MM"
 * @param {string} params.endTime   - "HH:MM"
 * @param {number} params.breakMinutes
 * @param {number} params.baseHourlyRate
 * @param {"full-time"|"part-time"|"casual"} params.employmentType
 * @returns {object} Full pay breakdown
 */
export function calculateShiftPay({ date, startTime, endTime, breakMinutes = 0, baseHourlyRate, employmentType }) {
  const penaltyInfo = getPenaltyInfo(date, employmentType);
  const hoursWorked = calcHoursWorked(startTime, endTime, breakMinutes);
  const { grossPay, ordinaryPay, penaltyPay, effectiveRate } = calcShiftPay(
    baseHourlyRate,
    hoursWorked,
    penaltyInfo.multiplier
  );

  const { isHoliday, name: holidayName } = isPublicHoliday(date);

  return {
    date,
    startTime,
    endTime,
    breakMinutes,
    hoursWorked: parseFloat(hoursWorked.toFixed(2)),
    baseHourlyRate,
    multiplier: penaltyInfo.multiplier,
    effectiveRate: parseFloat(effectiveRate.toFixed(2)),
    penaltyLabel: penaltyInfo.label,
    dayType: penaltyInfo.dayType,
    isPublicHoliday: isHoliday,
    holidayName: holidayName || null,
    ordinaryPay,
    penaltyPay,
    grossPay,
  };
}

/**
 * Returns a human-readable summary of all penalty rates for display in UI.
 */
export function getPenaltyRatesReference() {
  return Object.entries(PENALTY_RATES).map(([empType, rates]) => ({
    employmentType: empType,
    rates: Object.entries(rates).map(([dayType, info]) => ({
      dayType,
      ...info,
      description: getDayTypeDescription(dayType),
    })),
  }));
}

function getDayTypeDescription(dayType) {
  return {
    weekday: "Monday – Friday (ordinary hours)",
    saturday: "Saturday",
    sunday: "Sunday",
    holiday: "VIC Public Holiday",
  }[dayType] || dayType;
}
