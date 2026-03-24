import { TrendingUp, TrendingDown } from "lucide-react";

export default function MetricCard({ title, value, trend, up, icon: Icon }) {
  return (
    <div className="bg-white dark:bg-slate-800 p-5 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
      <div className="flex justify-between items-start">
        <div>
          <p className="text-sm font-medium text-gray-500 dark:text-slate-400">
            {title}
          </p>
          <h3 className="text-2xl font-bold text-gray-900 dark:text-white mt-1">
            {value}
          </h3>
        </div>
        <div className="p-2 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg">
          {Icon && <Icon size={20} />}
        </div>
      </div>
      {trend && (
        <div className="mt-4 flex items-center text-sm">
          <span
            className={`flex items-center font-semibold ${up ? "text-green-600" : "text-red-500"}`}
          >
            {up ? (
              <TrendingUp size={16} className="mr-1" />
            ) : (
              <TrendingDown size={16} className="mr-1" />
            )}
            {trend}
          </span>
          <span className="text-gray-400 dark:text-slate-500 ml-2">
            vs last week
          </span>
        </div>
      )}
    </div>
  );
}
