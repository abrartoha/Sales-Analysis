import { useRef, useState } from "react";
import { CheckCircle2, Download, FileSpreadsheet, FileText, Mail, Send, Upload } from "lucide-react";
import { apiDownload, apiGet, apiPost, apiPut } from "../api/client";
import {
  Badge,
  Button,
  Card,
  ErrorNote,
  PageHeader,
  PeriodSelect,
  SelectField,
  Spinner,
  Table,
  Td,
  TextField,
  Th,
  rowClass,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useApiData } from "../hooks/useApiData";
import {
  exportToCSV,
  formatChange,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatNumber,
  formatRange,
} from "../utils/format";

const PREVIEW_ROWS = 60;
// The server accepts up to 5,000 rows in a 2 MB request.
const MAX_IMPORT_ROWS = 5000;
const MAX_IMPORT_BYTES = 800_000;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function formatCell(value, type) {
  if (value === null || value === undefined || value === "") return "—";
  if (type === "currency") return formatCurrency(value);
  if (type === "number") return formatNumber(value);
  if (type === "percent") return `${value}%`;
  if (type === "date") return formatDate(value);
  return String(value);
}

/** Build a PDF of a report. The PDF libraries are only downloaded when one is asked for. */
async function downloadPdf(report) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const pdf = new jsPDF({
    orientation: report.columns.length > 6 ? "landscape" : "portrait",
    unit: "pt",
    format: "a4",
  });

  pdf.setFontSize(16);
  pdf.text(report.title, 40, 48);
  pdf.setFontSize(10);
  pdf.setTextColor(100);
  pdf.text(
    [
      report.range ? formatRange(report.range) : "Current position",
      `Generated ${formatDateTime(report.generatedAt, { dateStyle: "medium", timeStyle: "short" })}`,
    ].join("  ·  "),
    40,
    66,
  );

  const numeric = new Set(["currency", "number", "percent"]);
  autoTable(pdf, {
    startY: 84,
    head: [report.columns.map((column) => column.label)],
    body: report.rows.map((row) => report.columns.map((column) => formatCell(row[column.key], column.type))),
    foot: report.totals
      ? [
          report.columns
            .map((column) => formatCell(report.totals[column.key], column.type))
            .map((cell) => (cell === "—" ? "" : cell)),
        ]
      : undefined,
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [37, 99, 235] },
    footStyles: { fillColor: [241, 245, 249], textColor: 20, fontStyle: "bold" },
    columnStyles: Object.fromEntries(
      report.columns.map((column, index) => [index, { halign: numeric.has(column.type) ? "right" : "left" }]),
    ),
  });
  const suffix = report.range ? `_${report.range.from}_to_${report.range.to}` : "";
  pdf.save(`${report.id}${suffix}.pdf`);
}

export default function Reports() {
  const { canEdit } = useAuth();
  const toast = useToast();
  const { data: catalogue, error } = useApiData("/api/reports", []);
  const [period, setPeriod] = useState("last_30_days");
  const [selected, setSelected] = useState("sales-daily");
  const [working, setWorking] = useState(null);

  const definition = catalogue.find((report) => report.id === selected);
  const url = definition
    ? `/api/reports/${selected}${definition.usesRange ? `?period=${period}` : ""}`
    : null;
  const { data: report, loading, error: reportError } = useApiData(url, null);
  const current = report?.id === selected ? report : null;

  async function exportAs(format) {
    setWorking(format);
    try {
      if (format === "csv")
        await apiDownload(`${url}${url.includes("?") ? "&" : "?"}format=csv`, `${selected}.csv`);
      else await downloadPdf(current ?? (await apiGet(url)));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setWorking(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        subtitle="Preview any report, then download it as a spreadsheet or a PDF."
      />
      <ErrorNote message={error} />

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <nav aria-label="Reports" className="space-y-2">
          {catalogue.map((entry) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => setSelected(entry.id)}
              aria-current={entry.id === selected}
              className={`w-full text-left p-4 rounded-xl border transition-colors ${
                entry.id === selected
                  ? "bg-blue-50 dark:bg-blue-900/30 border-blue-300 dark:border-blue-700"
                  : "bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700 hover:border-blue-200 dark:hover:border-slate-500"
              }`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
                <FileText size={16} className="text-blue-600 dark:text-blue-400 shrink-0" />
                {entry.title}
              </span>
              <span className="block text-xs text-gray-600 dark:text-slate-400 mt-1">
                {entry.description}
              </span>
            </button>
          ))}
        </nav>

        <Card
          className="lg:col-span-3"
          padded={false}
          title={definition?.title ?? "Report"}
          subtitle={
            current
              ? `${current.range ? formatRange(current.range) : "Current position"} · ${formatNumber(current.rows.length)} rows`
              : undefined
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              {definition?.usesRange && <PeriodSelect value={period} onChange={setPeriod} />}
              <Button
                variant="secondary"
                size="sm"
                icon={FileSpreadsheet}
                onClick={() => exportAs("csv")}
                loading={working === "csv"}
                disabled={!current?.rows.length}
              >
                CSV
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={Download}
                onClick={() => exportAs("pdf")}
                loading={working === "pdf"}
                disabled={!current?.rows.length}
              >
                PDF
              </Button>
            </div>
          }
        >
          <div className="px-5 sm:px-6">
            <ErrorNote message={reportError} />
          </div>
          {!current ? (
            <Spinner label="Building report" />
          ) : (
            <>
              {current.summary && (
                <dl className="grid grid-cols-3 gap-4 px-5 sm:px-6 pb-4">
                  <SummaryFigure label="Income" value={current.summary.income} />
                  <SummaryFigure label="Expenses" value={current.summary.expenses} />
                  <SummaryFigure label="Net profit" value={current.summary.netProfit} highlight />
                </dl>
              )}
              <div className={loading ? "opacity-60" : ""}>
                <Table label="Report preview">
                  <thead>
                    <tr>
                      {current.columns.map((column) => (
                        <Th
                          key={column.key}
                          align={["currency", "number", "percent"].includes(column.type) ? "right" : "left"}
                        >
                          {column.label}
                        </Th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {current.rows.slice(0, PREVIEW_ROWS).map((row, index) => (
                      <tr key={index} className={rowClass}>
                        {current.columns.map((column) => (
                          <Td
                            key={column.key}
                            align={["currency", "number", "percent"].includes(column.type) ? "right" : "left"}
                          >
                            {formatCell(row[column.key], column.type)}
                          </Td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  {current.totals && (
                    <tfoot>
                      <tr className="border-t-2 border-gray-300 dark:border-slate-600 font-bold">
                        {current.columns.map((column) => (
                          <Td
                            key={column.key}
                            align={["currency", "number", "percent"].includes(column.type) ? "right" : "left"}
                            className="text-gray-900 dark:text-white"
                          >
                            {current.totals[column.key] === undefined
                              ? ""
                              : formatCell(current.totals[column.key], column.type)}
                          </Td>
                        ))}
                      </tr>
                    </tfoot>
                  )}
                </Table>
              </div>
              {current.rows.length > PREVIEW_ROWS && (
                <p className="px-5 sm:px-6 py-3 text-xs text-gray-500 dark:text-slate-400 border-t border-gray-100 dark:border-slate-700">
                  Showing the first {PREVIEW_ROWS} of {formatNumber(current.rows.length)} rows. The downloads
                  contain all of them.
                </p>
              )}
            </>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <WeeklyDigest canEdit={canEdit} />
        {canEdit && <SalesImport />}
      </div>
    </div>
  );
}

function SummaryFigure({ label, value, highlight = false }) {
  return (
    <div
      className={`rounded-lg px-4 py-3 ${highlight ? "bg-green-50 dark:bg-green-900/20" : "bg-gray-50 dark:bg-slate-700/50"}`}
    >
      <dt className="text-xs uppercase tracking-wide text-gray-600 dark:text-slate-400">{label}</dt>
      <dd
        className={`text-lg font-bold tabular-nums ${highlight ? (value >= 0 ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400") : "text-gray-900 dark:text-white"}`}
      >
        {formatCurrency(value)}
      </dd>
    </div>
  );
}

/** The weekly email summary: who gets it, when, and what this week's would say. */
function WeeklyDigest({ canEdit }) {
  const toast = useToast();
  const { data: schedule, refetch } = useApiData("/api/reports/schedule", null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);

  if (!schedule) {
    return (
      <Card title="Weekly email summary">
        <Spinner />
      </Card>
    );
  }
  const form = draft ?? {
    enabled: schedule.enabled,
    weekday: schedule.weekday,
    hour: schedule.hour,
    recipients: schedule.recipients.join(", "),
  };
  const set = (key, value) => setDraft({ ...form, [key]: value });
  const preview = schedule.preview;

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await apiPut("/api/reports/schedule", {
        enabled: form.enabled,
        weekday: Number(form.weekday),
        hour: Number(form.hour),
        recipients: form.recipients
          .split(/[,;\s]+/)
          .map((address) => address.trim())
          .filter(Boolean),
      });
      toast.success(form.enabled ? "Weekly summary scheduled." : "Weekly summary turned off.");
      setDraft(null);
      refetch();
    } catch (err) {
      toast.error(err.details?.[0]?.message ?? err.message);
    } finally {
      setSaving(false);
    }
  }

  async function sendTest() {
    setSending(true);
    try {
      const result = await apiPost("/api/reports/schedule/send-test");
      toast.success(result.message);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Card
      title="Weekly email summary"
      subtitle="Last week's sales, best sellers, low stock and bills due, in your inbox"
      action={schedule.enabled ? <Badge tone="green">On</Badge> : <Badge>Off</Badge>}
    >
      {!schedule.emailConfigured && (
        <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2 mb-4">
          Email is not set up, so nothing will be sent. Add EMAIL_USER and EMAIL_PASS to{" "}
          <code>backend/.env</code> and restart the server.
        </p>
      )}

      <div className="rounded-lg bg-gray-50 dark:bg-slate-700/40 p-4 mb-5">
        <p className="text-xs uppercase tracking-wide text-gray-600 dark:text-slate-400 flex items-center gap-1.5">
          <Mail size={13} /> This week's summary would say · {formatRange(preview.range)}
        </p>
        <dl className="grid grid-cols-3 gap-3 mt-3 text-sm">
          <div>
            <dt className="text-xs text-gray-600 dark:text-slate-400">Revenue</dt>
            <dd className="font-bold text-gray-900 dark:text-white tabular-nums">
              {formatCurrency(preview.revenue)}
            </dd>
            <dd className="text-xs text-gray-600 dark:text-slate-400">
              {formatChange(preview.revenueChange)} on the week before
            </dd>
          </div>
          <div>
            <dt className="text-xs text-gray-600 dark:text-slate-400">Orders</dt>
            <dd className="font-bold text-gray-900 dark:text-white tabular-nums">
              {formatNumber(preview.orders)}
            </dd>
            <dd className="text-xs text-gray-600 dark:text-slate-400">
              {formatCurrency(preview.avgOrderValue)} average
            </dd>
          </div>
          <div>
            <dt className="text-xs text-gray-600 dark:text-slate-400">Needs attention</dt>
            <dd className="font-bold text-gray-900 dark:text-white">{preview.lowStockCount} low stock</dd>
            <dd className="text-xs text-gray-600 dark:text-slate-400">
              {preview.invoicesDue.count} bills due
            </dd>
          </div>
        </dl>
        <p className="text-xs text-gray-600 dark:text-slate-400 mt-3">
          Best sellers:{" "}
          {preview.topProducts
            .slice(0, 3)
            .map((product) => product.name)
            .join(", ") || "none yet"}
        </p>
      </div>

      <form onSubmit={save} className="space-y-4">
        <label className="flex items-center gap-2 text-sm font-medium text-gray-800 dark:text-slate-200">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(event) => set("enabled", event.target.checked)}
            disabled={!canEdit}
            className="rounded border-gray-300"
          />
          Send the summary every week
        </label>
        <div className="grid grid-cols-2 gap-4">
          <SelectField
            label="Day"
            value={form.weekday}
            onChange={(event) => set("weekday", event.target.value)}
            disabled={!canEdit}
          >
            {WEEKDAYS.map((day, index) => (
              <option key={day} value={index}>
                {day}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Time"
            value={form.hour}
            onChange={(event) => set("hour", event.target.value)}
            disabled={!canEdit}
          >
            {Array.from({ length: 24 }, (_, hour) => (
              <option key={hour} value={hour}>
                {`${hour % 12 || 12}:00 ${hour < 12 ? "am" : "pm"}`}
              </option>
            ))}
          </SelectField>
        </div>
        <TextField
          label="Send to"
          value={form.recipients}
          onChange={(event) => set("recipients", event.target.value)}
          placeholder="owner@example.com, accountant@example.com"
          hint="Up to 10 addresses, separated by commas"
          disabled={!canEdit}
        />
        {canEdit && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="secondary"
              icon={Send}
              onClick={sendTest}
              loading={sending}
              disabled={!schedule.emailConfigured}
            >
              Send me a test
            </Button>
            <Button type="submit" loading={saving} disabled={!draft}>
              Save schedule
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

/** Bring in sales from another point-of-sale system as a CSV file. */
function SalesImport() {
  const toast = useToast();
  const fileInput = useRef(null);
  const { data: template } = useApiData("/api/sales/import/template", { columns: [] });
  const [file, setFile] = useState(null);
  const [check, setCheck] = useState(null);
  const [problems, setProblems] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  function reset() {
    setFile(null);
    setCheck(null);
    setProblems(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function choose(event) {
    const chosen = event.target.files?.[0];
    setDone(null);
    setCheck(null);
    setProblems(null);
    if (!chosen) return;
    if (chosen.size > MAX_IMPORT_BYTES) {
      setProblems({
        message: `That file is too large. Split it into files of at most ${formatNumber(MAX_IMPORT_ROWS)} rows.`,
      });
      return;
    }

    setBusy(true);
    try {
      const { default: Papa } = await import("papaparse");
      const parsed = await new Promise((resolve, reject) =>
        Papa.parse(chosen, {
          header: true,
          skipEmptyLines: true,
          transformHeader: (header) => header.trim().toLowerCase().replace(/\s+/g, "_"),
          complete: resolve,
          error: reject,
        }),
      );
      if (!parsed.data.length) throw new Error("The file has no rows.");
      if (parsed.data.length > MAX_IMPORT_ROWS) {
        throw new Error(
          `The file has ${formatNumber(parsed.data.length)} rows; the most that can be imported at once is ${formatNumber(MAX_IMPORT_ROWS)}.`,
        );
      }
      setFile({ name: chosen.name, rows: parsed.data });
      // Ask the server to validate every row without saving anything.
      setCheck(await apiPost("/api/sales/import", { rows: parsed.data, dryRun: true }));
    } catch (err) {
      setProblems({
        message: err.message,
        errors: err.details?.errors ?? [],
        total: err.details?.totalErrors,
      });
    } finally {
      setBusy(false);
    }
  }

  async function runImport() {
    setBusy(true);
    try {
      const result = await apiPost("/api/sales/import", { rows: file.rows, dryRun: false });
      setDone(result);
      toast.success(`Imported ${formatNumber(result.orders)} orders.`);
      reset();
    } catch (err) {
      setProblems({
        message: err.message,
        errors: err.details?.errors ?? [],
        total: err.details?.totalErrors,
      });
    } finally {
      setBusy(false);
    }
  }

  function downloadTemplate() {
    exportToCSV(
      [Object.fromEntries(template.columns.map((column) => [column.key, column.example]))],
      "sales-import-template",
    );
  }

  return (
    <Card title="Import sales" subtitle="Load orders exported from another point-of-sale system">
      <p className="text-sm text-gray-600 dark:text-slate-300">
        One row per item sold. Rows that share an <code className="text-xs">order_ref</code> become one order.
        Product names must match your menu. Every row is checked before anything is saved, so a file imports
        completely or not at all.
      </p>
      <p className="text-xs text-gray-600 dark:text-slate-400 mt-2">
        Columns: {template.columns.map((column) => `${column.key}${column.required ? "*" : ""}`).join(", ")}{" "}
        <span className="text-gray-500 dark:text-slate-400">(* required)</span>
      </p>

      <div className="flex flex-wrap items-center gap-2 mt-4">
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          onChange={choose}
          className="hidden"
          id="sales-import-file"
        />
        <Button
          variant="secondary"
          icon={Upload}
          onClick={() => fileInput.current?.click()}
          loading={busy && !check}
        >
          Choose a CSV file
        </Button>
        <Button
          variant="ghost"
          icon={Download}
          onClick={downloadTemplate}
          disabled={!template.columns.length}
        >
          Download a template
        </Button>
      </div>

      {problems && (
        <div className="mt-4 space-y-2">
          <ErrorNote message={problems.message} />
          {problems.errors?.length > 0 && (
            <ul className="text-xs text-red-700 dark:text-red-300 space-y-1 max-h-40 overflow-y-auto pl-1">
              {problems.errors.map((problem, index) => (
                <li key={index}>
                  Row {problem.row}: {problem.message}
                </li>
              ))}
              {problems.total > problems.errors.length && (
                <li>…and {problems.total - problems.errors.length} more.</li>
              )}
            </ul>
          )}
        </div>
      )}

      {check && file && (
        <div className="mt-4 rounded-lg border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20 p-4">
          <p className="text-sm font-semibold text-green-800 dark:text-green-300 flex items-center gap-2">
            <CheckCircle2 size={16} /> {file.name} is ready to import
          </p>
          <p className="text-sm text-green-800/80 dark:text-green-300/80 mt-1">
            {formatNumber(check.orders)} orders from {formatNumber(check.lineItems)} rows, dated{" "}
            {formatRange({ from: check.from, to: check.to })}.
          </p>
          <div className="flex gap-2 mt-3">
            <Button onClick={runImport} loading={busy}>
              Import {formatNumber(check.orders)} orders
            </Button>
            <Button variant="secondary" onClick={reset} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {done && (
        <p className="mt-4 text-sm text-green-700 dark:text-green-400 flex items-center gap-2">
          <CheckCircle2 size={16} /> Imported {formatNumber(done.orders)} orders worth{" "}
          {formatCurrency(done.revenue)}. They now appear in Orders, Analytics and the ledger.
        </p>
      )}
    </Card>
  );
}
