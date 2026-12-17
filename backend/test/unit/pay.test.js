import "../helpers/env.js";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

const pay = await import("../../src/utils/penaltyRates.js");

describe("award pay", () => {
  it("classifies each kind of day", () => {
    assert.equal(pay.getDayType("2026-12-17"), "weekday");
    assert.equal(pay.getDayType("2026-12-19"), "saturday");
    assert.equal(pay.getDayType("2026-12-20"), "sunday");
    // A public holiday outranks the weekday it falls on.
    assert.equal(pay.getDayType("2026-12-25"), "holiday");
  });

  it("takes an unpaid break out of the hours", () => {
    assert.equal(pay.calcHoursWorked("06:30", "14:30", 30), 7.5);
    assert.equal(pay.calcHoursWorked("09:00", "09:00"), 0);
    // A finish before the start is a data error, not negative pay.
    assert.equal(pay.calcHoursWorked("14:00", "09:00"), 0);
  });

  it("pays a permanent employee time and a half on Sunday", () => {
    const shift = pay.calculateShiftPay({
      date: "2026-12-20",
      startTime: "07:00",
      endTime: "15:00",
      breakMinutes: 30,
      baseHourlyRate: 30,
      employmentType: "part-time",
    });
    assert.equal(shift.hoursWorked, 7.5);
    assert.equal(shift.multiplier, 1.5);
    assert.equal(shift.ordinaryPay, 225);
    assert.equal(shift.penaltyPay, 112.5);
    assert.equal(shift.grossPay, 337.5);
  });

  it("includes the casual loading on an ordinary weekday", () => {
    const shift = pay.calculateShiftPay({
      date: "2026-12-17",
      startTime: "08:00",
      endTime: "12:00",
      baseHourlyRate: 26.44,
      employmentType: "casual",
    });
    assert.equal(shift.multiplier, 1.25);
    assert.equal(shift.grossPay, 132.2);
    assert.equal(shift.isPublicHoliday, false);
  });

  it("names the holiday on a public holiday shift", () => {
    const shift = pay.calculateShiftPay({
      date: "2026-12-25",
      startTime: "08:00",
      endTime: "12:00",
      baseHourlyRate: 30,
      employmentType: "full-time",
    });
    assert.equal(shift.dayType, "holiday");
    assert.equal(shift.multiplier, 2.25);
    assert.equal(shift.holidayName, "Christmas Day");
    assert.equal(shift.grossPay, 270);
  });

  it("never pays an award classification below the national minimum wage, except the introductory level", () => {
    for (const [level, rate] of Object.entries(pay.MINIMUM_HOURLY_RATES)) {
      if (level === "introductory") continue;
      assert.ok(rate >= pay.NATIONAL_MINIMUM_WAGE, `${level} is below the minimum wage`);
    }
  });
});
