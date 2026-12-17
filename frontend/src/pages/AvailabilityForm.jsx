/**
 * The one-time availability form, reached from the personal link in a request
 * email (`/availability-form?token=…`). There is no sign-in: the token in the
 * link is the credential, it works once, and it expires.
 */
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { AlertCircle, Check, Coffee } from "lucide-react";
import WeekAvailabilityFields from "../components/WeekAvailabilityFields";
import { availableDays, weekFormValues, weekProblem } from "../components/weekAvailability";
import { Button, Spinner } from "../components/ui";
import { formatRange } from "../utils/format";

/** Call the public availability API. These endpoints take no session. */
async function callApi(path, options) {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Something went wrong. Please try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}

export default function AvailabilityForm() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token");

  // loading | form | submitted | unavailable
  const [view, setView] = useState(token ? "loading" : "unavailable");
  const [request, setRequest] = useState(null);
  const [values, setValues] = useState(() => weekFormValues(null));
  const [message, setMessage] = useState(
    token ? "" : "This page needs the personal link from your availability email.",
  );
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;
    callApi(`/api/availability/form?token=${encodeURIComponent(token)}`).then(
      (data) => {
        if (cancelled) return;
        setRequest(data);
        setValues(weekFormValues(data.existingAvailability));
        setView("form");
      },
      (err) => {
        if (cancelled) return;
        setMessage(err.message);
        setView("unavailable");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function submit(event) {
    event.preventDefault();
    const problem = weekProblem(values);
    if (problem) {
      setFormError(problem);
      return;
    }
    setFormError("");
    setSubmitting(true);
    try {
      await callApi("/api/availability/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, availability: values }),
      });
      setView("submitted");
    } catch (err) {
      // 410: the link was used or expired while the form was open.
      if (err.status === 410 || err.status === 404) {
        setMessage(err.message);
        setView("unavailable");
      } else {
        setFormError(err.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  const week = request ? formatRange({ from: request.requestedWeek, to: request.weekEndDate }) : "";
  const days = availableDays(values);

  return (
    // The form is always shown on the dark shell, whatever theme the dashboard uses.
    <div className="dark min-h-screen bg-slate-900 text-white flex flex-col">
      <header className="border-b border-slate-800 px-6 py-4">
        <div className="max-w-xl mx-auto flex items-center gap-2">
          <Coffee size={22} className="text-blue-400" />
          <span className="font-bold text-lg">InsightBrew</span>
          <span className="text-xs text-slate-400">Staff availability</span>
        </div>
      </header>

      <main className="flex-1 px-4 py-8 max-w-xl mx-auto w-full">
        {view === "loading" && <Spinner label="Loading your availability form" />}

        {view === "unavailable" && (
          <div className="text-center py-12">
            <AlertCircle size={40} className="mx-auto mb-3 text-amber-400" />
            <h1 className="text-xl font-bold mb-2">This link cannot be used</h1>
            <p className="text-slate-300 text-sm max-w-sm mx-auto">{message}</p>
            <Link to="/staff_login" className="inline-block mt-5 text-sm text-blue-400 hover:underline">
              Go to the staff portal
            </Link>
          </div>
        )}

        {view === "submitted" && (
          <div className="text-center py-12">
            <div className="w-16 h-16 bg-green-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <Check size={32} className="text-green-400" />
            </div>
            <h1 className="text-xl font-bold mb-2">Thanks, {request?.staffName?.split(" ")[0]}</h1>
            <p className="text-slate-300 text-sm max-w-sm mx-auto">
              Your availability for {week} has been sent to your manager. If your plans change before the week
              starts, you can update it from the staff portal.
            </p>
            <Link to="/staff_login" className="inline-block mt-5 text-sm text-blue-400 hover:underline">
              Go to the staff portal
            </Link>
          </div>
        )}

        {view === "form" && (
          <form onSubmit={submit} className="space-y-4">
            <div>
              <h1 className="text-xl font-bold">
                Hi {request.staffName.split(" ")[0]}, which days can you work?
              </h1>
              <p className="text-slate-300 text-sm mt-1">
                For the week of <span className="font-semibold text-white">{week}</span>. Tick each day you
                can work and add the hours you would prefer.
              </p>
            </div>

            {formError && (
              <p
                role="alert"
                className="flex items-center gap-2 p-3 bg-red-900/30 text-red-300 rounded-lg text-sm"
              >
                <AlertCircle size={16} className="shrink-0" /> {formError}
              </p>
            )}

            <WeekAvailabilityFields weekStart={request.requestedWeek} value={values} onChange={setValues} />

            <Button type="submit" loading={submitting} className="w-full py-3">
              {days === 0
                ? "Send: not available this week"
                : `Send availability (${days} day${days === 1 ? "" : "s"})`}
            </Button>
            <p className="text-center text-xs text-slate-500">
              This link is personal to you and works once. Please do not forward it.
            </p>
          </form>
        )}
      </main>
    </div>
  );
}
