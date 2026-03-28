/**
 * Victorian Public Holidays utility
 * Source: https://www.vic.gov.au/victorian-public-holidays
 * Covers 2025, 2026, 2027
 */

// Fixed-date holidays (MM-DD format)
const FIXED_HOLIDAYS = [
  { month: 1,  day: 1,  name: "New Year's Day" },
  { month: 1,  day: 26, name: "Australia Day" },
  { month: 4,  day: 25, name: "ANZAC Day" },
  { month: 12, day: 25, name: "Christmas Day" },
  { month: 12, day: 26, name: "Boxing Day" },
];

// Variable holidays per year (pre-calculated)
const VARIABLE_HOLIDAYS = {
  2025: [
    { date: "2025-01-27", name: "Australia Day (observed)" },       // Jan 26 is Sunday, observed Mon
    { date: "2025-03-10", name: "Labour Day (VIC)" },               // 2nd Monday March
    { date: "2025-04-18", name: "Good Friday" },
    { date: "2025-04-19", name: "Easter Saturday" },
    { date: "2025-04-20", name: "Easter Sunday" },
    { date: "2025-04-21", name: "Easter Monday" },
    { date: "2025-06-09", name: "King's Birthday (VIC)" },         // 2nd Monday June
    { date: "2025-09-26", name: "AFL Grand Final Friday (VIC)" },  // Estimated
    { date: "2025-11-04", name: "Melbourne Cup Day (VIC)" },       // 1st Tuesday November
  ],
  2026: [
    { date: "2026-01-26", name: "Australia Day" },
    { date: "2026-03-09", name: "Labour Day (VIC)" },              // 2nd Monday March
    { date: "2026-04-03", name: "Good Friday" },
    { date: "2026-04-04", name: "Easter Saturday" },
    { date: "2026-04-05", name: "Easter Sunday" },
    { date: "2026-04-06", name: "Easter Monday" },
    { date: "2026-06-08", name: "King's Birthday (VIC)" },        // 2nd Monday June
    { date: "2026-09-25", name: "AFL Grand Final Friday (VIC)" }, // Estimated
    { date: "2026-11-03", name: "Melbourne Cup Day (VIC)" },      // 1st Tuesday November
  ],
  2027: [
    { date: "2027-01-26", name: "Australia Day" },
    { date: "2027-03-08", name: "Labour Day (VIC)" },             // 2nd Monday March
    { date: "2027-03-26", name: "Good Friday" },
    { date: "2027-03-27", name: "Easter Saturday" },
    { date: "2027-03-28", name: "Easter Sunday" },
    { date: "2027-03-29", name: "Easter Monday" },
    { date: "2027-06-14", name: "King's Birthday (VIC)" },       // 2nd Monday June
    { date: "2027-10-01", name: "AFL Grand Final Friday (VIC)" }, // Estimated
    { date: "2027-11-02", name: "Melbourne Cup Day (VIC)" },     // 1st Tuesday November
  ],
};

/**
 * Returns all VIC public holidays for a given year.
 * @param {number} year
 * @returns {Array<{ date: string, name: string }>}
 */
export function getVicHolidays(year) {
  const holidays = [];

  // Add fixed holidays (handle observed substitutions simply)
  for (const h of FIXED_HOLIDAYS) {
    const d = new Date(year, h.month - 1, h.day);
    // If falls on Sunday, observed Monday
    if (d.getDay() === 0) {
      const observed = new Date(year, h.month - 1, h.day + 1);
      holidays.push({
        date: toISO(observed),
        name: `${h.name} (observed)`,
        observed: true,
      });
    } else {
      holidays.push({ date: toISO(d), name: h.name, observed: false });
    }
  }

  // Add variable holidays for the year
  const variable = VARIABLE_HOLIDAYS[year] || [];
  for (const h of variable) {
    // Avoid duplicates (e.g., observed Jan 27 vs fixed Jan 26)
    if (!holidays.find((x) => x.date === h.date)) {
      holidays.push({ date: h.date, name: h.name, observed: false });
    }
  }

  return holidays.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Returns upcoming VIC public holidays from today.
 * @param {number} [limit=10] - max holidays to return
 * @returns {Array<{ date: string, name: string, daysAway: number }>}
 */
export function getUpcomingHolidays(limit = 10) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const currentYear = today.getFullYear();

  const holidays = [
    ...getVicHolidays(currentYear),
    ...getVicHolidays(currentYear + 1),
  ];

  return holidays
    .filter((h) => new Date(h.date) >= today)
    .slice(0, limit)
    .map((h) => {
      const diff = Math.round(
        (new Date(h.date) - today) / (1000 * 60 * 60 * 24)
      );
      return { ...h, daysAway: diff };
    });
}

/**
 * Checks whether a given date string (YYYY-MM-DD) is a VIC public holiday.
 * @param {string} dateStr - ISO date string "YYYY-MM-DD"
 * @returns {{ isHoliday: boolean, name?: string }}
 */
export function isPublicHoliday(dateStr) {
  const year = parseInt(dateStr.slice(0, 4), 10);
  const holidays = getVicHolidays(year);
  const match = holidays.find((h) => h.date === dateStr);
  return match
    ? { isHoliday: true, name: match.name }
    : { isHoliday: false };
}

/** @param {Date} d */
function toISO(d) {
  return d.toISOString().slice(0, 10);
}
