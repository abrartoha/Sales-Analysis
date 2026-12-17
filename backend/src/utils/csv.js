/**
 * CSV output that is safe to open in a spreadsheet.
 *
 * Besides ordinary quoting, cells that begin with a formula trigger character
 * are prefixed with an apostrophe: without that, a customer named
 * `=HYPERLINK(...)` becomes a live formula when the export is opened.
 */
const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

export function csvCell(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let text = String(value);
  if (FORMULA_TRIGGER.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * @param {Array<Record<string, unknown>>} rows
 * @param {Array<{ key: string, label: string }>} columns
 */
export function toCsv(rows, columns) {
  const header = columns.map((column) => csvCell(column.label)).join(",");
  const body = rows.map((row) => columns.map((column) => csvCell(row[column.key])).join(","));
  return [header, ...body].join("\r\n");
}

/** Rows given as arrays (used for laid-out statements such as a BAS summary). */
export function rowsToCsv(rows) {
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

/** Send a CSV download. */
export function sendCsv(res, filename, csv) {
  const safeName = String(filename).replace(/[^A-Za-z0-9._-]/g, "_");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
  // A byte-order mark makes Excel read the file as UTF-8.
  res.send(`\uFEFF${csv}`);
}
