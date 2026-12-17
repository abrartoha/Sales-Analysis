import { afterEach, describe, expect, it, vi } from "vitest";
import {
  exportToCSV,
  formatChange,
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatRange,
  timeAgo,
} from "./format";

describe("money", () => {
  it("is shown in Australian dollars", () => {
    expect(formatCurrency(1234.5)).toBe("$1,234.50");
    expect(formatCurrency(null)).toBe("$0.00");
    expect(formatCurrency("not a number")).toBe("$0.00");
  });

  it("is abbreviated on chart axes", () => {
    expect(formatCompactCurrency(950)).toBe("$950");
    expect(formatCompactCurrency(12_400)).toBe("$12.4k");
    expect(formatCompactCurrency(12_000)).toBe("$12k");
    expect(formatCompactCurrency(1_250_000)).toBe("$1.3m");
    expect(formatCompactCurrency(-1800)).toBe("-$1.8k");
  });

  it("shows a change with its direction, or a dash when there is nothing to compare", () => {
    expect(formatChange(4.2)).toBe("+4.2%");
    expect(formatChange(-3)).toBe("-3%");
    expect(formatChange(0)).toBe("0%");
    expect(formatChange(null)).toBe("—");
    expect(formatChange(1.5, " pts")).toBe("+1.5 pts");
  });
});

describe("dates", () => {
  it("show the calendar date they name, whatever the time zone", () => {
    // Parsed as local midnight, this date would slip to the 16th west of UTC.
    expect(formatDate("2026-12-17")).toBe("17 Dec 2026");
    expect(formatDate("2026-01-01", { weekday: "long", day: "numeric", month: "long" })).toBe(
      "Thursday 1 January",
    );
  });

  it("fall back to a dash for missing or malformed values", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("soon")).toBe("—");
  });

  it("are written as compact ranges", () => {
    expect(formatRange({ from: "2026-12-01", to: "2026-12-17" })).toBe("1–17 Dec 2026");
    expect(formatRange({ from: "2026-11-24", to: "2026-12-07" })).toBe("24 Nov – 7 Dec 2026");
    expect(formatRange({ from: "2026-12-28", to: "2027-01-03" })).toBe("28 Dec 2026 – 3 Jan 2027");
    expect(formatRange({ from: "2026-12-17", to: "2026-12-17" })).toBe("17 Dec 2026");
    expect(formatRange(null)).toBe("");
  });

  it("describe recent moments in words", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-17T03:00:00Z"));
    expect(timeAgo("2026-12-17T02:59:40Z")).toBe("just now");
    expect(timeAgo("2026-12-17T02:45:00Z")).toBe("15 minutes ago");
    expect(timeAgo("2026-12-16T03:00:00Z")).toBe("yesterday");
    expect(timeAgo("2026-12-12T03:00:00Z")).toBe("5 days ago");
    vi.useRealTimers();
  });
});

describe("CSV export", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Run an export and return the text that would have been downloaded. */
  async function exported(rows) {
    let blob = null;
    vi.stubGlobal("URL", {
      createObjectURL: (value) => ((blob = value), "blob:test"),
      revokeObjectURL: () => {},
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    exportToCSV(rows, "orders");
    expect(click).toHaveBeenCalledOnce();
    // A byte-order mark tells Excel the file is UTF-8.
    expect([...new Uint8Array(await blob.arrayBuffer()).slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    return blob.text();
  }

  it("quotes cells that contain separators, quotes or line breaks", async () => {
    const text = await exported([{ Name: 'Mia "MC" Chen', Note: "oat milk, extra hot", Total: 12.5 }]);
    expect(text).toBe('Name,Note,Total\r\n"Mia ""MC"" Chen","oat milk, extra hot",12.5');
  });

  it("stops a spreadsheet from running a cell as a formula", async () => {
    const text = await exported([
      { Customer: '=HYPERLINK("http://evil.example")', Change: -4.5, Handle: "@mia" },
    ]);
    const [, row] = text.split("\r\n");
    expect(row.startsWith(`"'=HYPERLINK`)).toBe(true);
    // A negative number is data, not a formula.
    expect(row).toContain(",-4.5,");
    expect(row.endsWith("'@mia")).toBe(true);
  });

  it("does nothing when there are no rows", () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    exportToCSV([], "empty");
    expect(click).not.toHaveBeenCalled();
  });
});
