import { NavLink, Routes, Route, Navigate } from "react-router-dom";
import { Coffee, CalendarDays, ClipboardList, LogOut, Menu, X } from "lucide-react";
import { useState } from "react";
import { useStaffAuth } from "../context/StaffAuthContext";
import StaffAvailability from "./StaffAvailability";
import StaffRoster from "./StaffRoster";

const NAV = [
  { path: "/staff_login/availability", icon: ClipboardList, label: "My Availability" },
  { path: "/staff_login/roster", icon: CalendarDays, label: "My Roster" },
];

export default function StaffPortal() {
  const { staffUser, logout } = useStaffAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex h-screen bg-gray-50 dark:bg-slate-900 font-sans">
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 md:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed inset-y-0 left-0 z-50 w-64 bg-white dark:bg-slate-800 border-r border-gray-200 dark:border-slate-700
          flex flex-col transition-transform duration-200
          md:relative md:translate-x-0
          ${mobileOpen ? "translate-x-0" : "-translate-x-full"}
        `}
      >
        {/* Logo */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-gray-200 dark:border-slate-700">
          <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center shrink-0">
            <Coffee size={16} className="text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-gray-900 dark:text-white truncate">InsightBrew</p>
            <p className="text-xs text-gray-600 dark:text-slate-400 truncate">Staff Portal</p>
          </div>
          <button
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
            className="ml-auto md:hidden p-1 text-gray-500 hover:text-gray-600 dark:hover:text-slate-200"
          >
            <X size={18} />
          </button>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV.map(({ path, icon: Icon, label }) => (
            <NavLink
              key={path}
              to={path}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400"
                    : "text-gray-600 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-700 hover:text-gray-900 dark:hover:text-white"
                }`
              }
            >
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>

        {/* User + logout */}
        <div className="px-4 py-4 border-t border-gray-200 dark:border-slate-700">
          <p className="text-xs font-semibold text-gray-900 dark:text-white truncate">{staffUser?.name}</p>
          <p className="text-xs text-gray-500 dark:text-slate-400 truncate">{staffUser?.email}</p>
          <button
            onClick={logout}
            className="mt-3 flex items-center gap-2 text-xs text-red-600 hover:text-red-600 dark:hover:text-red-400"
          >
            <LogOut size={14} /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Mobile header */}
        <header className="md:hidden flex items-center gap-3 px-4 py-3 bg-white dark:bg-slate-800 border-b border-gray-200 dark:border-slate-700">
          <button
            aria-label="Open menu"
            onClick={() => setMobileOpen(true)}
            className="p-1.5 text-gray-600 hover:text-gray-700 dark:text-slate-400 dark:hover:text-white"
          >
            <Menu size={20} />
          </button>
          <span className="text-sm font-semibold text-gray-900 dark:text-white">Staff Portal</span>
          <span className="ml-auto text-sm text-gray-600 dark:text-slate-400">{staffUser?.name}</span>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <Routes>
            <Route path="availability" element={<StaffAvailability />} />
            <Route path="roster" element={<StaffRoster />} />
            <Route path="*" element={<Navigate to="availability" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
