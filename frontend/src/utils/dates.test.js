import { describe, expect, it } from "vitest";
import { addDays, diffDays, shiftHours, startOfWeek, weekDays } from "./dates";

describe("calendar arithmetic", () => {
  it("steps across month ends, year ends and leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("is not thrown by a daylight-saving change", () => {
    // Clocks go forward in Melbourne on 4 October 2026 and back on 5 April.
    expect(addDays("2026-10-03", 1)).toBe("2026-10-04");
    expect(addDays("2026-10-04", 1)).toBe("2026-10-05");
    expect(addDays("2026-04-04", 1)).toBe("2026-04-05");
    expect(diffDays("2026-10-01", "2026-10-08")).toBe(7);
  });

  it("finds the Monday of any day's week", () => {
    for (const date of weekDays("2026-12-14")) expect(startOfWeek(date)).toBe("2026-12-14");
    expect(startOfWeek("2026-12-13")).toBe("2026-12-07");
  });

  it("lists a week from Monday to Sunday", () => {
    expect(weekDays("2026-12-28")).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
  });
});

describe("shift length", () => {
  it("takes the unpaid break out", () => {
    expect(shiftHours("07:00", "15:00", 30)).toBe(7.5);
    expect(shiftHours("10:30", "15:00")).toBe(4.5);
  });

  it("is never negative", () => {
    expect(shiftHours("15:00", "07:00")).toBe(0);
  });
});
