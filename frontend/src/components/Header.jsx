import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Info,
  KeyRound,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { useAuth } from "../context/AuthContext";
import { timeAgo } from "../utils/format";
import ChangePasswordModal from "./ChangePasswordModal";

const SEVERITY = {
  critical: { icon: AlertTriangle, tone: "text-red-600 dark:text-red-400" },
  warning: { icon: AlertTriangle, tone: "text-amber-500" },
  success: { icon: CheckCircle2, tone: "text-green-500" },
  info: { icon: Info, tone: "text-blue-600 dark:text-blue-400" },
};

/** Close a dropdown when the user clicks elsewhere or presses Escape. */
function useDismiss(ref, onDismiss) {
  useEffect(() => {
    const onPointerDown = (event) => {
      if (ref.current && !ref.current.contains(event.target)) onDismiss();
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") onDismiss();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [ref, onDismiss]);
}

export default function Header() {
  const { darkMode, toggleDarkMode, alerts, unreadAlerts, markAlertRead, markAllRead, toggleMobileSidebar } =
    useApp();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [question, setQuestion] = useState("");
  const [showAlerts, setShowAlerts] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const alertsRef = useRef(null);
  const accountRef = useRef(null);
  useDismiss(alertsRef, () => setShowAlerts(false));
  useDismiss(accountRef, () => setShowAccount(false));

  const initials = (user?.name ?? "?")
    .split(/\s+/)
    .map((word) => word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  function ask(event) {
    event.preventDefault();
    const text = question.trim();
    if (!text) return;
    navigate("/chat", { state: { question: text } });
    setQuestion("");
  }

  function openAlert(alert) {
    if (!alert.read) markAlertRead(alert.id);
    setShowAlerts(false);
    if (alert.link) navigate(alert.link);
  }

  return (
    <header className="bg-white dark:bg-slate-800 shadow-sm border-b border-gray-200 dark:border-slate-700 px-4 py-3 flex items-center gap-3">
      <button
        type="button"
        onClick={toggleMobileSidebar}
        className="md:hidden p-2 text-gray-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg shrink-0"
        aria-label="Open menu"
      >
        <Menu size={20} />
      </button>

      <form
        onSubmit={ask}
        role="search"
        className="flex items-center bg-gray-100 dark:bg-slate-700 rounded-lg px-3 py-2 flex-1 max-w-md min-w-0"
      >
        <Search size={16} className="text-gray-600 dark:text-slate-400 mr-2 shrink-0" />
        <input
          type="text"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          maxLength={2000}
          aria-label="Ask a question about your business"
          placeholder="Ask: how are sales this week?"
          className="bg-transparent border-none outline-none w-full text-sm text-gray-800 dark:text-white placeholder-gray-400"
        />
      </form>

      <div className="flex-1" />

      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={toggleDarkMode}
          className="p-2 text-gray-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-full"
          aria-label={darkMode ? "Use light theme" : "Use dark theme"}
        >
          {darkMode ? <Sun size={20} /> : <Moon size={20} />}
        </button>

        <div className="relative" ref={alertsRef}>
          <button
            type="button"
            onClick={() => setShowAlerts((value) => !value)}
            className="relative p-2 text-gray-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-full"
            aria-expanded={showAlerts}
          >
            {/* Named by its hidden text, so the name and what is shown never disagree. */}
            <Bell size={20} aria-hidden="true" />
            <span className="sr-only">
              {unreadAlerts ? `Notifications, ${unreadAlerts} unread` : "Notifications"}
            </span>
            {unreadAlerts > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 bg-red-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center"
              >
                {unreadAlerts > 9 ? "9+" : unreadAlerts}
              </span>
            )}
          </button>

          {showAlerts && (
            <div className="absolute right-0 top-12 w-96 max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-800 rounded-lg shadow-xl border border-gray-200 dark:border-slate-700 z-50">
              <div className="p-3 border-b border-gray-200 dark:border-slate-700 flex justify-between items-center">
                <span className="font-semibold text-sm text-gray-800 dark:text-white">Notifications</span>
                {unreadAlerts > 0 && (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <ul className="max-h-96 overflow-y-auto">
                {alerts.length === 0 && (
                  <li className="p-6 text-sm text-gray-600 dark:text-slate-400 text-center">
                    Nothing needs your attention.
                  </li>
                )}
                {alerts.map((alert) => {
                  const { icon: Icon, tone } = SEVERITY[alert.severity] ?? SEVERITY.info;
                  return (
                    <li
                      key={alert.id}
                      className="border-b border-gray-100 dark:border-slate-700 last:border-0"
                    >
                      <button
                        type="button"
                        onClick={() => openAlert(alert)}
                        className={`w-full text-left p-3 flex gap-3 hover:bg-gray-50 dark:hover:bg-slate-700 ${alert.read ? "opacity-60" : ""}`}
                      >
                        <Icon size={18} className={`${tone} shrink-0 mt-0.5`} />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-gray-800 dark:text-white">
                            {alert.title}
                          </span>
                          <span className="block text-xs text-gray-600 dark:text-slate-400 mt-0.5">
                            {alert.message}
                          </span>
                          <span className="block text-xs text-gray-500 dark:text-slate-400 mt-1">
                            {timeAgo(alert.createdAt)}
                          </span>
                        </span>
                        {!alert.read && (
                          <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0 mt-1.5">
                            <span className="sr-only">Unread</span>
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        <div className="relative" ref={accountRef}>
          <button
            type="button"
            onClick={() => setShowAccount((value) => !value)}
            className="w-9 h-9 bg-blue-600 rounded-full flex items-center justify-center text-white font-bold text-sm"
            aria-expanded={showAccount}
          >
            <span aria-hidden="true">{initials}</span>
            <span className="sr-only">Account menu</span>
          </button>
          {showAccount && (
            <div className="absolute right-0 top-12 w-60 bg-white dark:bg-slate-800 rounded-lg shadow-xl border border-gray-200 dark:border-slate-700 z-50 py-1">
              <div className="px-4 py-3 border-b border-gray-200 dark:border-slate-700">
                <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{user?.name}</p>
                <p className="text-xs text-gray-600 dark:text-slate-400 truncate">{user?.email}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAccount(false);
                  setChangingPassword(true);
                }}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700"
              >
                <KeyRound size={16} /> Change password
              </button>
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-gray-50 dark:hover:bg-slate-700"
              >
                <LogOut size={16} /> Sign out
              </button>
            </div>
          )}
        </div>
      </div>

      <ChangePasswordModal open={changingPassword} onClose={() => setChangingPassword(false)} />
    </header>
  );
}
