import {
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { TrendingUp, TrendingDown, DollarSign, Percent } from "lucide-react";
import { useApiData } from "../hooks/useApiData";
import { formatCurrency } from "../utils/helpers";

export default function Analytics() {
  const { data: summary } = useApiData("/api/dashboard/summary", {});
  const { data: weeklyRevenue } = useApiData("/api/dashboard/weekly", []);
  const { data: monthlyRevenue } = useApiData("/api/dashboard/monthly", []);
  const { data: dailySales } = useApiData("/api/dashboard/daily", []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Analytics & Reports</h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Detailed business performance analysis — all data from your records
        </p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Revenue (MTD)"
          value={formatCurrency(summary.monthRevenue || 0)}
          change={
            summary.incomeChange ? `${summary.incomeChange > 0 ? "+" : ""}${summary.incomeChange}%` : "—"
          }
          up={summary.incomeChange >= 0}
          icon={DollarSign}
        />
        <StatCard
          label="Expenses (MTD)"
          value={formatCurrency(summary.monthExpenses || 0)}
          change={
            summary.expenseChange ? `${summary.expenseChange > 0 ? "+" : ""}${summary.expenseChange}%` : "—"
          }
          up={summary.expenseChange <= 0}
          icon={TrendingDown}
        />
        <StatCard
          label="Profit (MTD)"
          value={formatCurrency(summary.monthProfit || 0)}
          change={
            summary.profitChange ? `${summary.profitChange > 0 ? "+" : ""}${summary.profitChange}%` : "—"
          }
          up={summary.monthProfit >= 0}
          icon={TrendingUp}
        />
        <StatCard
          label="Profit Margin"
          value={`${summary.profitMargin || 0}%`}
          change={
            summary.marginChange ? `${summary.marginChange > 0 ? "+" : ""}${summary.marginChange}%` : "—"
          }
          up={summary.marginChange >= 0}
          icon={Percent}
        />
      </div>

      {/* Monthly Revenue & Profit */}
      <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Monthly Revenue & Profit</h2>
        {monthlyRevenue.length === 0 ? (
          <p className="text-gray-400 text-sm py-12 text-center">
            No monthly data yet. Add income and expense entries to see trends.
          </p>
        ) : (
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyRevenue}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                <XAxis dataKey="month" axisLine={false} tickLine={false} />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `$${v >= 1000 ? (v / 1000).toFixed(1) + "k" : v}`}
                />
                <Tooltip formatter={(v) => formatCurrency(v)} />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#3B82F6"
                  fill="#93C5FD"
                  fillOpacity={0.3}
                  name="Revenue"
                />
                <Area
                  type="monotone"
                  dataKey="profit"
                  stroke="#10B981"
                  fill="#6EE7B7"
                  fillOpacity={0.3}
                  name="Profit"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Daily Revenue */}
        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
            Daily Revenue (Last 30 Days)
          </h2>
          {dailySales.length === 0 ? (
            <p className="text-gray-400 text-sm py-12 text-center">No data yet.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailySales}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                  <XAxis
                    dataKey="date"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10 }}
                    tickFormatter={(d) =>
                      new Date(d + "T12:00:00").toLocaleDateString("en-AU", { day: "numeric" })
                    }
                    interval={Math.max(0, Math.floor(dailySales.length / 8))}
                  />
                  <YAxis axisLine={false} tickLine={false} tickFormatter={(v) => `$${v}`} />
                  <Tooltip
                    formatter={(v) => formatCurrency(v)}
                    labelFormatter={(d) =>
                      new Date(d + "T12:00:00").toLocaleDateString("en-AU", {
                        day: "numeric",
                        month: "short",
                      })
                    }
                  />
                  <Bar dataKey="revenue" fill="#8B5CF6" radius={[2, 2, 0, 0]} name="Revenue" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Daily Costs */}
        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
            Daily Expenses (Last 30 Days)
          </h2>
          {dailySales.length === 0 ? (
            <p className="text-gray-400 text-sm py-12 text-center">No data yet.</p>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailySales}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                  <XAxis
                    dataKey="date"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10 }}
                    tickFormatter={(d) =>
                      new Date(d + "T12:00:00").toLocaleDateString("en-AU", { day: "numeric" })
                    }
                    interval={Math.max(0, Math.floor(dailySales.length / 8))}
                  />
                  <YAxis axisLine={false} tickLine={false} tickFormatter={(v) => `$${v}`} />
                  <Tooltip
                    formatter={(v) => formatCurrency(v)}
                    labelFormatter={(d) =>
                      new Date(d + "T12:00:00").toLocaleDateString("en-AU", {
                        day: "numeric",
                        month: "short",
                      })
                    }
                  />
                  <Bar dataKey="costs" fill="#EF4444" radius={[2, 2, 0, 0]} name="Expenses" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Revenue vs Costs by Day */}
      <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Revenue vs Costs (This Week)</h2>
        {weeklyRevenue.length === 0 ? (
          <p className="text-gray-400 text-sm py-12 text-center">No data for this week yet.</p>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyRevenue}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                <XAxis dataKey="day" axisLine={false} tickLine={false} />
                <YAxis axisLine={false} tickLine={false} tickFormatter={(v) => `$${v}`} />
                <Tooltip formatter={(v) => formatCurrency(v)} />
                <Legend />
                <Bar dataKey="revenue" fill="#3B82F6" radius={[4, 4, 0, 0]} name="Revenue" />
                <Bar dataKey="costs" fill="#EF4444" radius={[4, 4, 0, 0]} name="Costs" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({ label, value, change, up, icon: Icon }) {
  return (
    <div className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
      <div className="flex items-center justify-between mb-1">
        <p className="text-xs text-gray-500 dark:text-slate-400 uppercase font-medium">{label}</p>
        <Icon size={14} className={up ? "text-green-500" : "text-red-500"} />
      </div>
      <p className="text-xl font-bold text-gray-900 dark:text-white mt-1">{value}</p>
      <p className={`text-xs mt-1 font-semibold ${up ? "text-green-600" : "text-red-500"}`}>
        {change} vs last month
      </p>
    </div>
  );
}
