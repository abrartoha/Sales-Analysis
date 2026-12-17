import { useApp } from "../context/AppContext";

const ranges = [
  { value: "today", label: "Today" },
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "year", label: "This Year" },
];

export default function DateRangeSelector() {
  const { dateRange, setDateRange } = useApp();

  return (
    <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1">
      {ranges.map((r) => (
        <button
          key={r.value}
          onClick={() => setDateRange(r.value)}
          className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
            dateRange === r.value
              ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm"
              : "text-gray-600 dark:text-slate-400 hover:text-gray-900"
          }`}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}
