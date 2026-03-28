import { useState, useEffect } from "react";
import {
  Calendar, ChevronLeft, ChevronRight, Plus, Send,
  DollarSign, Clock, Pencil, X, Check, AlertCircle, RefreshCw,
  Mail, Star,
} from "lucide-react";
import { useApiData } from "../hooks/useApiData";
import { apiPost, apiPut, apiDelete, apiGet } from "../api/client";
import { formatCurrency } from "../utils/helpers";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const DAY_COLORS = {
  weekday:  "bg-gray-50 dark:bg-slate-800",
  saturday: "bg-blue-50 dark:bg-blue-900/10",
  sunday:   "bg-purple-50 dark:bg-purple-900/10",
  holiday:  "bg-red-50 dark:bg-red-900/10",
};

const PENALTY_PILL = {
  "Ordinary Time":       "bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300",
  "Saturday Penalty":    "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300",
  "Sunday Penalty":      "bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300",
  "Public Holiday":      "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300",
  "Casual Weekday":      "bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300",
  "Casual Saturday":     "bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300",
  "Casual Sunday":       "bg-pink-100 text-pink-700 dark:bg-pink-900/50 dark:text-pink-300",
  "Casual Public Holiday": "bg-red-200 text-red-800 dark:bg-red-900/70 dark:text-red-200",
};

/** Monday YYYY-MM-DD for a given offset from current week */
function getWeekMonday(offsetWeeks = 0) {
  const now = new Date();
  const day = now.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diff + offsetWeeks * 7);
  const y = monday.getFullYear();
  const m = String(monday.getMonth() + 1).padStart(2, "0");
  const d = String(monday.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getDatesForWeek(mondayStr) {
  return DAYS.map((_, i) => {
    const d = new Date(mondayStr + "T12:00:00");
    d.setDate(d.getDate() + i);
    return d.toISOString().slice(0, 10);
  });
}

function fmt(dateStr) {
  return new Date(dateStr + "T12:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" });
}

export default function Roster() {
  const [weekOffset, setWeekOffset] = useState(0);
  const mondayDate = getWeekMonday(weekOffset);
  const weekDates = getDatesForWeek(mondayDate);

  const { data: staffList } = useApiData("/api/staff", []);
  const [roster, setRoster] = useState(null);
  const [paySummary, setPaySummary] = useState(null);
  const [loading, setLoading] = useState(true);

  // Note
  const [rosterNote, setRosterNote] = useState("");

  // Send flow
  const [confirmSend, setConfirmSend] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [sendResult, setSendResult] = useState(null);

  const [availModal, setAvailModal] = useState(false);
  const [availWeek, setAvailWeek] = useState("");
  const [availMsg, setAvailMsg] = useState("");
  const [availSending, setAvailSending] = useState(false);
  const [availResult, setAvailResult] = useState(null);

  // Shift modal state
  // null | { mode:'add', date } | { mode:'edit', date, shiftId, staffId, staffName }
  const [shiftModal, setShiftModal] = useState(null);
  const [shiftForm, setShiftForm] = useState({ staffId: "", startTime: "07:00", endTime: "15:00", breakMinutes: "30", note: "" });
  const [shiftError, setShiftError] = useState("");
  const [shiftLoading, setShiftLoading] = useState(false);

  async function loadRoster() {
    setLoading(true);
    try {
      const data = await apiGet(`/api/roster/current?monday=${mondayDate}`);
      if (data.exists) {
        setRoster(data.roster);
        setPaySummary(data.paySummary);
        setRosterNote(data.roster.note || "");
      } else {
        setRoster(null);
        setPaySummary(null);
        setRosterNote("");
      }
    } catch {
      setRoster(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadRoster(); }, [mondayDate]);

  async function createRoster() {
    try {
      const r = await apiPost("/api/roster", { weekStartDate: mondayDate });
      setRoster({ ...r, shifts: [] });
      setPaySummary({ totalShifts: 0, totalHours: 0, totalGross: 0, totalOrdinaryPay: 0, totalPenaltyPay: 0, byStaff: [] });
    } catch (err) {
      alert(err.message);
    }
  }

  function openAddShift(date) {
    setShiftForm({ staffId: "", startTime: "07:00", endTime: "15:00", breakMinutes: "30", note: "" });
    setShiftError("");
    setShiftModal({ mode: "add", date });
  }

  function openEditShift(shift, staffName) {
    setShiftForm({
      staffId: shift.staffId,
      startTime: shift.pay?.startTime || shift.startTime || "07:00",
      endTime: shift.pay?.endTime || shift.endTime || "15:00",
      breakMinutes: String(shift.breakMinutes ?? 30),
      note: shift.note || "",
    });
    setShiftError("");
    setShiftModal({ mode: "edit", date: shift.date, shiftId: shift.id, staffId: shift.staffId, staffName });
  }

  async function handleShiftSubmit(e) {
    e.preventDefault();
    if (!roster) return;
    setShiftLoading(true);
    setShiftError("");
    try {
      if (shiftModal.mode === "edit") {
        await apiPut(`/api/roster/${roster.id}/shifts/${shiftModal.shiftId}`, {
          startTime: shiftForm.startTime,
          endTime: shiftForm.endTime,
          breakMinutes: parseInt(shiftForm.breakMinutes || 0),
          note: shiftForm.note,
        });
      } else {
        await apiPost(`/api/roster/${roster.id}/shifts`, {
          ...shiftForm,
          date: shiftModal.date,
          breakMinutes: parseInt(shiftForm.breakMinutes || 0),
        });
      }
      setShiftModal(null);
      await loadRoster();
    } catch (err) {
      setShiftError(err.message);
    } finally {
      setShiftLoading(false);
    }
  }

  async function handleDeleteShift(shiftId) {
    if (!roster) return;
    try {
      await apiDelete(`/api/roster/${roster.id}/shifts/${shiftId}`);
      await loadRoster();
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleNoteBlur() {
    if (!roster) return;
    try {
      await apiPut(`/api/roster/${roster.id}`, { note: rosterNote });
    } catch {
      // silent fail — non-critical
    }
  }

  async function handleSendRoster() {
    if (!roster) return;
    setSendingEmail(true);
    setSendResult(null);
    try {
      // Backend auto-publishes draft before sending
      const result = await apiPost(`/api/roster/${roster.id}/send`, {});
      setSendResult({ ok: true, message: result.message });
      await loadRoster();
    } catch (err) {
      setSendResult({ ok: false, message: err.message });
    } finally {
      setSendingEmail(false);
      setConfirmSend(false);
    }
  }

  async function handleRequestAvailability() {
    if (!availWeek) return;
    setAvailSending(true);
    setAvailResult(null);
    try {
      const staffIds = staffList.map((s) => s.id);
      const result = await apiPost("/api/availability/request", {
        staffIds,
        weekStartDate: availWeek,
        message: availMsg,
      });
      setAvailResult({ ok: true, message: result.message, links: result.formLinks });
    } catch (err) {
      setAvailResult({ ok: false, message: err.message });
    } finally {
      setAvailSending(false);
    }
  }

  // Build grid: staff × days
  const shiftsGrid = {};
  for (const shift of roster?.shifts || []) {
    const key = `${shift.staffId}-${shift.date}`;
    shiftsGrid[key] = shift;
  }

  const rosteredStaffCount = new Set((roster?.shifts || []).map((s) => s.staffId)).size;
  const allStaff = staffList;

  const hasUnsentChanges =
    roster?.status === "sent" &&
    roster?.updatedAt &&
    roster?.sentAt &&
    roster.updatedAt > roster.sentAt;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Roster Planner</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Week of {mondayDate} — {weekDates[6]}</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={() => { setAvailModal(true); setAvailWeek(getWeekMonday(weekOffset + 1)); setAvailResult(null); }}
            className="flex items-center px-3 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-slate-700"
          >
            <Mail size={15} className="mr-1.5" /> Request Availability
          </button>
        </div>
      </div>

      {/* Week Navigation */}
      <div className="flex items-center justify-between bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 px-4 py-3">
        <button onClick={() => setWeekOffset((w) => w - 1)} className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg">
          <ChevronLeft size={18} />
        </button>
        <div className="text-center">
          <p className="font-semibold text-gray-900 dark:text-white">
            {weekOffset === 0 ? "This Week" : weekOffset === 1 ? "Next Week" : weekOffset === -1 ? "Last Week" : `Week of ${mondayDate}`}
          </p>
          <p className="text-xs text-gray-500 dark:text-slate-400">{fmt(mondayDate)} – {fmt(weekDates[6])}</p>
        </div>
        <button onClick={() => setWeekOffset((w) => w + 1)} className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg">
          <ChevronRight size={18} />
        </button>
      </div>

      {loading ? (
        <div className="text-center py-16 text-gray-500 dark:text-slate-400"><RefreshCw size={24} className="animate-spin mx-auto mb-2" /> Loading roster…</div>
      ) : !roster ? (
        <div className="text-center py-16 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700">
          <Calendar size={40} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
          <p className="text-gray-500 dark:text-slate-400 mb-4">No roster created for this week yet.</p>
          <button onClick={createRoster} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700">
            Create Roster for This Week
          </button>
        </div>
      ) : (
        <>
          {/* Pay Summary */}
          {paySummary && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                { label: "Total Shifts", value: paySummary.totalShifts, icon: Calendar, suffix: "" },
                { label: "Total Hours", value: paySummary.totalHours, icon: Clock, suffix: "h" },
                { label: "Ordinary Pay", value: formatCurrency(paySummary.totalOrdinaryPay), icon: DollarSign, suffix: "" },
                { label: "Penalty Pay", value: formatCurrency(paySummary.totalPenaltyPay), icon: Star, suffix: "" },
                { label: "Gross Payroll", value: formatCurrency(paySummary.totalGross), icon: DollarSign, suffix: "", highlight: true },
              ].map((c) => (
                <div key={c.label} className={`p-4 rounded-xl border shadow-sm ${c.highlight ? "bg-blue-600 text-white border-blue-600" : "bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700"}`}>
                  <p className={`text-xs uppercase font-medium ${c.highlight ? "text-blue-100" : "text-gray-500 dark:text-slate-400"}`}>{c.label}</p>
                  <p className={`text-xl font-bold mt-1 ${c.highlight ? "text-white" : "text-gray-900 dark:text-white"}`}>{c.value}{c.suffix}</p>
                </div>
              ))}
            </div>
          )}

          {/* Roster Status Banner */}
          {roster.status === "draft" ? (
            <div className="flex items-start gap-3 p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl">
              <AlertCircle size={18} className="text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Draft — not yet sent to staff</p>
                <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                  Keep building this roster. When it's ready, use "Save &amp; Send to Staff" below to publish it and notify everyone at once.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700 rounded-xl">
              <Check size={16} className="text-green-500 shrink-0" />
              <div className="flex-1">
                <p className="text-sm font-semibold text-green-800 dark:text-green-300">
                  Sent to staff
                  {roster.sentAt && (
                    <span className="font-normal text-green-600 dark:text-green-400 ml-2">
                      on {new Date(roster.sentAt).toLocaleString("en-AU", { day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })}
                    </span>
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Unsent changes warning */}
          {hasUnsentChanges && (
            <div className="flex items-start gap-3 p-4 bg-amber-50 dark:bg-amber-900/20 border border-amber-300 dark:border-amber-600 rounded-xl">
              <AlertCircle size={18} className="text-amber-500 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Roster updated since last send</p>
                <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                  Staff have not been notified of these changes. Use "Resend to Staff" below to send the updated schedule.
                </p>
              </div>
            </div>
          )}

          {/* Grid: Staff × Days */}
          <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm overflow-x-auto">
            <table className="w-full text-sm border-collapse" style={{ minWidth: "900px" }}>
              <thead>
                <tr>
                  <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400 border-b border-gray-200 dark:border-slate-700 w-40">Staff</th>
                  {DAYS.map((day, i) => {
                    const dateStr = weekDates[i];
                    const isWeekend = i >= 5;
                    return (
                      <th key={day} className={`py-3 px-2 text-center font-medium border-b border-gray-200 dark:border-slate-700 ${isWeekend ? "text-blue-600 dark:text-blue-400" : "text-gray-500 dark:text-slate-400"}`}>
                        <div>{day.slice(0, 3)}</div>
                        <div className="text-xs font-normal">{fmt(dateStr)}</div>
                      </th>
                    );
                  })}
                  <th className="py-3 px-3 text-right font-medium text-gray-500 dark:text-slate-400 border-b border-gray-200 dark:border-slate-700">Week Hrs</th>
                </tr>
              </thead>
              <tbody>
                {allStaff.map((member) => {
                  const memberPay = paySummary?.byStaff?.find((s) => s.staffId === member.id);
                  return (
                    <tr key={member.id} className="border-b border-gray-100 dark:border-slate-700/50">
                      <td className="py-2 px-4">
                        <p className="font-medium text-gray-900 dark:text-white text-xs">{member.name}</p>
                        <p className="text-xs text-gray-400 dark:text-slate-500 capitalize">{member.role.replace("-", " ")}</p>
                        <p className="text-xs text-gray-400 dark:text-slate-500">${member.baseHourlyRate}/hr</p>
                      </td>
                      {weekDates.map((dateStr, di) => {
                        const key = `${member.id}-${dateStr}`;
                        const shift = shiftsGrid[key];
                        const dayType = di >= 5 ? (di === 6 ? "sunday" : "saturday") : "weekday";
                        return (
                          <td key={dateStr} className={`py-1 px-1 align-top ${DAY_COLORS[dayType]}`} style={{ minWidth: "110px" }}>
                            {shift ? (
                              <div className="relative group rounded-lg border border-gray-200 dark:border-slate-600 p-1.5 bg-white dark:bg-slate-800 shadow-sm">
                                <div className="flex justify-between items-start">
                                  <div>
                                    <p className="text-xs font-semibold text-gray-900 dark:text-white">{shift.pay?.startTime}–{shift.pay?.endTime}</p>
                                    <p className="text-xs text-gray-500 dark:text-slate-400">{shift.pay?.hoursWorked}h</p>
                                  </div>
                                  <div className="opacity-0 group-hover:opacity-100 flex gap-0.5 transition-opacity">
                                    <button
                                      onClick={() => openEditShift(shift, member.name)}
                                      className="p-0.5 text-blue-400 hover:text-blue-600"
                                      title="Edit shift"
                                    >
                                      <Pencil size={11} />
                                    </button>
                                    <button
                                      onClick={() => handleDeleteShift(shift.id)}
                                      className="p-0.5 text-red-400 hover:text-red-600"
                                      title="Delete shift"
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                </div>
                                {shift.pay?.penaltyLabel && (
                                  <span className={`text-xs px-1.5 py-0.5 rounded-full font-medium mt-1 inline-block ${PENALTY_PILL[shift.pay.penaltyLabel] || "bg-gray-100 text-gray-600"}`}>
                                    {shift.pay.multiplier}×
                                  </span>
                                )}
                                {shift.isPublicHoliday && (
                                  <p className="text-xs text-red-500 font-medium mt-0.5">🎌 {shift.holidayName}</p>
                                )}
                                {shift.note && (
                                  <p className="text-xs text-gray-400 dark:text-slate-500 italic mt-0.5 truncate" title={shift.note}>{shift.note}</p>
                                )}
                              </div>
                            ) : (
                              <button
                                onClick={() => { openAddShift(dateStr); setShiftForm((f) => ({ ...f, staffId: member.id })); }}
                                className="w-full h-12 border-2 border-dashed border-gray-200 dark:border-slate-700 rounded-lg text-gray-300 dark:text-slate-600 hover:border-blue-400 hover:text-blue-400 transition-colors flex items-center justify-center"
                              >
                                <Plus size={14} />
                              </button>
                            )}
                          </td>
                        );
                      })}
                      <td className="py-2 px-3 text-right">
                        {memberPay ? (
                          <p className="text-sm font-bold text-gray-900 dark:text-white">{memberPay.hours}h</p>
                        ) : <span className="text-xs text-gray-300 dark:text-slate-600">—</span>}
                      </td>
                    </tr>
                  );
                })}
                {allStaff.length === 0 && (
                  <tr><td colSpan={9} className="py-8 text-center text-gray-400 dark:text-slate-500">No staff found. Add staff members first.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Roster Actions Panel */}
          <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm p-5 space-y-4">
            <h3 className="font-semibold text-gray-900 dark:text-white text-sm">Roster Actions</h3>

            {/* Manager note */}
            <div>
              <label className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">
                Note to Staff <span className="text-gray-400 dark:text-slate-500 font-normal">(optional — included in the email)</span>
              </label>
              {roster.status === "sent" ? (
                roster.note ? (
                  <p className="text-sm text-gray-700 dark:text-slate-300 bg-gray-50 dark:bg-slate-700/50 rounded-lg px-3 py-2 border border-gray-200 dark:border-slate-600">{roster.note}</p>
                ) : (
                  <p className="text-sm text-gray-400 dark:text-slate-500 italic">No note was added.</p>
                )
              ) : (
                <textarea
                  rows={2}
                  value={rosterNote}
                  onChange={(e) => setRosterNote(e.target.value)}
                  onBlur={handleNoteBlur}
                  placeholder="e.g. Please arrive 10 minutes early on Monday for the staff briefing."
                  maxLength={400}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white resize-none placeholder-gray-400 dark:placeholder-slate-500"
                />
              )}
            </div>

            {/* Send result feedback */}
            {sendResult && (
              <div className={`flex items-center gap-2 p-3 rounded-lg text-sm ${sendResult.ok ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400" : "bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400"}`}>
                {sendResult.ok ? <Check size={15} /> : <AlertCircle size={15} />}
                {sendResult.message}
              </div>
            )}

            {/* Action buttons */}
            {roster.status !== "sent" || sendingEmail ? (
              <div className="flex flex-col sm:flex-row gap-3">
                {!confirmSend ? (
                  <button
                    onClick={() => setConfirmSend(true)}
                    disabled={!roster.shifts?.length}
                    className="flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
                  >
                    <Send size={14} /> Save &amp; Send to Staff
                  </button>
                ) : (
                  <div className="flex-1 flex flex-col gap-2 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-lg">
                    <p className="text-sm font-semibold text-blue-800 dark:text-blue-300">
                      Send roster to {rosteredStaffCount} staff member{rosteredStaffCount !== 1 ? "s" : ""}?
                    </p>
                    <p className="text-xs text-blue-700 dark:text-blue-400">
                      Each person will receive an email with their shifts for the week of <strong>{mondayDate}</strong>. This cannot be undone.
                    </p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setConfirmSend(false)}
                        disabled={sendingEmail}
                        className="px-3 py-1.5 border border-blue-300 dark:border-blue-600 text-blue-700 dark:text-blue-300 rounded-lg text-xs disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleSendRoster}
                        disabled={sendingEmail}
                        className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-semibold hover:bg-blue-700 disabled:opacity-75 flex items-center gap-1.5"
                      >
                        {sendingEmail ? <><RefreshCw size={12} className="animate-spin" /> Sending…</> : <><Send size={12} /> Yes, Send Now</>}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Resend option for already-sent rosters */
              <div className="flex items-center gap-3">
                <span className="text-sm text-gray-500 dark:text-slate-400">Need to make a correction?</span>
                {!confirmSend ? (
                  <button
                    onClick={() => setConfirmSend(true)}
                    className="flex items-center gap-2 px-4 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-slate-700"
                  >
                    <Send size={14} /> Resend to Staff
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-600 dark:text-slate-400">Resend the updated roster?</span>
                    <button onClick={() => setConfirmSend(false)} className="px-3 py-1.5 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-xs">Cancel</button>
                    <button
                      onClick={handleSendRoster}
                      className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-semibold hover:bg-blue-700 flex items-center gap-1.5"
                    >
                      Yes, Resend
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Per-staff Pay Breakdown */}
          {paySummary?.byStaff?.length > 0 && (
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm p-4">
              <h3 className="font-bold text-gray-900 dark:text-white mb-3">Pay Breakdown by Staff</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-slate-700">
                      <th className="text-left py-2 px-3 font-medium text-gray-500 dark:text-slate-400">Name</th>
                      <th className="text-left py-2 px-3 font-medium text-gray-500 dark:text-slate-400">Type</th>
                      <th className="text-right py-2 px-3 font-medium text-gray-500 dark:text-slate-400">Shifts</th>
                      <th className="text-right py-2 px-3 font-medium text-gray-500 dark:text-slate-400">Hours</th>
                      <th className="text-right py-2 px-3 font-medium text-gray-500 dark:text-slate-400">Base Rate</th>
                      <th className="text-right py-2 px-3 font-medium text-gray-500 dark:text-slate-400">Gross Pay</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paySummary.byStaff.map((s) => (
                      <tr key={s.staffId} className="border-b border-gray-100 dark:border-slate-700/50">
                        <td className="py-2 px-3 font-medium text-gray-900 dark:text-white">{s.name}</td>
                        <td className="py-2 px-3 capitalize text-gray-500 dark:text-slate-400">{s.employmentType}</td>
                        <td className="py-2 px-3 text-right text-gray-700 dark:text-slate-300">{s.shifts}</td>
                        <td className="py-2 px-3 text-right text-gray-700 dark:text-slate-300">{s.hours}h</td>
                        <td className="py-2 px-3 text-right text-gray-700 dark:text-slate-300">{formatCurrency(s.baseHourlyRate)}/hr</td>
                        <td className="py-2 px-3 text-right font-bold text-green-600 dark:text-green-400">{formatCurrency(s.grossPay)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Add / Edit Shift Modal */}
      {shiftModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-slate-700">
              <div>
                <h2 className="font-bold text-gray-900 dark:text-white">
                  {shiftModal.mode === "edit" ? "Edit Shift" : "Add Shift"}
                </h2>
                <p className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">{shiftModal.date}</p>
              </div>
              <button onClick={() => setShiftModal(null)} className="p-1.5 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg"><X size={16} /></button>
            </div>
            <form onSubmit={handleShiftSubmit} className="p-5 space-y-4">
              {shiftError && (
                <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-lg text-sm">
                  <AlertCircle size={14} /> {shiftError}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">Staff Member</label>
                {shiftModal.mode === "edit" ? (
                  <div className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-600 bg-gray-50 dark:bg-slate-700/50 text-sm text-gray-700 dark:text-slate-300">
                    {shiftModal.staffName}
                    <span className="ml-2 text-xs text-gray-400 dark:text-slate-500">(cannot change)</span>
                  </div>
                ) : (
                  <select required value={shiftForm.staffId} onChange={(e) => setShiftForm({ ...shiftForm, staffId: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white">
                    <option value="">Select staff…</option>
                    {allStaff.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} ({s.role.replace("-", " ")}, {s.employmentType})</option>
                    ))}
                  </select>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">Start Time</label>
                  <input type="time" required value={shiftForm.startTime} onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">End Time</label>
                  <input type="time" required value={shiftForm.endTime} onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">Break (minutes)</label>
                <select value={shiftForm.breakMinutes} onChange={(e) => setShiftForm({ ...shiftForm, breakMinutes: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white">
                  {[0, 10, 15, 20, 30, 45, 60].map((m) => (
                    <option key={m} value={m}>{m === 0 ? "No break" : `${m} min`}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">Note (optional)</label>
                <input value={shiftForm.note} onChange={(e) => setShiftForm({ ...shiftForm, note: e.target.value })}
                  placeholder="e.g. Opening shift, cover for sick leave…"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white" />
              </div>
              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => setShiftModal(null)}
                  className="flex-1 py-2.5 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm">Cancel</button>
                <button type="submit" disabled={shiftLoading}
                  className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2">
                  {shiftLoading
                    ? (shiftModal.mode === "edit" ? "Saving…" : "Adding…")
                    : <><Check size={15} /> {shiftModal.mode === "edit" ? "Save Changes" : "Add Shift"}</>
                  }
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Request Availability Modal */}
      {availModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-w-md">
            <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-slate-700">
              <h2 className="font-bold text-gray-900 dark:text-white">Request Staff Availability</h2>
              <button onClick={() => { setAvailModal(false); setAvailResult(null); }} className="p-1.5 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg"><X size={16} /></button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-gray-600 dark:text-slate-400">
                Staff will receive an email directing them to the Staff Portal to submit their availability. Make sure each staff member has a portal password set up.
              </p>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">Week Starting (Monday) *</label>
                <input type="date" value={availWeek} onChange={(e) => setAvailWeek(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">Message to Staff (optional)</label>
                <textarea rows={3} value={availMsg} onChange={(e) => setAvailMsg(e.target.value)}
                  placeholder="e.g. Please submit by Friday 5pm"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white resize-none" />
              </div>

              {availResult && (
                <div className={`p-3 rounded-lg text-sm ${availResult.ok ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400" : "bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400"}`}>
                  <p className="font-semibold">{availResult.ok ? "✓ " : "✗ "}{availResult.message}</p>
                </div>
              )}

              <div className="flex gap-3">
                <button onClick={() => { setAvailModal(false); setAvailResult(null); }}
                  className="flex-1 py-2.5 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm">Close</button>
                <button onClick={handleRequestAvailability} disabled={availSending || !availWeek}
                  className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2">
                  {availSending ? "Sending…" : <><Mail size={15} /> Send Reminders</>}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
