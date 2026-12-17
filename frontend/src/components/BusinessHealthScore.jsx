import { Activity } from "lucide-react";

export default function BusinessHealthScore({ score }) {
  const getColor = () => {
    if (score >= 80)
      return {
        text: "text-green-600",
        bg: "bg-green-50 dark:bg-green-900/20",
        ring: "ring-green-200",
        bar: "bg-green-500",
      };
    if (score >= 60)
      return {
        text: "text-yellow-600",
        bg: "bg-yellow-50 dark:bg-yellow-900/20",
        ring: "ring-yellow-200",
        bar: "bg-yellow-500",
      };
    return {
      text: "text-red-600",
      bg: "bg-red-50 dark:bg-red-900/20",
      ring: "ring-red-200",
      bar: "bg-red-500",
    };
  };

  const colors = getColor();
  const label =
    score >= 80 ? "Excellent" : score >= 60 ? "Good" : "Needs Attention";

  return (
    <div
      className={`${colors.bg} p-4 rounded-xl border border-gray-200 dark:border-slate-700 flex items-center space-x-4`}
    >
      <div className="relative w-16 h-16">
        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 36 36">
          <path
            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
            fill="none"
            stroke="#e5e7eb"
            strokeWidth="3"
          />
          <path
            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeDasharray={`${score}, 100`}
            className={colors.text}
          />
        </svg>
        <span
          className={`absolute inset-0 flex items-center justify-center text-sm font-bold ${colors.text}`}
        >
          {score}
        </span>
      </div>
      <div>
        <p className="text-xs text-gray-500 dark:text-slate-400 uppercase font-semibold">
          Business Health
        </p>
        <p className={`text-lg font-bold ${colors.text}`}>{label}</p>
      </div>
    </div>
  );
}
