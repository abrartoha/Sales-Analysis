import "../helpers/env.js";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const { easterSunday, getVicHolidays, isPublicHoliday } = await import("../../src/utils/holidays.js");

const holidayNames = (year) =>
  Object.fromEntries(getVicHolidays(year).map((holiday) => [holiday.date, holiday.name]));

describe("Victorian public holidays", () => {
  it("finds Easter Sunday", () => {
    assert.equal(easterSunday(2024), "2024-03-31");
    assert.equal(easterSunday(2025), "2025-04-20");
    assert.equal(easterSunday(2026), "2026-04-05");
    assert.equal(easterSunday(2027), "2027-03-28");
  });

  it("lists the fixed and moving holidays for 2026", () => {
    const names = holidayNames(2026);
    assert.equal(names["2026-01-01"], "New Year's Day");
    assert.equal(names["2026-01-26"], "Australia Day");
    assert.equal(names["2026-03-09"], "Labour Day");
    assert.equal(names["2026-04-03"], "Good Friday");
    assert.equal(names["2026-04-06"], "Easter Monday");
    assert.equal(names["2026-04-25"], "ANZAC Day");
    assert.equal(names["2026-06-08"], "King's Birthday");
    assert.equal(names["2026-09-25"], "Friday before the AFL Grand Final");
    assert.equal(names["2026-11-03"], "Melbourne Cup Day");
    assert.equal(names["2026-12-25"], "Christmas Day");
  });

  it("adds a weekday when Boxing Day falls on a Saturday", () => {
    // 26 December 2026 is a Saturday, so Monday the 28th is an additional holiday.
    assert.equal(isPublicHoliday("2026-12-26").isHoliday, true);
    assert.equal(isPublicHoliday("2026-12-28").isHoliday, true);
    assert.equal(isPublicHoliday("2026-12-29").isHoliday, false);
  });

  it("moves Australia Day to the Monday when it falls on a weekend", () => {
    // 26 January 2025 was a Sunday.
    assert.equal(isPublicHoliday("2025-01-27").name, "Australia Day (observed)");
    assert.equal(isPublicHoliday("2025-01-26").isHoliday, false);
  });

  it("returns each date once, in order", () => {
    const dates = getVicHolidays(2026).map((holiday) => holiday.date);
    assert.deepEqual(dates, [...new Set(dates)].sort());
  });
});
