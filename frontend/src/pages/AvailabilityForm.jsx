/**
 * Public availability form — accessible WITHOUT authentication.
 * URL: /availability?token=<64-char-hex-token>
 *
 * This page is served to staff members who receive an email
 * with a unique link. No login required; the token is the auth.
 */
import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, AlertCircle, Clock, Coffee } from "lucide-react";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const DEFAULT_AVAIL = () =>
  Object.fromEntries(
    DAYS.map((d) => [d, { available: false, preferredStart: "07:00", preferredEnd: "15:00", notes: "" }]),
  );

export default function AvailabilityForm() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");

  const [state, setState] = useState("loading"); // loading | form | submitted | error | expired
  const [formInfo, setFormInfo] = useState(null);
  const [availability, setAvailability] = useState(DEFAULT_AVAIL());
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!token) {
      setState("error");
      setErrorMsg("No token provided. Please use the link from your email.");
      return;
    }

    fetch(`/api/availability/form?token=${encodeURIComponent(token)}`)
      .then((res) => {
        if (res.status === 410)
          return res.json().then((d) => {
            throw { expired: true, message: d.error };
          });
        if (!res.ok)
          return res.json().then((d) => {
            throw new Error(d.error || "Failed to load form.");
          });
        return res.json();
      })
      .then((data) => {
        setFormInfo(data);
        if (data.status === "submitted") {
          setState("submitted");
        } else {
          if (data.existingAvailability) setAvailability(data.existingAvailability);
          setState("form");
        }
      })
      .catch((err) => {
        if (err.expired) {
          setState("expired");
          setErrorMsg(err.message);
        } else {
          setState("error");
          setErrorMsg(err.message || "Something went wrong.");
        }
      });
  }, [token]);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg("");

    try {
      const res = await fetch("/api/availability/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, availability }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Submission failed.");
      setState("submitted");
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function setDay(day, field, value) {
    setAvailability((prev) => ({
      ...prev,
      [day]: { ...prev[day], [field]: value },
    }));
  }

  // ─── Loading ────────────────────────────────────────────────────────────────
  if (state === "loading") {
    return (
      <PageShell>
        <div className="text-center py-12">
          <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-slate-400 text-sm">Loading your availability form…</p>
        </div>
      </PageShell>
    );
  }

  // ─── Error ──────────────────────────────────────────────────────────────────
  if (state === "error" || state === "expired") {
    return (
      <PageShell>
        <div className="text-center py-12">
          <AlertCircle
            size={40}
            className={`mx-auto mb-3 ${state === "expired" ? "text-amber-500" : "text-red-500"}`}
          />
          <h2 className="text-xl font-bold text-white mb-2">
            {state === "expired" ? "Link Expired" : "Invalid Link"}
          </h2>
          <p className="text-slate-400 text-sm max-w-sm mx-auto">{errorMsg}</p>
          {state === "expired" && (
            <p className="text-slate-500 text-xs mt-3">
              Ask your manager to resend the availability request.
            </p>
          )}
        </div>
      </PageShell>
    );
  }

  // ─── Already Submitted ──────────────────────────────────────────────────────
  if (state === "submitted") {
    return (
      <PageShell>
        <div className="text-center py-12">
          <div className="w-16 h-16 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <Check size={32} className="text-green-400" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Availability Submitted!</h2>
          <p className="text-slate-400 text-sm max-w-sm mx-auto">
            Your availability for the week of{" "}
            <strong className="text-white">{formInfo?.requestedWeek}</strong> has been recorded. Your manager
            will be in touch with your roster.
          </p>
          <p className="text-slate-500 text-xs mt-4">You can close this tab.</p>
        </div>
      </PageShell>
    );
  }

  // ─── Form ───────────────────────────────────────────────────────────────────
  const availableCount = DAYS.filter((d) => availability[d]?.available).length;

  return (
    <PageShell>
      <div className="max-w-lg mx-auto">
        {/* Intro */}
        <div className="text-center mb-6">
          <h2 className="text-xl font-bold text-white">Hi {formInfo?.staffName}!</h2>
          <p className="text-slate-400 text-sm mt-1">
            Please submit your availability for the week of{" "}
            <span className="text-blue-400 font-semibold">{formInfo?.requestedWeek}</span> to{" "}
            <span className="text-blue-400 font-semibold">{formInfo?.weekEndDate}</span>.
          </p>
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 p-3 bg-red-900/30 text-red-400 rounded-lg text-sm mb-4">
            <AlertCircle size={16} /> {errorMsg}
          </div>
        )}

        {/* Summary bar */}
        <div className="flex items-center justify-between bg-slate-800 rounded-xl px-4 py-3 mb-4 border border-slate-700">
          <span className="text-sm text-slate-400">Days available this week:</span>
          <span
            className={`text-lg font-bold ${availableCount >= 3 ? "text-green-400" : availableCount > 0 ? "text-amber-400" : "text-red-400"}`}
          >
            {availableCount} / 7
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {DAYS.map((day, i) => {
            const avail = availability[day];
            const isWeekend = i >= 5;
            return (
              <div
                key={day}
                className={`rounded-xl border transition-all ${
                  avail.available
                    ? isWeekend
                      ? "border-blue-500/50 bg-blue-900/10"
                      : "border-green-500/50 bg-green-900/10"
                    : "border-slate-700 bg-slate-800/50"
                }`}
              >
                {/* Day header toggle */}
                <label className="flex items-center justify-between px-4 py-3 cursor-pointer">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${avail.available ? "bg-green-500 border-green-500" : "border-slate-600"}`}
                    >
                      {avail.available && <Check size={12} className="text-white" />}
                    </div>
                    <div>
                      <span className={`font-semibold ${isWeekend ? "text-blue-300" : "text-white"}`}>
                        {day}
                      </span>
                      {isWeekend && (
                        <span className="ml-2 text-xs bg-blue-900/50 text-blue-400 px-1.5 py-0.5 rounded">
                          Weekend
                        </span>
                      )}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={avail.available}
                    onChange={(e) => setDay(day, "available", e.target.checked)}
                  />
                  <span
                    className={`text-xs font-medium ${avail.available ? "text-green-400" : "text-slate-500"}`}
                  >
                    {avail.available ? "Available ✓" : "Not available"}
                  </span>
                </label>

                {/* Expanded time pickers */}
                {avail.available && (
                  <div className="px-4 pb-4 space-y-3 border-t border-slate-700/50">
                    <div className="grid grid-cols-2 gap-3 pt-3">
                      <div>
                        <label className="block text-xs text-slate-400 mb-1 flex items-center gap-1">
                          <Clock size={11} /> Preferred Start
                        </label>
                        <input
                          type="time"
                          value={avail.preferredStart}
                          onChange={(e) => setDay(day, "preferredStart", e.target.value)}
                          className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-400 mb-1 flex items-center gap-1">
                          <Clock size={11} /> Preferred End
                        </label>
                        <input
                          type="time"
                          value={avail.preferredEnd}
                          onChange={(e) => setDay(day, "preferredEnd", e.target.value)}
                          className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg text-sm text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Notes (optional)</label>
                      <input
                        type="text"
                        value={avail.notes}
                        onChange={(e) => setDay(day, "notes", e.target.value)}
                        placeholder="e.g. Can't start before 9am, need to leave by 3pm"
                        maxLength={200}
                        className="w-full px-3 py-2 bg-slate-700 border border-slate-600 rounded-lg text-sm text-white placeholder-slate-500"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          <div className="pt-2">
            <button
              type="submit"
              disabled={submitting || availableCount === 0}
              className="w-full py-3.5 bg-blue-600 text-white rounded-xl font-semibold text-sm hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
            >
              {submitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />{" "}
                  Submitting…
                </>
              ) : (
                <>
                  <Check size={16} /> Submit Availability
                </>
              )}
            </button>
            {availableCount === 0 && (
              <p className="text-center text-xs text-amber-400 mt-2">
                Please mark at least one day as available before submitting.
              </p>
            )}
          </div>

          <p className="text-center text-xs text-slate-500 pb-4">
            This link is unique to you and expires 7 days after it was sent. Do not share it.
          </p>
        </form>
      </div>
    </PageShell>
  );
}

function PageShell({ children }) {
  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col">
      {/* Header */}
      <header className="bg-gradient-to-r from-slate-900 to-blue-950 border-b border-slate-800 px-6 py-4">
        <div className="max-w-lg mx-auto flex items-center gap-2">
          <Coffee size={22} className="text-blue-400" />
          <div>
            <span className="font-bold text-white text-lg">InsightBrew</span>
            <span className="ml-2 text-xs text-slate-400">Staff Portal</span>
          </div>
        </div>
      </header>

      {/* Body */}
      <main className="flex-1 px-4 py-8 max-w-lg mx-auto w-full">{children}</main>

      {/* Footer */}
      <footer className="text-center py-4 text-xs text-slate-600 border-t border-slate-800">
        InsightBrew Cafes · Melbourne CBD · Fitzroy · South Yarra
      </footer>
    </div>
  );
}
