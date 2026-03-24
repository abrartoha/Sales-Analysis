import { useState } from "react";
import {
  Package,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Search,
  Download,
} from "lucide-react";
import { inventory } from "../data/mockData";
import { formatCurrency, exportToCSV } from "../utils/helpers";

export default function Inventory() {
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");

  const filtered = inventory
    .filter((item) => filter === "all" || item.status === filter)
    .filter((item) => item.name.toLowerCase().includes(search.toLowerCase()));

  const critical = inventory.filter((i) => i.status === "critical").length;
  const low = inventory.filter((i) => i.status === "low").length;
  const ok = inventory.filter((i) => i.status === "ok").length;

  const statusIcon = (status) => {
    if (status === "critical")
      return <XCircle size={16} className="text-red-500" />;
    if (status === "low")
      return <AlertTriangle size={16} className="text-yellow-500" />;
    return <CheckCircle size={16} className="text-green-500" />;
  };

  const statusBadge = (status) => {
    const styles = {
      critical: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
      low: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400",
      ok: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
    };
    return `px-2 py-1 rounded text-xs font-medium ${styles[status]}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Inventory Management
          </h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            Track stock levels and supplier orders
          </p>
        </div>
        <button
          onClick={() => exportToCSV(inventory, "inventory-report")}
          className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700"
        >
          <Download size={16} className="mr-2" /> Export
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-red-50 dark:bg-red-900/20 p-4 rounded-xl border border-red-200 dark:border-red-800">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-red-600 uppercase font-semibold">
                Critical
              </p>
              <p className="text-2xl font-bold text-red-700">{critical}</p>
            </div>
            <XCircle size={28} className="text-red-500" />
          </div>
          <p className="text-xs text-red-600 mt-1">Below minimum stock level</p>
        </div>
        <div className="bg-yellow-50 dark:bg-yellow-900/20 p-4 rounded-xl border border-yellow-200 dark:border-yellow-800">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-yellow-600 uppercase font-semibold">
                Low Stock
              </p>
              <p className="text-2xl font-bold text-yellow-700">{low}</p>
            </div>
            <AlertTriangle size={28} className="text-yellow-500" />
          </div>
          <p className="text-xs text-yellow-600 mt-1">
            Approaching minimum level
          </p>
        </div>
        <div className="bg-green-50 dark:bg-green-900/20 p-4 rounded-xl border border-green-200 dark:border-green-800">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-green-600 uppercase font-semibold">
                In Stock
              </p>
              <p className="text-2xl font-bold text-green-700">{ok}</p>
            </div>
            <CheckCircle size={28} className="text-green-500" />
          </div>
          <p className="text-xs text-green-600 mt-1">Healthy stock levels</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="flex items-center bg-white dark:bg-slate-800 rounded-lg px-3 py-2 border border-gray-200 dark:border-slate-700">
          <Search size={16} className="text-gray-400 mr-2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search inventory..."
            className="bg-transparent border-none outline-none text-sm w-48 text-gray-800 dark:text-white"
          />
        </div>
        <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1">
          {[
            { value: "all", label: "All" },
            { value: "critical", label: "Critical" },
            { value: "low", label: "Low" },
            { value: "ok", label: "OK" },
          ].map((f) => (
            <button
              key={f.value}
              onClick={() => setFilter(f.value)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${filter === f.value ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm" : "text-gray-600 dark:text-slate-400"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 dark:bg-slate-700 border-b border-gray-200 dark:border-slate-600">
                <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Item
                </th>
                <th className="text-center py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Status
                </th>
                <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Stock
                </th>
                <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Min
                </th>
                <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Cost/Unit
                </th>
                <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Supplier
                </th>
                <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Last Ordered
                </th>
                <th className="text-center py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => (
                <tr
                  key={item.id}
                  className={`border-b border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/50 ${item.status === "critical" ? "bg-red-50/50 dark:bg-red-900/10" : ""}`}
                >
                  <td className="py-3 px-4">
                    <div className="flex items-center">
                      {statusIcon(item.status)}
                      <span className="ml-2 font-medium text-gray-900 dark:text-white">
                        {item.name}
                      </span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span className={statusBadge(item.status)}>
                      {item.status.charAt(0).toUpperCase() +
                        item.status.slice(1)}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-medium text-gray-900 dark:text-white">
                    {item.stock} {item.unit}
                  </td>
                  <td className="py-3 px-4 text-right text-gray-500 dark:text-slate-400">
                    {item.minStock} {item.unit}
                  </td>
                  <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">
                    {formatCurrency(item.costPerUnit)}
                  </td>
                  <td className="py-3 px-4 text-gray-700 dark:text-slate-300">
                    {item.supplier}
                  </td>
                  <td className="py-3 px-4 text-gray-500 dark:text-slate-400">
                    {item.lastOrdered}
                  </td>
                  <td className="py-3 px-4 text-center">
                    {item.status !== "ok" && (
                      <button className="px-3 py-1 bg-blue-600 text-white rounded text-xs hover:bg-blue-700 transition-colors">
                        Reorder
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 p-6 rounded-xl border border-blue-100 dark:border-blue-800">
        <h2 className="text-lg font-bold text-blue-800 dark:text-blue-300 mb-3 flex items-center">
          <Package size={20} className="mr-2" /> AI Reorder Suggestions
        </h2>
        <div className="space-y-3">
          <div className="bg-white dark:bg-slate-800 p-3 rounded-lg shadow-sm text-sm border-l-4 border-red-500">
            <p className="font-bold text-gray-800 dark:text-white">
              Urgent: Order Oat Milk Now
            </p>
            <p className="text-gray-600 dark:text-slate-400">
              Only 3L left. You use ~8L/day. Suggested order: 40L from Dairy
              Direct ({formatCurrency(180)})
            </p>
          </div>
          <div className="bg-white dark:bg-slate-800 p-3 rounded-lg shadow-sm text-sm border-l-4 border-yellow-500">
            <p className="font-bold text-gray-800 dark:text-white">
              Restock Takeaway Cups
            </p>
            <p className="text-gray-600 dark:text-slate-400">
              150 cups remaining (min: 200). Suggested order: 1000 cups from
              Cafe Supplies Co ({formatCurrency(150)})
            </p>
          </div>
          <div className="bg-white dark:bg-slate-800 p-3 rounded-lg shadow-sm text-sm border-l-4 border-yellow-500">
            <p className="font-bold text-gray-800 dark:text-white">
              Matcha Powder Running Low
            </p>
            <p className="text-gray-600 dark:text-slate-400">
              250g left (min: 200g). With trending demand up 40%, suggest
              ordering 500g from Tea Importers ({formatCurrency(60)})
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
