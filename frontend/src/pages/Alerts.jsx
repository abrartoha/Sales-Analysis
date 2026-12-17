import { useState } from "react";
import {
  Bell,
  AlertTriangle,
  Info,
  CheckCircle,
  XCircle,
  Check,
} from "lucide-react";
import { useApp } from "../context/AppContext";

const typeStyles = {
  critical: {
    icon: XCircle,
    bg: "bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-800",
    iconColor: "text-red-500",
  },
  warning: {
    icon: AlertTriangle,
    bg: "bg-yellow-50 dark:bg-yellow-900/10 border-yellow-200 dark:border-yellow-800",
    iconColor: "text-yellow-500",
  },
  info: {
    icon: Info,
    bg: "bg-blue-50 dark:bg-blue-900/10 border-blue-200 dark:border-blue-800",
    iconColor: "text-blue-500",
  },
  success: {
    icon: CheckCircle,
    bg: "bg-green-50 dark:bg-green-900/10 border-green-200 dark:border-green-800",
    iconColor: "text-green-500",
  },
};

export default function Alerts() {
  const { alerts, markAlertRead, markAllRead } = useApp();
  const [filter, setFilter] = useState("all");

  const filtered = alerts.filter((a) => {
    if (filter === "unread") return !a.read;
    if (filter === "all") return true;
    return a.type === filter;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center">
            <Bell size={24} className="mr-2" /> Alerts & Notifications
          </h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            Stay on top of important business events
          </p>
        </div>
        <button
          onClick={markAllRead}
          className="flex items-center px-4 py-2 bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-300 rounded-lg text-sm hover:bg-gray-200 dark:hover:bg-slate-600"
        >
          <Check size={16} className="mr-2" /> Mark all as read
        </button>
      </div>

      <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1 overflow-x-auto">
        {["all", "unread", "critical", "warning", "info", "success"].map(
          (f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors capitalize ${filter === f ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm" : "text-gray-600 dark:text-slate-400"}`}
            >
              {f}
            </button>
          ),
        )}
      </div>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="bg-white dark:bg-slate-800 rounded-xl p-12 text-center border border-gray-200 dark:border-slate-700">
            <Bell size={40} className="text-gray-300 mx-auto mb-3" />
            <p className="text-gray-500">No alerts to show</p>
          </div>
        ) : (
          filtered.map((alert) => {
            const style = typeStyles[alert.type];
            const Icon = style.icon;
            return (
              <div
                key={alert.id}
                className={`flex items-start p-4 rounded-xl border ${style.bg} ${!alert.read ? "ring-2 ring-blue-200 dark:ring-blue-800" : "opacity-75"}`}
              >
                <Icon
                  size={20}
                  className={`${style.iconColor} mt-0.5 shrink-0`}
                />
                <div className="ml-3 flex-1">
                  <div className="flex justify-between items-start">
                    <h3 className="font-semibold text-sm text-gray-900 dark:text-white">
                      {alert.title}
                    </h3>
                    <span className="text-xs text-gray-400 ml-2 shrink-0">
                      {alert.time}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600 dark:text-slate-400 mt-1">
                    {alert.message}
                  </p>
                </div>
                {!alert.read && (
                  <button
                    onClick={() => markAlertRead(alert.id)}
                    className="ml-2 p-1 text-gray-400 hover:text-gray-600 shrink-0"
                    title="Mark as read"
                  >
                    <Check size={16} />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
