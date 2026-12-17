import { addDays } from "../utils/dates";
import { classNames, formatDate } from "../utils/format";
import { WEEK_DAYS } from "./weekAvailability";

const timeInput =
  "w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-2 py-1.5 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500";

/**
 * Day-by-day answer to "which days can you work this week?".
 * Used by the staff portal and by the one-time link sent by email.
 */
export default function WeekAvailabilityFields({ weekStart, value, onChange, disabled = false }) {
  const setDay = (day, changes) => onChange({ ...value, [day]: { ...value[day], ...changes } });

  return (
    <div className="space-y-2">
      {WEEK_DAYS.map((day, index) => {
        const answer = value[day];
        const date = weekStart
          ? formatDate(addDays(weekStart, index), { day: "numeric", month: "short" })
          : null;
        return (
          <div
            key={day}
            className={classNames(
              "rounded-xl border px-3 py-2.5 transition-colors",
              answer.available
                ? "border-green-300 bg-green-50/60 dark:border-green-600/60 dark:bg-green-900/15"
                : "border-gray-200 bg-white dark:border-slate-700 dark:bg-slate-800/60",
            )}
          >
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={answer.available}
                disabled={disabled}
                onChange={(event) => setDay(day, { available: event.target.checked })}
                className="h-4 w-4 rounded border-gray-300 text-green-700 dark:text-green-400 focus:ring-green-500"
              />
              <span className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">
                {day}
                {date && <span className="ml-2 font-normal text-gray-600 dark:text-slate-400">{date}</span>}
              </span>
              <span
                className={classNames(
                  "text-xs font-medium",
                  answer.available
                    ? "text-green-700 dark:text-green-400"
                    : "text-gray-500 dark:text-slate-400",
                )}
              >
                {answer.available ? "Can work" : "Not available"}
              </span>
            </label>

            {answer.available && (
              <div className="grid grid-cols-2 sm:grid-cols-[7rem_7rem_1fr] gap-2 mt-2.5 pl-7">
                <label className="text-xs text-gray-600 dark:text-slate-400">
                  Preferred start
                  <input
                    type="time"
                    value={answer.preferredStart}
                    disabled={disabled}
                    onChange={(event) => setDay(day, { preferredStart: event.target.value })}
                    className={classNames(timeInput, "mt-1")}
                  />
                </label>
                <label className="text-xs text-gray-600 dark:text-slate-400">
                  Preferred finish
                  <input
                    type="time"
                    value={answer.preferredEnd}
                    disabled={disabled}
                    onChange={(event) => setDay(day, { preferredEnd: event.target.value })}
                    className={classNames(timeInput, "mt-1")}
                  />
                </label>
                <label className="col-span-2 sm:col-span-1 text-xs text-gray-600 dark:text-slate-400">
                  Note
                  <input
                    type="text"
                    maxLength={200}
                    value={answer.notes}
                    disabled={disabled}
                    onChange={(event) => setDay(day, { notes: event.target.value })}
                    placeholder="e.g. Have to leave by 3 pm"
                    className={classNames(timeInput, "mt-1")}
                  />
                </label>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
