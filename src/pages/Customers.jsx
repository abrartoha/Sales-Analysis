import { useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { Users, Search, Crown, User, UserMinus, Download } from "lucide-react";
import { customers, customerGrowth } from "../data/mockData";
import { formatCurrency, exportToCSV } from "../utils/helpers";

const segmentColors = {
  VIP: {
    bg: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
    icon: Crown,
  },
  Regular: {
    bg: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
    icon: User,
  },
  Normal: {
    bg: "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300",
    icon: User,
  },
  Low: {
    bg: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
    icon: UserMinus,
  },
};

export default function Customers() {
  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState("All");
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  const filtered = customers
    .filter((c) => segment === "All" || c.segment === segment)
    .filter(
      (c) =>
        c.name.toLowerCase().includes(search.toLowerCase()) ||
        c.email.toLowerCase().includes(search.toLowerCase()),
    );

  const segments = ["All", "VIP", "Regular", "Normal", "Low"];
  const totalCLV = customers.reduce((sum, c) => sum + c.totalSpent, 0);
  const avgVisits = Math.round(
    customers.reduce((sum, c) => sum + c.visits, 0) / customers.length,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Customer Analytics
          </h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            CRM and customer behavior insights
          </p>
        </div>
        <button
          onClick={() =>
            exportToCSV(
              customers.map(({ notes, ...rest }) => rest),
              "customers-report",
            )
          }
          className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700"
        >
          <Download size={16} className="mr-2" /> Export
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        {[
          {
            label: "Total Customers",
            value: customers.length,
            sub: "+45 this month",
          },
          {
            label: "VIP Customers",
            value: customers.filter((c) => c.segment === "VIP").length,
            sub: "35% of revenue",
          },
          {
            label: "Avg Visits/Customer",
            value: avgVisits,
            sub: "Per quarter",
          },
          {
            label: "Total CLV",
            value: formatCurrency(totalCLV),
            sub: "All time",
          },
        ].map((item, i) => (
          <div
            key={i}
            className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700"
          >
            <p className="text-xs text-gray-500 dark:text-slate-400 uppercase font-medium">
              {item.label}
            </p>
            <p className="text-xl font-bold text-gray-900 dark:text-white mt-1">
              {item.value}
            </p>
            <p className="text-xs text-gray-400 mt-1">{item.sub}</p>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
          Customer Growth
        </h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={customerGrowth}>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#E5E7EB"
              />
              <XAxis dataKey="month" axisLine={false} tickLine={false} />
              <YAxis axisLine={false} tickLine={false} />
              <Tooltip />
              <Legend />
              <Bar
                dataKey="new"
                fill="#8B5CF6"
                radius={[4, 4, 0, 0]}
                name="New Customers"
              />
              <Bar
                dataKey="returning"
                fill="#3B82F6"
                radius={[4, 4, 0, 0]}
                name="Returning"
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="flex items-center bg-white dark:bg-slate-800 rounded-lg px-3 py-2 border border-gray-200 dark:border-slate-700">
          <Search size={16} className="text-gray-400 mr-2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers..."
            className="bg-transparent border-none outline-none text-sm w-48 text-gray-800 dark:text-white"
          />
        </div>
        <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1">
          {segments.map((s) => (
            <button
              key={s}
              onClick={() => setSegment(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${segment === s ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm" : "text-gray-600 dark:text-slate-400"}`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 dark:bg-slate-700 border-b border-gray-200 dark:border-slate-600">
                  <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                    Customer
                  </th>
                  <th className="text-center py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                    Segment
                  </th>
                  <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                    Visits
                  </th>
                  <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                    Total Spent
                  </th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                    Favorite
                  </th>
                  <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                    Last Visit
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => setSelectedCustomer(c)}
                    className={`border-b border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/50 cursor-pointer ${selectedCustomer?.id === c.id ? "bg-blue-50 dark:bg-blue-900/20" : ""}`}
                  >
                    <td className="py-3 px-4">
                      <p className="font-medium text-gray-900 dark:text-white">
                        {c.name}
                      </p>
                      <p className="text-xs text-gray-500">{c.email}</p>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`px-2 py-1 rounded text-xs font-medium ${segmentColors[c.segment].bg}`}
                      >
                        {c.segment}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">
                      {c.visits}
                    </td>
                    <td className="py-3 px-4 text-right font-medium text-gray-900 dark:text-white">
                      {formatCurrency(c.totalSpent)}
                    </td>
                    <td className="py-3 px-4 text-gray-700 dark:text-slate-300">
                      {c.favorite}
                    </td>
                    <td className="py-3 px-4 text-gray-500 dark:text-slate-400">
                      {c.lastVisit}
                    </td>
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
                  <h3 className="font-bold text-gray-900 dark:text-white">
                    {selectedCustomer.name}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-medium ${segmentColors[selectedCustomer.segment].bg}`}
                  >
                    {selectedCustomer.segment}
                  </span>
                </div>
              </div>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-gray-500">Email</span>
                  <span className="text-gray-800 dark:text-white">
                    {selectedCustomer.email}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Phone</span>
                  <span className="text-gray-800 dark:text-white">
                    {selectedCustomer.phone || "N/A"}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Total Visits</span>
                  <span className="font-bold text-gray-800 dark:text-white">
                    {selectedCustomer.visits}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Total Spent</span>
                  <span className="font-bold text-gray-800 dark:text-white">
                    {formatCurrency(selectedCustomer.totalSpent)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">CLV</span>
                  <span className="font-bold text-green-600">
                    {formatCurrency(selectedCustomer.totalSpent * 1.5)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Favorite</span>
                  <span className="text-gray-800 dark:text-white">
                    {selectedCustomer.favorite}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Last Visit</span>
                  <span className="text-gray-800 dark:text-white">
                    {selectedCustomer.lastVisit}
                  </span>
                </div>
                {selectedCustomer.notes && (
                  <div className="pt-3 border-t border-gray-200 dark:border-slate-700">
                    <p className="text-gray-500 text-xs uppercase font-semibold mb-1">
                      Notes
                    </p>
                    <p className="text-gray-700 dark:text-slate-300">
                      {selectedCustomer.notes}
                    </p>
                  </div>
                )}
              </div>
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
