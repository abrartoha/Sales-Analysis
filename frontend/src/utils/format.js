/** Formatting helpers. Everything is Australian English and Australian dollars. */

const currency = new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" });
const wholeDollars = new Intl.NumberFormat("en-AU", {
  style: "currency",
  currency: "AUD",
  maximumFractionDigits: 0,
});
const number = new Intl.NumberFormat("en-AU");

export const formatCurrency = (value) => currency.format(Number(value) || 0);
export const formatDollars = (value) => wholeDollars.format(Number(value) || 0);
export const formatNumber = (value) => number.format(Number(value) || 0);

/** `$12.4k` style labels for chart axes. */
export function formatCompactCurrency(value) {
  const amount = Number(value) || 0;
  const sign = amount < 0 ? "-" : "";
  const size = Math.abs(amount);
  if (size >= 1_000_000) return `${sign}$${(size / 1_000_000).toFixed(1)}m`;
  if (size >= 1000) return `${sign}$${(size / 1000).toFixed(size % 1000 === 0 ? 0 : 1)}k`;
  return `${sign}$${Math.round(size)}`;
}

/** A signed percentage such as `+4.2%`; an em dash when there is nothing to compare with. */
export function formatChange(value, suffix = "%") {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `${value > 0 ? "+" : ""}${value}${suffix}`;
}

/**
 * Format a `YYYY-MM-DD` calendar date. The date is anchored at midday UTC so it
 * shows the same day in every time zone (parsing it as local midnight would
 * slip a day for anyone west of UTC).
 */
export function formatDate(dateString, options = { day: "numeric", month: "short", year: "numeric" }) {
  if (!dateString) return "—";
  const date = new Date(`${String(dateString).slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-AU", { ...options, timeZone: "UTC" }).format(date);
}

export const formatShortDate = (dateString) => formatDate(dateString, { day: "numeric", month: "short" });

/** A date range such as `1–17 Dec 2026` or `24 Nov – 7 Dec 2026`. */
export function formatRange(range) {
  if (!range?.from || !range?.to) return "";
  if (range.from === range.to) return formatDate(range.from);
  const sameMonth = range.from.slice(0, 7) === range.to.slice(0, 7);
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
  if (sameMonth) return `${Number(range.from.slice(8))}–${formatDate(range.to)}`;
  return `${formatDate(range.from, sameYear ? { day: "numeric", month: "short" } : undefined)} – ${formatDate(range.to)}`;
}

/** Format an instant (ISO timestamp) as a local date and time. */
export function formatDateTime(
  isoString,
  options = { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" },
) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  return Number.isNaN(date.getTime()) ? "—" : new Intl.DateTimeFormat("en-AU", options).format(date);
}

export const formatTime = (isoString) => formatDateTime(isoString, { hour: "numeric", minute: "2-digit" });

/** "5 minutes ago", "yesterday", "3 days ago". */
export function timeAgo(isoString) {
  const then = new Date(isoString).getTime();
  if (Number.isNaN(then)) return "";
  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 60) return "just now";
  const relative = new Intl.RelativeTimeFormat("en-AU", { numeric: "auto" });
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return relative.format(-minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (hours < 24) return relative.format(-hours, "hour");
  const days = Math.round(hours / 24);
  if (days < 30) return relative.format(-days, "day");
  return formatDate(isoString.slice(0, 10));
}

/** Today's date in the browser's own time zone, as `YYYY-MM-DD`. */
export function localToday() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const classNames = (...classes) => classes.filter(Boolean).join(" ");

/** Download rows as a CSV file. Cells that could be read as formulas are neutralised. */
export function exportToCSV(rows, filename) {
  if (!rows?.length) return;
  const headers = Object.keys(rows[0]);
  const cell = (value) => {
    let text = value === null || value === undefined ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(text) && Number.isNaN(Number(text))) text = `'${text}`;
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = [
    headers.map(cell).join(","),
    ...rows.map((row) => headers.map((header) => cell(row[header])).join(",")),
  ].join("\r\n");

  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
  link.download = `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}
