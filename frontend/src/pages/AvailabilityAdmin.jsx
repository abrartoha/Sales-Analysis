import { useState, useEffect, useCallback } from "react";
import {
  Calendar,
  CheckCircle,
  XCircle,
  Clock,
  RefreshCw,
  AlertCircle,
  Filter,
  ChevronDown,
  Mail,
  X,
  Plus,
} from "lucide-react";
import { apiGet, apiPost } from "../api/client";
import { useApiData } from "../hooks/useApiData";

const REASON_LABELS = {
  "annual-leave": "Annual Leave",
  "sick-leave": "Sick Leave",
  personal: "Personal",
  other: "Other",
};

const STATUS_PILL = {
  pending: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  approved: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
  rejected: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  cancelled: "bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-400",
};

function TypeBadge({ type }) {
  return type === "available" ? (
    <span className="flex items-center gap-1 text-xs font-medium text-green-600 dark:text-green-400">
      <CheckCircle size={13} /> Available
    </span>
  ) : (
    <span className="flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400">
      <XCircle size={13} /> Unavailable
    </span>
  );
}

export default function AvailabilityAdmin() {
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStaff, setFilterStaff] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterType, setFilterType] = useState("all");
  const [updating, setUpdating] = useState(null); // id being reviewed
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [availWeek, setAvailWeek] = useState("");
  const [availMsg, setAvailMsg] = useState("");
  const [availSending, setAvailSending] = useState(false);
  const [availResult, setAvailResult] = useState(null);

  const { data: staffList } = useApiData("/api/staff", []);

  const load = useCallback(async () => {
    try {
      const data = await apiGet("/api/availability/submissions");
      setSubmissions(data);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleReview(id, status) {
    setUpdating(id);
    try {
      const res = await fetch(`/api/availability/submissions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
        credentials: "include",
      });
      if (!res.ok) throw new Error((await res.json()).error || "Failed");
      await load();
    } catch (err) {
      alert(err.message);
    } finally {
      setUpdating(null);
    }
  }

  // Filter
  const filtered = submissions.filter((s) => {
    if (filterStaff !== "all" && s.staffId !== filterStaff) return false;
    if (filterStatus !== "all" && s.status !== filterStatus) return false;
    if (filterType !== "all" && s.type !== filterType) return false;
    return true;
  });

  async function handleRequestAvailability() {
    if (!availWeek) return;
    const staffIds = staffList.map((s) => s.id);
    if (!staffIds.length) {
      setAvailResult({
        ok: false,
        message: "No staff members in the system yet. Add staff from the Staff Management page first.",
      });
      return;
    }
    setAvailSending(true);
    setAvailResult(null);
    try {
      const result = await apiPost("/api/availability/request", {
        staffIds,
        weekStartDate: availWeek,
        message: availMsg,
      });
      setAvailResult({ ok: true, message: result.message });
    } catch (err) {
      setAvailResult({ ok: false, message: err.message });
    } finally {
      setAvailSending(false);
    }
  }

  const pendingCount = submissions.filter((s) => s.status === "pending").length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Staff Availability</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400 mt-0.5">
            Availability and leave submissions from staff
          </p>
        </div>
        <div className="flex items-center gap-3">
          {pendingCount > 0 && (
            <span className="px-3 py-1.5 bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 text-sm font-semibold rounded-full">
              {pendingCount} pending review
            </span>
          )}
          <button
            onClick={() => {
              setShowRequestModal(true);
              setAvailResult(null);
            }}
            className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition-colors"
          >
            <Mail size={15} /> Request Availability
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 p-4">
        <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-slate-400">
          <Filter size={14} /> Filters:
        </div>
        <select
          value={filterStaff}
          onChange={(e) => setFilterStaff(e.target.value)}
          className="px-3 py-1.5 bg-gray-50 dark:bg-slate-700 border border-gray-200 dark:border-slate-600 rounded-lg text-sm text-gray-700 dark:text-slate-300"
        >
          <option value="all">All Staff</option>
          {staffList.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="px-3 py-1.5 bg-gray-50 dark:bg-slate-700 border border-gray-200 dark:border-slate-600 rounded-lg text-sm text-gray-700 dark:text-slate-300"
        >
          <option value="all">All Types</option>
          <option value="available">Available</option>
          <option value="unavailable">Unavailable</option>
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3 py-1.5 bg-gray-50 dark:bg-slate-700 border border-gray-200 dark:border-slate-600 rounded-lg text-sm text-gray-700 dark:text-slate-300"
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 text-center text-gray-400 dark:text-slate-500">
            <RefreshCw size={24} className="animate-spin mx-auto mb-2" /> Loading…
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <Calendar size={32} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
            <p className="text-gray-500 dark:text-slate-400 text-sm">
              {submissions.length === 0 ? "No submissions yet." : "No submissions match the filters."}
            </p>
            {submissions.length === 0 && (
              <p className="text-gray-400 dark:text-slate-500 text-xs mt-1">
                Staff submit their availability through the Staff Portal.
              </p>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-700/50">
                  <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">Staff</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">Type</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">Dates</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                    Reason
                  </th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                    Submitted
                  </th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                    Status
                  </th>
                  <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((s) => (
                  <tr
                    key={s.id}
                    className="border-b border-gray-100 dark:border-slate-700/50 hover:bg-gray-50 dark:hover:bg-slate-700/30 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <p className="font-medium text-gray-900 dark:text-white">{s.staffName}</p>
                    </td>
                    <td className="py-3 px-4">
                      <TypeBadge type={s.type} />
                    </td>
                    <td className="py-3 px-4 text-gray-700 dark:text-slate-300">
                      {s.dateFrom === s.dateTo ? s.dateFrom : `${s.dateFrom} – ${s.dateTo}`}
                    </td>
                    <td className="py-3 px-4 text-gray-600 dark:text-slate-400">
                      {s.reason ? (
                        <span className="px-2 py-0.5 bg-gray-100 dark:bg-slate-700 rounded-full text-xs">
                          {REASON_LABELS[s.reason] || s.reason}
                        </span>
                      ) : s.type === "unavailable" ? (
                        <span className="text-gray-400 dark:text-slate-500 text-xs italic">
                          No reason given
                        </span>
                      ) : (
                        "—"
                      )}
                      {s.notes && (
                        <p
                          className="text-xs text-gray-400 dark:text-slate-500 italic mt-0.5 max-w-xs truncate"
                          title={s.notes}
                        >
                          {s.notes}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-gray-500 dark:text-slate-400 text-xs">
                      {new Date(s.submittedAt).toLocaleString("en-AU", {
                        day: "numeric",
                        month: "short",
                        hour: "numeric",
                        minute: "2-digit",
                        hour12: true,
                      })}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium capitalize ${STATUS_PILL[s.status]}`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {s.status === "pending" ? (
                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => handleReview(s.id, "approved")}
                            disabled={updating === s.id}
                            className="px-2.5 py-1 bg-green-600 text-white rounded text-xs font-medium hover:bg-green-700 disabled:opacity-50"
                          >
                            {updating === s.id ? <RefreshCw size={10} className="animate-spin" /> : "Approve"}
                          </button>
                          <button
                            onClick={() => handleReview(s.id, "rejected")}
                            disabled={updating === s.id}
                            className="px-2.5 py-1 bg-red-600 text-white rounded text-xs font-medium hover:bg-red-700 disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-gray-300 dark:text-slate-600">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {/* Request Availability Modal */}
      {showRequestModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-slate-700">
              <h2 className="font-bold text-gray-900 dark:text-white">Request Staff Availability</h2>
              <button
                onClick={() => {
                  setShowRequestModal(false);
                  setAvailResult(null);
                }}
                className="p-1.5 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-gray-600 dark:text-slate-400">
                Staff will receive an email directing them to the Staff Portal to submit their availability.
                Make sure each staff member has a portal password set up.
              </p>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">
                  Week Starting (Monday) *
                </label>
                <input
                  type="date"
                  value={availWeek}
                  onChange={(e) => setAvailWeek(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">
                  Message to Staff (optional)
                </label>
                <textarea
                  rows={3}
                  value={availMsg}
                  onChange={(e) => setAvailMsg(e.target.value)}
                  placeholder="e.g. Please submit by Friday 5pm"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white resize-none"
                />
              </div>

              {availResult && (
                <div
                  className={`p-3 rounded-lg text-sm ${availResult.ok ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400" : "bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400"}`}
                >
                  <p className="font-semibold">
                    {availResult.ok ? "Done — " : "Error — "}
                    {availResult.message}
                  </p>
                </div>
              )}

              <div className="flex gap-3">
                <button
                  onClick={() => {
                    setShowRequestModal(false);
                    setAvailResult(null);
                  }}
                  className="flex-1 py-2.5 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm"
                >
                  Close
                </button>
                <button
                  onClick={handleRequestAvailability}
                  disabled={availSending || !availWeek}
                  className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {availSending ? (
                    "Sending…"
                  ) : (
                    <>
                      <Mail size={15} /> Send Reminders
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
