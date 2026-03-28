import { NavLink } from "react-router-dom";
import { useApp } from "../context/AppContext";
import { useAuth } from "../context/AuthContext";
import {
  LayoutDashboard,
  Coffee,
  Users,
  BrainCircuit,
  Package,
  FileText,
  BarChart3,
  Bell,
  MessageSquare,
  Store,
  Megaphone,
  Menu,
  X,
  LogOut,
  UserCheck,
  CalendarDays,
  ShieldCheck,
  ClipboardList,
} from "lucide-react";

const navGroups = [
  {
    label: "Analytics",
    items: [
      { path: "/", icon: LayoutDashboard, label: "Dashboard" },
      { path: "/analytics", icon: BarChart3, label: "Analytics" },
      { path: "/ai-insights", icon: BrainCircuit, label: "AI Insights" },
      { path: "/chat", icon: MessageSquare, label: "Chat with Data" },
    ],
  },
  {
    label: "Operations",
    items: [
      { path: "/products", icon: Coffee, label: "Products" },
      { path: "/inventory", icon: Package, label: "Inventory" },
      { path: "/customers", icon: Users, label: "Customers" },
      { path: "/branches", icon: Store, label: "Branches" },
    ],
  },
  {
    label: "Staff",
    items: [
      { path: "/staff", icon: UserCheck, label: "Staff Management" },
      { path: "/roster", icon: CalendarDays, label: "Roster Planner" },
      { path: "/availability", icon: ClipboardList, label: "Availability" },
    ],
  },
  {
    label: "Finance & Compliance",
    items: [
      { path: "/compliance", icon: ShieldCheck, label: "Compliance & Tax" },
      { path: "/invoices", icon: FileText, label: "Invoices" },
      { path: "/reports", icon: FileText, label: "Reports" },
    ],
  },
  {
    label: "Marketing",
    items: [
      { path: "/marketing", icon: Megaphone, label: "Marketing" },
    ],
  },
  {
    label: "System",
    items: [
      { path: "/alerts", icon: Bell, label: "Alerts", badge: true },
    ],
  },
];

export default function Sidebar() {
  const { sidebarOpen, toggleSidebar, mobileSidebarOpen, closeMobileSidebar, notifications } = useApp();
  const { user, logout } = useAuth();

  // On mobile the sidebar is always "expanded" (full-width overlay).
  // On desktop it follows sidebarOpen (w-64 expanded / w-20 icon-only).
  const showLabels = sidebarOpen; // desktop label logic
  // Labels always visible when the mobile overlay is open (CSS handles this).

  function handleNavClick() {
    if (mobileSidebarOpen) closeMobileSidebar();
  }

  function handleToggle() {
    if (mobileSidebarOpen) {
      closeMobileSidebar();
    } else {
      toggleSidebar();
    }
  }

  return (
    <aside
      className={[
        // Base
        "bg-slate-900 text-white flex flex-col shrink-0 transition-all duration-300",
        // Mobile: fixed overlay that slides in from the left
        "fixed inset-y-0 left-0 z-50 w-72 shadow-2xl",
        // Desktop: relative (part of flex flow), shadow removed, width controlled
        "md:relative md:z-auto md:shadow-none md:inset-auto",
        sidebarOpen ? "md:w-64" : "md:w-20",
        // Slide in/out: hidden off-screen on mobile unless open, always visible on desktop
        mobileSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
      ].join(" ")}
    >
      {/* Logo / toggle */}
      <div className="p-4 flex items-center justify-between border-b border-slate-700 shrink-0">
        {/* Show logo text when: mobile overlay open, OR desktop expanded */}
        <span
          className={[
            "text-xl font-bold text-blue-400 overflow-hidden whitespace-nowrap transition-all duration-300",
            showLabels ? "opacity-100 max-w-[160px]" : "opacity-0 max-w-0 md:hidden",
            // Always show on mobile overlay
            mobileSidebarOpen ? "!opacity-100 !max-w-[160px]" : "",
          ].join(" ")}
        >
          InsightBrew
        </span>
        <button
          onClick={handleToggle}
          className="p-2 hover:bg-slate-700 rounded-lg transition-colors shrink-0"
          aria-label="Toggle sidebar"
        >
          {mobileSidebarOpen || sidebarOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 p-3 space-y-4 overflow-y-auto">
        {navGroups.map((group) => (
          <div key={group.label}>
            {/* Group label: always show on mobile overlay, show on desktop only when expanded */}
            <p
              className={[
                "text-xs font-semibold text-slate-500 uppercase tracking-wider px-3 mb-1",
                showLabels ? "" : "hidden md:hidden",
                mobileSidebarOpen ? "!block" : "",
              ].join(" ")}
            >
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === "/"}
                  onClick={handleNavClick}
                  className={({ isActive }) =>
                    `flex items-center p-3 rounded-lg cursor-pointer transition-colors ${
                      isActive
                        ? "bg-blue-600 text-white"
                        : "hover:bg-slate-800 text-slate-300"
                    }`
                  }
                >
                  <div className="min-w-max relative shrink-0">
                    <item.icon size={20} />
                    {item.badge && notifications.length > 0 && (
                      <span className="absolute -top-1 -right-1 bg-red-500 w-2 h-2 rounded-full" />
                    )}
                  </div>
                  {/* Label: always show on mobile overlay, show on desktop when expanded */}
                  <span
                    className={[
                      "ml-4 text-sm font-medium overflow-hidden whitespace-nowrap transition-all duration-300",
                      showLabels ? "opacity-100 max-w-[160px]" : "opacity-0 max-w-0 md:hidden",
                      mobileSidebarOpen ? "!opacity-100 !max-w-[160px]" : "",
                    ].join(" ")}
                  >
                    {item.label}
                  </span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="p-3 border-t border-slate-700 space-y-2 shrink-0">
        {/* User info: always show on mobile overlay, show on desktop when expanded */}
        {user && (
          <div
            className={[
              "bg-slate-800 rounded-lg p-3 overflow-hidden transition-all duration-300",
              showLabels ? "" : "hidden md:hidden",
              mobileSidebarOpen ? "!block" : "",
            ].join(" ")}
          >
            <p className="text-xs text-slate-400 truncate">{user.email}</p>
            <p className="text-sm font-medium text-white truncate">{user.name}</p>
            <span className="inline-block mt-1 text-xs bg-blue-600/30 text-blue-400 px-2 py-0.5 rounded-full capitalize">
              {user.role}
            </span>
          </div>
        )}
        <button
          onClick={logout}
          className="flex items-center w-full p-3 rounded-lg text-slate-300 hover:bg-red-500/10 hover:text-red-400 transition-colors"
        >
          <LogOut size={20} className="shrink-0" />
          <span
            className={[
              "ml-4 text-sm font-medium overflow-hidden whitespace-nowrap transition-all duration-300",
              showLabels ? "opacity-100 max-w-[160px]" : "opacity-0 max-w-0 md:hidden",
              mobileSidebarOpen ? "!opacity-100 !max-w-[160px]" : "",
            ].join(" ")}
          >
            Sign Out
          </span>
        </button>
      </div>
    </aside>
  );
}
