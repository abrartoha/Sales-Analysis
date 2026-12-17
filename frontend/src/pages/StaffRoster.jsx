import { useState, useEffect, useCallback } from "react";
import { CalendarDays, Clock, RefreshCw, ChevronDown, ChevronUp } from "lucide-react";
import { staffGet } from "../api/staffClient";

function fmtDate(dateStr) {
  return new Date(dateStr + "T12:00:00").toLocaleDateString("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
}

function fmtWeek(start, end) {
  return `${new Date(start + "T12:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" })} – ${new Date(end + "T12:00:00").toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" })}`;
}

function ShiftCard({ shift }) {
  const [sh, sm] = shift.startTime.split(":").map(Number);
  const [eh, em] = shift.endTime.split(":").map(Number);
  const mins = Math.max(0, eh * 60 + em - (sh * 60 + sm) - (shift.breakMinutes || 0));
  const hrs = (mins / 60).toFixed(1);

  return (
    <div className="flex items-start gap-3 py-3 border-b last:border-0 border-gray-100 dark:border-slate-700/50">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-gray-900 dark:text-white">{fmtDate(shift.date)}</p>
        <p className="text-sm text-gray-600 dark:text-slate-300 mt-0.5">
          {shift.startTime} – {shift.endTime}
          {shift.breakMinutes > 0 && (
            <span className="text-xs text-gray-500 dark:text-slate-400 ml-2">
              ({shift.breakMinutes} min break)
            </span>
          )}
        </p>
        {shift.isPublicHoliday && (
          <p className="text-xs text-red-600 font-medium mt-0.5">Public holiday: {shift.holidayName}</p>
        )}
        {shift.note && (
          <p className="text-xs text-gray-500 dark:text-slate-400 italic mt-0.5">{shift.note}</p>
        )}
      </div>
      <div className="text-right shrink-0">
        <p className="text-sm font-bold text-gray-900 dark:text-white">{hrs}h</p>
        <div className="flex items-center gap-0.5 text-xs text-gray-500 dark:text-slate-400 mt-0.5">
          <Clock size={10} />
          <span>{hrs}h work</span>
        </div>
      </div>
    </div>
  );
}

function WeekBlock({ week, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const totalMins = week.shifts.reduce((sum, s) => {
    const [sh, sm] = s.startTime.split(":").map(Number);
    const [eh, em] = s.endTime.split(":").map(Number);
    return sum + Math.max(0, eh * 60 + em - (sh * 60 + sm) - (s.breakMinutes || 0));
  }, 0);
  const totalHrs = (totalMins / 60).toFixed(1);

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-5 py-4 hover:bg-gray-50 dark:hover:bg-slate-700/50 transition-colors"
      >
        <div className="text-left">
          <p className="text-sm font-semibold text-gray-900 dark:text-white">
            {fmtWeek(week.weekStartDate, week.weekEndDate)}
          </p>
          <p className="text-xs text-gray-600 dark:text-slate-400 mt-0.5">
            {week.branch && `${week.branch} · `}
            {week.shifts.length} shift{week.shifts.length !== 1 ? "s" : ""} · {totalHrs}h total
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold text-gray-700 dark:text-slate-300">{totalHrs}h</span>
          {open ? (
            <ChevronUp size={16} className="text-gray-500" />
          ) : (
            <ChevronDown size={16} className="text-gray-500" />
          )}
        </div>
      </button>

      {open && (
        <div className="px-5 pb-4">
          {week.note && (
            <div className="mb-3 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-lg text-xs text-blue-700 dark:text-blue-300">
              <span className="font-semibold">Manager note:</span> {week.note}
            </div>
          )}
          {week.shifts
            .slice()
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((s) => (
              <ShiftCard key={s.id} shift={s} />
            ))}
        </div>
      )}
    </div>
  );
}

export default function StaffRoster() {
  const [upcoming, setUpcoming] = useState([]);
  const [past, setPast] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showPast, setShowPast] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await staffGet("/api/staff-portal/roster");
      setUpcoming(data.upcoming || []);
      setPast(data.past || []);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">My Roster</h1>
        <p className="text-sm text-gray-600 dark:text-slate-400 mt-0.5">Your upcoming and past shifts</p>
      </div>

      {loading ? (
        <div className="text-center py-16 text-gray-500 dark:text-slate-400">
          <RefreshCw size={24} className="animate-spin mx-auto mb-2" /> Loading…
        </div>
      ) : (
        <>
          {/* Upcoming */}
          <section>
            <h2 className="text-sm font-semibold text-gray-600 dark:text-slate-400 uppercase tracking-wider mb-3">
              Upcoming
            </h2>
            {upcoming.length === 0 ? (
              <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 py-12 text-center">
                <CalendarDays size={32} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
                <p className="text-gray-600 dark:text-slate-400 text-sm">No upcoming shifts scheduled.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {upcoming.map((w, i) => (
                  <WeekBlock key={w.rosterId} week={w} defaultOpen={i === 0} />
                ))}
              </div>
            )}
          </section>

          {/* Past */}
          {past.length > 0 && (
            <section>
              <button
                onClick={() => setShowPast((v) => !v)}
                className="flex items-center gap-2 text-sm font-semibold text-gray-600 dark:text-slate-400 uppercase tracking-wider mb-3 hover:text-gray-700 dark:hover:text-slate-200 transition-colors"
              >
                Past Shifts ({past.length} week{past.length !== 1 ? "s" : ""})
                {showPast ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              {showPast && (
                <div className="space-y-3">
                  {past.map((w) => (
                    <WeekBlock key={w.rosterId} week={w} />
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
