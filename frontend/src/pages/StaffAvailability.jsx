import { useState, useEffect, useCallback } from "react";
import {
  CalendarDays,
  CheckCircle,
  XCircle,
  Clock,
  AlertCircle,
  Plus,
  Trash2,
  RefreshCw,
  X,
} from "lucide-react";
import { staffGet, staffPost, staffPut, staffDelete } from "../api/staffClient";
import WeekAvailabilityFields from "../components/WeekAvailabilityFields";
import { availableDays, weekFormValues, weekProblem } from "../components/weekAvailability";
import { Badge, Button, ConfirmDialog } from "../components/ui";
import { useToast } from "../context/ToastContext";
import { formatDate as formatCalendarDate, formatDateTime } from "../utils/format";

const REASON_LABELS = {
  "annual-leave": "Annual Leave",
  "sick-leave": "Sick Leave",
  personal: "Personal",
  other: "Other",
};

const STATUS_STYLES = {
  pending: "bg-amber-100 text-amber-700",
  approved: "bg-green-100 text-green-800",
  rejected: "bg-red-100 text-red-700",
  cancelled: "bg-gray-100 text-gray-600",
};

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatDate(str) {
  return new Date(str + "T12:00:00").toLocaleDateString("en-AU", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDateShort(str) {
  return new Date(str + "T12:00:00").toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
  });
}

// Build a calendar grid for the given month
function buildMonth(year, month) {
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  const startDow = (first.getDay() + 6) % 7; // Mon=0
  const days = [];
  for (let i = 0; i < startDow; i++) days.push(null);
  for (let d = 1; d <= last.getDate(); d++) {
    const y = year,
      m = String(month + 1).padStart(2, "0"),
      dd = String(d).padStart(2, "0");
    days.push(`${y}-${m}-${dd}`);
  }
  while (days.length % 7 !== 0) days.push(null);
  return days;
}

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export default function StaffAvailability() {
  const toast = useToast();
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [cancelling, setCancelling] = useState(null);
  const [cancelBusy, setCancelBusy] = useState(false);

  // Form state
  const [mode, setMode] = useState("range"); // "range" | "individual"
  const [type, setType] = useState("available");
  const [dateFrom, setDateFrom] = useState(todayStr());
  const [dateTo, setDateTo] = useState(todayStr());
  const [selectedDates, setSelectedDates] = useState([]); // for individual mode
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  // Calendar state (individual mode)
  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());

  const loadSubmissions = useCallback(async () => {
    try {
      const data = await staffGet("/api/staff-portal/availability");
      setSubmissions(data);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSubmissions();
  }, [loadSubmissions]);

  function resetForm() {
    setMode("range");
    setType("available");
    setDateFrom(todayStr());
    setDateTo(todayStr());
    setSelectedDates([]);
    setReason("");
    setNotes("");
    setFormError("");
  }

  function openForm() {
    resetForm();
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    resetForm();
  }

  function toggleDate(d) {
    setSelectedDates((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError("");

    const today = todayStr();

    if (mode === "range") {
      if (dateTo < dateFrom) {
        setFormError("End date must be on or after start date.");
        return;
      }
      if (dateFrom < today) {
        setFormError("Start date cannot be in the past.");
        return;
      }
      setSubmitting(true);
      try {
        await staffPost("/api/staff-portal/availability", {
          type,
          dateFrom,
          dateTo,
          reason: type === "unavailable" && reason ? reason : undefined,
          notes: notes || undefined,
        });
        closeForm();
        await loadSubmissions();
      } catch (err) {
        setFormError(err.message);
      } finally {
        setSubmitting(false);
      }
    } else {
      // Individual dates — submit one entry per date
      if (selectedDates.length === 0) {
        setFormError("Select at least one date.");
        return;
      }
      const future = selectedDates.filter((d) => d >= today);
      if (future.length === 0) {
        setFormError("All selected dates are in the past.");
        return;
      }
      setSubmitting(true);
      try {
        const sorted = [...future].sort();
        for (const d of sorted) {
          await staffPost("/api/staff-portal/availability", {
            type,
            dateFrom: d,
            dateTo: d,
            reason: type === "unavailable" && reason ? reason : undefined,
            notes: notes || undefined,
          });
        }
        closeForm();
        await loadSubmissions();
      } catch (err) {
        setFormError(err.message);
      } finally {
        setSubmitting(false);
      }
    }
  }

  async function confirmCancel() {
    setCancelBusy(true);
    try {
      await staffDelete(`/api/staff-portal/availability/${cancelling.id}`);
      toast.success("Submission withdrawn.");
      setCancelling(null);
      await loadSubmissions();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCancelBusy(false);
    }
  }

  const active = submissions.filter((s) => s.status !== "cancelled");

  // Calendar grid helpers
  const calDays = buildMonth(calYear, calMonth);
  const today = todayStr();

  function prevMonth() {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else setCalMonth((m) => m - 1);
  }
  function nextMonth() {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else setCalMonth((m) => m + 1);
  }

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">My Availability</h1>
          <p className="text-sm text-gray-600 mt-0.5">
            Let your manager know when you're available or unavailable
          </p>
        </div>
        <button
          onClick={showForm ? closeForm : openForm}
          className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 transition-colors shrink-0"
        >
          {showForm ? <X size={15} /> : <Plus size={15} />}
          {showForm ? "Cancel" : "Add Availability"}
        </button>
      </div>

      <WeeklyRequests />

      {/* Submission Form */}
      {showForm && (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 bg-gray-50">
            <h2 className="font-semibold text-gray-900">New Submission</h2>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-5">
            {formError && (
              <div className="flex items-center gap-2 p-3 bg-red-50 text-red-700 rounded-lg text-sm border border-red-100">
                <AlertCircle size={15} className="shrink-0" /> {formError}
              </div>
            )}

            {/* Available / Unavailable */}
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">I am…</p>
              <div className="flex gap-2">
                {[
                  { value: "available", label: "Available to work", icon: CheckCircle },
                  { value: "unavailable", label: "Not available", icon: XCircle },
                ].map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setType(value)}
                    className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg border text-sm font-medium transition-colors ${
                      type === value
                        ? value === "available"
                          ? "bg-green-700 border-green-600 text-white"
                          : "bg-red-600 border-red-500 text-white"
                        : "border-gray-300 text-gray-600 hover:bg-gray-50"
                    }`}
                  >
                    <Icon size={15} /> {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Range vs Individual toggle */}
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Date selection</p>
              <div className="flex bg-gray-100 rounded-lg p-1 gap-1">
                {[
                  { value: "range", label: "Date Range" },
                  { value: "individual", label: "Pick Dates" },
                ].map(({ value, label }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => {
                      setMode(value);
                      setFormError("");
                    }}
                    className={`flex-1 py-1.5 text-sm font-medium rounded-md transition-colors ${
                      mode === value
                        ? "bg-white text-gray-900 shadow-sm"
                        : "text-gray-600 hover:text-gray-700"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Range picker */}
            {mode === "range" && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="staff-availability-from"
                    className="block text-sm font-medium text-gray-700 mb-1"
                  >
                    From
                  </label>
                  <input
                    id="staff-availability-from"
                    type="date"
                    value={dateFrom}
                    min={today}
                    onChange={(e) => {
                      setDateFrom(e.target.value);
                      if (e.target.value > dateTo) setDateTo(e.target.value);
                    }}
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 bg-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="staff-availability-to"
                    className="block text-sm font-medium text-gray-700 mb-1"
                  >
                    To
                  </label>
                  <input
                    id="staff-availability-to"
                    type="date"
                    value={dateTo}
                    min={dateFrom}
                    onChange={(e) => setDateTo(e.target.value)}
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 bg-white"
                  />
                </div>
                {dateFrom && dateTo && dateFrom <= dateTo && (
                  <p className="col-span-2 text-xs text-gray-600">
                    {dateFrom === dateTo
                      ? formatDate(dateFrom)
                      : `${formatDateShort(dateFrom)} – ${formatDateShort(dateTo)}`}
                    {dateFrom !== dateTo && (
                      <span className="ml-1 text-gray-500">
                        ({Math.round((new Date(dateTo) - new Date(dateFrom)) / 86400000) + 1} days)
                      </span>
                    )}
                  </p>
                )}
              </div>
            )}

            {/* Individual date picker — calendar */}
            {mode === "individual" && (
              <div>
                {/* Month nav */}
                <div className="flex items-center justify-between mb-3">
                  <button
                    aria-label="Previous month"
                    type="button"
                    onClick={prevMonth}
                    disabled={calYear === now.getFullYear() && calMonth === now.getMonth()}
                    className="p-1.5 rounded hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    ‹
                  </button>
                  <span className="text-sm font-semibold text-gray-800">
                    {MONTHS[calMonth]} {calYear}
                  </span>
                  <button
                    aria-label="Next month"
                    type="button"
                    onClick={nextMonth}
                    className="p-1.5 rounded hover:bg-gray-100"
                  >
                    ›
                  </button>
                </div>

                {/* Day headers */}
                <div className="grid grid-cols-7 mb-1">
                  {DOW.map((d) => (
                    <div key={d} className="text-center text-xs font-medium text-gray-500 py-1">
                      {d}
                    </div>
                  ))}
                </div>

                {/* Dates */}
                <div className="grid grid-cols-7 gap-y-1">
                  {calDays.map((d, i) => {
                    if (!d) return <div key={i} />;
                    const isPast = d < today;
                    const isSelected = selectedDates.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        disabled={isPast}
                        onClick={() => toggleDate(d)}
                        className={`mx-auto w-9 h-9 rounded-full text-sm font-medium transition-colors flex items-center justify-center ${
                          isPast
                            ? "text-gray-300 cursor-not-allowed"
                            : isSelected
                              ? type === "available"
                                ? "bg-green-700 text-white"
                                : "bg-red-600 text-white"
                              : "hover:bg-gray-100 text-gray-700"
                        }`}
                      >
                        {parseInt(d.slice(-2))}
                      </button>
                    );
                  })}
                </div>

                {/* Selected chips */}
                {selectedDates.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {[...selectedDates].sort().map((d) => (
                      <span
                        key={d}
                        className="flex items-center gap-1 px-2 py-0.5 bg-blue-50 border border-blue-200 text-blue-700 rounded-full text-xs"
                      >
                        {formatDateShort(d)}
                        <button
                          aria-label={`Remove ${formatDateShort(d)}`}
                          type="button"
                          onClick={() => toggleDate(d)}
                          className="hover:text-red-500"
                        >
                          <X size={10} />
                        </button>
                      </span>
                    ))}
                    {selectedDates.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setSelectedDates([])}
                        className="text-xs text-gray-500 hover:text-red-500 px-1"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Reason — only when unavailable */}
            {type === "unavailable" && (
              <div>
                <label
                  htmlFor="staff-availability-reason"
                  className="block text-sm font-medium text-gray-700 mb-1"
                >
                  Reason <span className="text-gray-500 font-normal">(optional)</span>
                </label>
                <select
                  id="staff-availability-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 bg-white"
                >
                  <option value="">Unavailable (no specific reason)</option>
                  {Object.entries(REASON_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Notes */}
            <div>
              <label
                htmlFor="staff-availability-notes"
                className="block text-sm font-medium text-gray-700 mb-1"
              >
                Notes <span className="text-gray-500 font-normal">(optional)</span>
              </label>
              <textarea
                id="staff-availability-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                maxLength={400}
                placeholder="Any extra details for your manager…"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 bg-white resize-none placeholder-gray-400"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full flex items-center justify-center gap-2 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 disabled:opacity-60 transition-colors"
            >
              {submitting && <RefreshCw size={14} className="animate-spin" />}
              {submitting
                ? "Submitting…"
                : mode === "individual" && selectedDates.length > 1
                  ? `Submit ${selectedDates.length} dates`
                  : "Submit"}
            </button>
          </form>
        </div>
      )}

      {/* Submissions list */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
        <div className="px-5 py-4 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">My Submissions</h2>
        </div>

        {loading ? (
          <div className="py-12 text-center text-gray-500">
            <RefreshCw size={20} className="animate-spin mx-auto mb-2" /> Loading…
          </div>
        ) : active.length === 0 ? (
          <div className="py-12 text-center">
            <CalendarDays size={32} className="mx-auto text-gray-300 mb-3" />
            <p className="text-gray-600 text-sm">No submissions yet.</p>
            <p className="text-gray-500 text-xs mt-1">
              Use "Add Availability" above to let your manager know.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {active.map((s) => (
              <li key={s.id} className="flex items-start gap-3 px-5 py-4">
                <div
                  className={`mt-0.5 rounded-full p-1.5 shrink-0 ${s.type === "available" ? "bg-green-100" : "bg-red-100"}`}
                >
                  {s.type === "available" ? (
                    <CheckCircle size={14} className="text-green-700" />
                  ) : (
                    <XCircle size={14} className="text-red-600" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-gray-900">
                      {s.type === "available" ? "Available" : "Unavailable"}
                    </span>
                    {s.reason && (
                      <span className="text-xs px-2 py-0.5 bg-gray-100 text-gray-600 rounded-full">
                        {REASON_LABELS[s.reason] || s.reason}
                      </span>
                    )}
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${STATUS_STYLES[s.status]}`}
                    >
                      {s.status}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600 mt-0.5">
                    {s.dateFrom === s.dateTo
                      ? formatDate(s.dateFrom)
                      : `${formatDateShort(s.dateFrom)} – ${formatDateShort(s.dateTo)}`}
                  </p>
                  {s.notes && <p className="text-xs text-gray-500 mt-0.5 italic">{s.notes}</p>}
                  <p className="text-xs text-gray-300 mt-1 flex items-center gap-1">
                    <Clock size={10} />
                    {new Date(s.submittedAt).toLocaleString("en-AU", {
                      day: "numeric",
                      month: "short",
                      hour: "numeric",
                      minute: "2-digit",
                      hour12: true,
                    })}
                  </p>
                </div>
                {s.status === "pending" && (
                  <button
                    onClick={() => setCancelling(s)}
                    title="Withdraw submission"
                    aria-label="Withdraw submission"
                    className="p-1.5 text-gray-300 hover:text-red-500 transition-colors shrink-0"
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(cancelling)}
        title="Withdraw this submission?"
        message="Your manager will no longer see it as waiting for a decision."
        confirmLabel="Withdraw"
        danger
        busy={cancelBusy}
        onCancel={() => setCancelling(null)}
        onConfirm={confirmCancel}
      />
    </div>
  );
}

/** Weeks the manager has asked about: answer them here, or change an answer until the week begins. */
function WeeklyRequests() {
  const toast = useToast();
  const [requests, setRequests] = useState([]);
  const [editing, setEditing] = useState(null); // { id, values }
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await staffGet("/api/staff-portal/availability-requests");
      setRequests(data.requests);
    } catch {
      // The rest of the page still works without this section.
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(event) {
    event.preventDefault();
    const problem = weekProblem(editing.values);
    if (problem) {
      toast.error(problem);
      return;
    }
    setSaving(true);
    try {
      await staffPut(`/api/staff-portal/availability-requests/${editing.id}`, {
        availability: editing.values,
      });
      toast.success("Availability sent to your manager.");
      setEditing(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!requests.length) return null;

  return (
    <div className="space-y-3">
      {requests.map((request) => {
        const answered = request.status === "submitted";
        const open = editing?.id === request.id;
        const days = open ? availableDays(editing.values) : 0;
        return (
          <div
            key={request.id}
            className={`rounded-xl border shadow-sm bg-white ${answered ? "border-gray-200" : "border-amber-300"}`}
          >
            <div className="flex flex-wrap items-center gap-3 px-5 py-4">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-900">
                  Which days can you work in the week of{" "}
                  {formatCalendarDate(request.requestedWeek, { day: "numeric", month: "long" })}?
                </p>
                <p className="text-xs text-gray-600 mt-0.5">
                  {answered
                    ? `You answered ${formatDateTime(request.submittedAt)}.`
                    : "Your manager is waiting for your answer to build the roster."}
                  {!request.open && " This week has started, so answers are closed."}
                </p>
              </div>
              <Badge tone={answered ? "green" : "yellow"}>
                {answered ? "Answered" : "Needs your answer"}
              </Badge>
              {request.open && !open && (
                <Button
                  size="sm"
                  variant={answered ? "secondary" : "primary"}
                  onClick={() => setEditing({ id: request.id, values: weekFormValues(request.availability) })}
                >
                  {answered ? "Change answer" : "Answer now"}
                </Button>
              )}
            </div>
            {open && (
              <form onSubmit={save} className="px-5 pb-5 space-y-4 border-t border-gray-100 pt-4">
                <WeekAvailabilityFields
                  weekStart={request.requestedWeek}
                  value={editing.values}
                  onChange={(values) => setEditing({ ...editing, values })}
                  disabled={saving}
                />
                <div className="flex justify-end gap-2">
                  <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={saving}>
                    {days === 0
                      ? "Send: not available this week"
                      : `Send (${days} day${days === 1 ? "" : "s"})`}
                  </Button>
                </div>
              </form>
            )}
          </div>
        );
      })}
    </div>
  );
}
