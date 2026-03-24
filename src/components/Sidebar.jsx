import { NavLink } from "react-router-dom";
import { useApp } from "../context/AppContext";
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
} from "lucide-react";

const navItems = [
  { path: "/", icon: LayoutDashboard, label: "Dashboard" },
  { path: "/analytics", icon: BarChart3, label: "Analytics" },
  { path: "/products", icon: Coffee, label: "Products" },
  { path: "/inventory", icon: Package, label: "Inventory" },
  { path: "/customers", icon: Users, label: "Customers" },
  { path: "/ai-insights", icon: BrainCircuit, label: "AI Insights" },
  { path: "/chat", icon: MessageSquare, label: "Chat with Data" },
  { path: "/alerts", icon: Bell, label: "Alerts" },
  { path: "/reports", icon: FileText, label: "Reports" },
  { path: "/invoices", icon: FileText, label: "Invoices" },
  { path: "/marketing", icon: Megaphone, label: "Marketing" },
  { path: "/branches", icon: Store, label: "Branches" },
];

export default function Sidebar() {
  const { sidebarOpen, toggleSidebar, notifications } = useApp();

  return (
    <aside
      className={`bg-slate-900 text-white transition-all duration-300 ${sidebarOpen ? "w-64" : "w-20"} flex flex-col shrink-0`}
    >
      <div className="p-4 flex items-center justify-between border-b border-slate-700">
        {sidebarOpen && (
          <span className="text-xl font-bold text-blue-400">InsightBrew</span>
        )}
        <button
          onClick={toggleSidebar}
          className="p-2 hover:bg-slate-700 rounded-lg transition-colors"
        >
          {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            className={({ isActive }) =>
              `flex items-center p-3 rounded-lg cursor-pointer transition-colors ${
                isActive
                  ? "bg-blue-600 text-white"
                  : "hover:bg-slate-800 text-slate-300"
              }`
            }
          >
            <div className="min-w-max relative">
              <item.icon size={20} />
              {item.path === "/alerts" && notifications.length > 0 && (
                <span className="absolute -top-1 -right-1 bg-red-500 w-2 h-2 rounded-full" />
              )}
            </div>
            {sidebarOpen && (
              <span className="ml-4 text-sm font-medium">{item.label}</span>
            )}
          </NavLink>
        ))}
      </nav>
      {sidebarOpen && (
        <div className="p-4 border-t border-slate-700">
          <div className="bg-slate-800 rounded-lg p-3">
            <p className="text-xs text-slate-400">Melbourne CBD Cafe</p>
            <p className="text-sm font-medium text-white">Free Plan</p>
            <button className="mt-2 w-full text-xs bg-blue-600 hover:bg-blue-700 rounded-lg py-1.5 transition-colors">
              Upgrade to Pro
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
