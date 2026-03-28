import { useState } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { Users, Search, Crown, User, UserMinus, Download, Mail } from "lucide-react";
import { useApiData } from "../hooks/useApiData";
import { formatCurrency, exportToCSV } from "../utils/helpers";
import ComposeMessageModal from "../components/ComposeMessageModal";

const segmentColors = {
  VIP: { bg: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400", icon: Crown },
  Regular: { bg: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400", icon: User },
  Normal: { bg: "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300", icon: User },
  Low: { bg: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400", icon: UserMinus },
};

export default function Customers() {
  const { data: customers } = useApiData("/api/customers", []);
  const { data: customerGrowth } = useApiData("/api/customers/growth", []);
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState("All");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [showCompose, setShowCompose] = useState(false);

  const filtered = customers
    .filter((c) => segment === "All" || c.segment === segment)
    .filter((c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.email.toLowerCase().includes(search.toLowerCase()),
    );

  const segments = ["All", "VIP", "Regular", "Normal", "Low"];
  const totalCLV = customers.reduce((sum, c) => sum + c.totalSpent, 0);
  const avgVisits = customers.length
    ? Math.round(customers.reduce((sum, c) => sum + c.visits, 0) / customers.length)
    : 0;

  function toggleSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((c) => c.id)));
    }
  }

  const selectedRecipients = customers
    .filter((c) => selectedIds.has(c.id) && c.email)
    .map((c) => ({ name: c.name, email: c.email }));

  const allFilteredSelected = filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id));

  return (
    <div className="space-y-6">
      {showCompose && (
        <ComposeMessageModal
          recipients={selectedRecipients}
          onClose={() => setShowCompose(false)}
        />
      )}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Customer Analytics</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">CRM and customer behavior insights</p>
        </div>
        <div className="flex gap-3">
          {selectedIds.size > 0 && (
            <button
              onClick={() => setShowCompose(true)}
              className="flex items-center px-4 py-2 bg-green-600 text-white rounded-lg text-sm hover:bg-green-700 transition-colors"
            >
              <Mail size={16} className="mr-2" />
              Message ({selectedIds.size})
            </button>
          )}
          <button
            onClick={() => exportToCSV(customers.map(({ notes, ...rest }) => rest), "customers-report")}
            className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700"
          >
            <Download size={16} className="mr-2" /> Export
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Total Customers", value: customers.length, sub: "+45 this month" },
          { label: "VIP Customers", value: customers.filter((c) => c.segment === "VIP").length, sub: "35% of revenue" },
          { label: "Avg Visits/Customer", value: avgVisits, sub: "Per quarter" },
          { label: "Total CLV", value: formatCurrency(totalCLV), sub: "All time" },
        ].map((item, i) => (
          <div key={i} className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
            <p className="text-xs text-gray-500 dark:text-slate-400 uppercase font-medium">{item.label}</p>
            <p className="text-xl font-bold text-gray-900 dark:text-white mt-1">{item.value}</p>
            <p className="text-xs text-gray-400 mt-1">{item.sub}</p>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Customer Growth</h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={customerGrowth}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
              <XAxis dataKey="month" axisLine={false} tickLine={false} />
              <YAxis axisLine={false} tickLine={false} />
              <Tooltip />
              <Legend />
              <Bar dataKey="new" fill="#8B5CF6" radius={[4, 4, 0, 0]} name="New Customers" />
              <Bar dataKey="returning" fill="#3B82F6" radius={[4, 4, 0, 0]} name="Returning" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row flex-wrap gap-3">
        <div className="flex items-center bg-white dark:bg-slate-800 rounded-lg px-3 py-2 border border-gray-200 dark:border-slate-700 w-full sm:w-auto">
          <Search size={16} className="text-gray-400 mr-2 shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers..."
            className="bg-transparent border-none outline-none text-sm flex-1 min-w-0 text-gray-800 dark:text-white"
          />
        </div>
        <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1 overflow-x-auto">
          {segments.map((s) => (
            <button
              key={s}
              onClick={() => setSegment(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${segment === s ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm" : "text-gray-600 dark:text-slate-400"}`}
            >
              {s}
            </button>
          ))}
        </div>
        {filtered.length > 0 && (
          <button
            onClick={toggleSelectAll}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 dark:border-slate-600 text-gray-600 dark:text-slate-400 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors"
          >
            {allFilteredSelected ? "Deselect All" : "Select All"}
          </button>
        )}
      </div>

      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 px-4 py-3 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-800 text-sm text-green-700 dark:text-green-400">
          <Mail size={16} />
          <span><strong>{selectedIds.size}</strong> customer{selectedIds.size !== 1 ? "s" : ""} selected</span>
          <button
            onClick={() => setShowCompose(true)}
            className="ml-auto px-3 py-1 bg-green-600 text-white rounded-lg text-xs font-medium hover:bg-green-700 transition-colors"
          >
            Send Promotion
          </button>
          <button onClick={() => setSelectedIds(new Set())} className="text-green-600 hover:text-green-800 text-xs underline">Clear</button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 dark:bg-slate-700 border-b border-gray-200 dark:border-slate-600">
                  <th className="py-3 px-4 w-8">
                    <input
                      type="checkbox"
                      checked={allFilteredSelected}
                      onChange={toggleSelectAll}
                      className="rounded border-gray-300 text-blue-600"
                    />
                  </th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">Customer</th>
                  <th className="text-center py-3 px-4 font-medium text-gray-500 dark:text-slate-400">Segment</th>
                  <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">Visits</th>
                  <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">Total Spent</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">Favorite</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">Last Visit</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr
                    key={c.id}
                    className={`border-b border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/50 ${selectedCustomer?.id === c.id ? "bg-blue-50 dark:bg-blue-900/20" : ""} ${selectedIds.has(c.id) ? "bg-green-50/40 dark:bg-green-900/10" : ""}`}
                  >
                    <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedIds.has(c.id)}
                        onChange={() => toggleSelect(c.id)}
                        className="rounded border-gray-300 text-blue-600"
                      />
                    </td>
                    <td className="py-3 px-4 cursor-pointer" onClick={() => setSelectedCustomer(c)}>
                      <p className="font-medium text-gray-900 dark:text-white">{c.name}</p>
                      <p className="text-xs text-gray-500">{c.email}</p>
                    </td>
                    <td className="py-3 px-4 text-center cursor-pointer" onClick={() => setSelectedCustomer(c)}>
                      <span className={`px-2 py-1 rounded text-xs font-medium ${segmentColors[c.segment]?.bg}`}>{c.segment}</span>
                    </td>
                    <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300 cursor-pointer" onClick={() => setSelectedCustomer(c)}>{c.visits}</td>
                    <td className="py-3 px-4 text-right font-medium text-gray-900 dark:text-white cursor-pointer" onClick={() => setSelectedCustomer(c)}>{formatCurrency(c.totalSpent)}</td>
                    <td className="py-3 px-4 text-gray-700 dark:text-slate-300 cursor-pointer" onClick={() => setSelectedCustomer(c)}>{c.favorite}</td>
                    <td className="py-3 px-4 text-gray-500 dark:text-slate-400 cursor-pointer" onClick={() => setSelectedCustomer(c)}>{c.lastVisit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 p-6">
          {selectedCustomer ? (
            <div>
              <div className="flex items-center mb-4">
                <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center text-blue-600 font-bold text-lg">
                  {selectedCustomer.name.charAt(0)}
                </div>
                <div className="ml-3">
                  <h3 className="font-bold text-gray-900 dark:text-white">{selectedCustomer.name}</h3>
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${segmentColors[selectedCustomer.segment]?.bg}`}>
                    {selectedCustomer.segment}
                  </span>
                </div>
              </div>
              <div className="space-y-3 text-sm">
                {[
                  ["Email", selectedCustomer.email],
                  ["Phone", selectedCustomer.phone || "N/A"],
                  ["Total Visits", selectedCustomer.visits],
                  ["Total Spent", formatCurrency(selectedCustomer.totalSpent)],
                  ["CLV", formatCurrency(selectedCustomer.totalSpent * 1.5)],
                  ["Favorite", selectedCustomer.favorite],
                  ["Last Visit", selectedCustomer.lastVisit],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between">
                    <span className="text-gray-500">{label}</span>
                    <span className={`text-gray-800 dark:text-white ${label === "CLV" ? "font-bold text-green-600" : ""}`}>{value}</span>
                  </div>
                ))}
                {selectedCustomer.notes && (
                  <div className="pt-3 border-t border-gray-200 dark:border-slate-700">
                    <p className="text-gray-500 text-xs uppercase font-semibold mb-1">Notes</p>
                    <p className="text-gray-700 dark:text-slate-300">{selectedCustomer.notes}</p>
                  </div>
                )}
              </div>
              {selectedCustomer.email && (
                <button
                  onClick={() => {
                    setSelectedIds(new Set([selectedCustomer.id]));
                    setShowCompose(true);
                  }}
                  className="mt-4 w-full flex items-center justify-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg text-sm hover:bg-green-700 transition-colors"
                >
                  <Mail size={15} /> Send Message
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-gray-400 py-12">
              <Users size={40} className="mb-3" />
              <p className="text-sm">Select a customer to view details</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
