import { describe, expect, it } from "vitest";
import { WEEK_DAYS, availableDays, weekFormValues, weekProblem } from "./weekAvailability";

describe("a week's availability answer", () => {
  it("starts with nothing ticked", () => {
    const values = weekFormValues(null);
    expect(Object.keys(values)).toEqual(WEEK_DAYS);
    expect(availableDays(values)).toBe(0);
    expect(values.Monday).toEqual({ available: false, preferredStart: "", preferredEnd: "", notes: "" });
  });

  it("is filled in from a stored answer, tolerating missing days and nulls", () => {
    const values = weekFormValues({
      Monday: { available: true, preferredStart: "07:00", preferredEnd: "12:00", notes: null },
      Tuesday: { available: false, preferredStart: null, preferredEnd: null, notes: null },
    });
    expect(values.Monday).toEqual({
      available: true,
      preferredStart: "07:00",
      preferredEnd: "12:00",
      notes: "",
    });
    expect(values.Sunday.available).toBe(false);
    expect(availableDays(values)).toBe(1);
  });

  it("accepts a day with no preferred hours, and a week with no days at all", () => {
    const values = weekFormValues({ Friday: { available: true } });
    expect(weekProblem(values)).toBeNull();
    expect(weekProblem(weekFormValues(null))).toBeNull();
  });

  it("wants both preferred times or neither, in the right order", () => {
    const withTimes = (preferredStart, preferredEnd) =>
      weekProblem(weekFormValues({ Wednesday: { available: true, preferredStart, preferredEnd } }));

    expect(withTimes("07:00", "")).toMatch(/Wednesday: give both/);
    expect(withTimes("", "15:00")).toMatch(/Wednesday: give both/);
    expect(withTimes("15:00", "07:00")).toMatch(/must be after the start/);
    expect(withTimes("07:00", "07:00")).toMatch(/must be after the start/);
    expect(withTimes("07:00", "15:00")).toBeNull();
  });

  it("ignores times left on a day that is not ticked", () => {
    const values = weekFormValues({
      Thursday: { available: false, preferredStart: "15:00", preferredEnd: "07:00" },
    });
    expect(weekProblem(values)).toBeNull();
  });
});
