import "../helpers/env.js";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const dates = await import("../../src/utils/dates.js");

describe("calendar arithmetic", () => {
  it("adds days across month and year ends", () => {
    assert.equal(dates.addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(dates.addDays("2024-03-01", -1), "2024-02-29");
  });

  it("clamps month arithmetic to the last day of a shorter month", () => {
    assert.equal(dates.addMonths("2026-01-31", 1), "2026-02-28");
    assert.equal(dates.addMonths("2026-03-31", -1), "2026-02-28");
  });

  it("starts the week on Monday", () => {
    assert.equal(dates.startOfWeek("2026-12-17"), "2026-12-14"); // a Thursday
    assert.equal(dates.startOfWeek("2026-12-20"), "2026-12-14"); // a Sunday
    assert.equal(dates.dayOfWeek("2026-12-20"), 0);
  });

  it("rejects strings that are not real dates", () => {
    assert.equal(dates.isDateString("2026-02-30"), false);
    assert.equal(dates.isDateString("2026-2-3"), false);
    assert.equal(dates.isDateString("2026-02-28"), true);
  });
});

describe("the business day", () => {
  it("is the Melbourne date, not the UTC date", () => {
    // 9 pm UTC on the 16th is already 8 am on the 17th in Melbourne.
    assert.equal(dates.today(new Date("2026-12-16T21:00:00Z")), "2026-12-17");
    assert.equal(dates.businessParts(new Date("2026-12-16T21:00:00Z")).hour, 8);
  });

  it("converts local wall-clock times on either side of daylight saving", () => {
    // Daylight saving (UTC+11) in December, standard time (UTC+10) in June.
    assert.equal(
      dates.businessDateTimeToInstant("2026-12-17", 8, 30).toISOString(),
      "2026-12-16T21:30:00.000Z",
    );
    assert.equal(
      dates.businessDateTimeToInstant("2026-06-17", 8, 30).toISOString(),
      "2026-06-16T22:30:00.000Z",
    );
  });
});

describe("comparison periods", () => {
  it("compares a single day with the same weekday a week earlier", () => {
    assert.deepEqual(dates.previousRange({ from: "2026-12-19", to: "2026-12-19" }), {
      from: "2026-12-12",
      to: "2026-12-12",
    });
  });

  it("moves a ten-day range back two whole weeks so weekdays line up", () => {
    assert.deepEqual(dates.previousRange({ from: "2026-12-08", to: "2026-12-17" }), {
      from: "2026-11-24",
      to: "2026-12-03",
    });
  });

  it("compares a whole month with the month before, whatever their lengths", () => {
    assert.deepEqual(dates.previousRange({ from: "2026-03-01", to: "2026-03-31" }), {
      from: "2026-02-01",
      to: "2026-02-28",
    });
  });

  it("compares a year to date with the same dates a year earlier", () => {
    assert.deepEqual(dates.previousRange({ from: "2026-01-01", to: "2026-12-17" }), {
      from: "2025-01-01",
      to: "2025-12-17",
    });
  });

  it("resolves named periods from a reference date", () => {
    assert.deepEqual(dates.resolvePeriod("this_month", { reference: "2026-12-17" }), {
      from: "2026-12-01",
      to: "2026-12-17",
    });
    assert.deepEqual(dates.resolvePeriod("last_week", { reference: "2026-12-17" }), {
      from: "2026-12-07",
      to: "2026-12-13",
    });
    assert.deepEqual(dates.resolvePeriod("last_month", { reference: "2026-03-15" }), {
      from: "2026-02-01",
      to: "2026-02-28",
    });
  });
});
