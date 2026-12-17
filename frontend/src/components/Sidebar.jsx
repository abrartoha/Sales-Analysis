import { NavLink } from "react-router-dom";
import {
  BarChart3,
  BrainCircuit,
  CalendarDays,
  ClipboardList,
  Coffee,
  FileBarChart,
  FileText,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Package,
  Receipt,
  Scale,
  Store,
  UserCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useApp } from "../context/AppContext";
import { useAuth } from "../context/AuthContext";

const NAV_GROUPS = [
  {
    label: "Insights",
    items: [
      { path: "/", icon: LayoutDashboard, label: "Dashboard" },
      { path: "/analytics", icon: BarChart3, label: "Sales Analytics" },
      { path: "/ai-insights", icon: BrainCircuit, label: "AI Insights" },
      { path: "/chat", icon: MessageSquare, label: "Ask Your Data" },
    ],
  },
  {
    label: "Sales",
    items: [
      { path: "/orders", icon: Receipt, label: "Orders" },
      { path: "/products", icon: Coffee, label: "Products" },
      { path: "/customers", icon: Users, label: "Customers" },
      { path: "/marketing", icon: Megaphone, label: "Marketing" },
      { path: "/branches", icon: Store, label: "Branches" },
    ],
  },
  {
    label: "Operations",
    items: [
      { path: "/inventory", icon: Package, label: "Inventory" },
      { path: "/staff", icon: UserCheck, label: "Staff" },
      { path: "/roster", icon: CalendarDays, label: "Roster" },
      { path: "/availability", icon: ClipboardList, label: "Availability" },
    ],
  },
  {
    label: "Finance",
    items: [
      { path: "/business-overview", icon: Wallet, label: "Business Overview" },
      { path: "/invoices", icon: FileText, label: "Supplier Invoices" },
      { path: "/compliance", icon: Scale, label: "Compliance & Tax" },
      { path: "/reports", icon: FileBarChart, label: "Reports" },
    ],
  },
];

export default function Sidebar() {
  const { sidebarOpen, toggleSidebar, mobileSidebarOpen, closeMobileSidebar } = useApp();
  const { user, logout } = useAuth();

  // On a phone the sidebar is a full overlay and always shows labels; on a
  // desktop it collapses to icons.
  const expanded = sidebarOpen || mobileSidebarOpen;
  const labelClass = `ml-4 text-sm font-medium whitespace-nowrap ${expanded ? "" : "md:hidden"}`;

  return (
    <aside
      className={[
        "bg-slate-900 text-white flex flex-col shrink-0 transition-all duration-300",
        "fixed inset-y-0 left-0 z-50 w-72 shadow-2xl",
        "md:relative md:z-auto md:shadow-none md:inset-auto",
        sidebarOpen ? "md:w-64" : "md:w-20",
        mobileSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0",
      ].join(" ")}
    >
      <div className="p-4 flex items-center justify-between border-b border-slate-700 shrink-0">
        <span className={`text-xl font-bold text-blue-400 whitespace-nowrap ${expanded ? "" : "md:hidden"}`}>
          InsightBrew
        </span>
        <button
          type="button"
          onClick={mobileSidebarOpen ? closeMobileSidebar : toggleSidebar}
          className="p-2 hover:bg-slate-700 rounded-lg transition-colors shrink-0"
          aria-label={expanded ? "Collapse menu" : "Expand menu"}
        >
          {expanded ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-4 overflow-y-auto" aria-label="Main">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p
              className={`text-xs font-semibold text-slate-500 uppercase tracking-wider px-3 mb-1 ${expanded ? "" : "md:hidden"}`}
            >
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === "/"}
                  onClick={closeMobileSidebar}
                  title={expanded ? undefined : item.label}
                  className={({ isActive }) =>
                    `flex items-center p-3 rounded-lg transition-colors ${isActive ? "bg-blue-600 text-white" : "hover:bg-slate-800 text-slate-300"}`
                  }
                >
                  <item.icon size={20} className="shrink-0" />
                  <span className={labelClass}>{item.label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-slate-700 space-y-2 shrink-0">
        {user && (
          <div className={`bg-slate-800 rounded-lg p-3 ${expanded ? "" : "md:hidden"}`}>
            <p className="text-sm font-medium text-white truncate">{user.name}</p>
            <p className="text-xs text-slate-400 truncate">{user.email}</p>
            <span className="inline-block mt-1.5 text-xs bg-blue-600/30 text-blue-300 px-2 py-0.5 rounded-full">
              {user.role === "admin" ? "Administrator" : "Read-only"}
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={logout}
          className="flex items-center w-full p-3 rounded-lg text-slate-300 hover:bg-red-500/10 hover:text-red-400 transition-colors"
        >
          <LogOut size={20} className="shrink-0" />
          <span className={labelClass}>Sign out</span>
        </button>
      </div>
    </aside>
  );
}
