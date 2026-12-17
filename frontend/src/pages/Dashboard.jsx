import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  DollarSign,
  Users,
  TrendingUp,
  TrendingDown,
  Package,
  UserCheck,
  BrainCircuit,
  AlertCircle,
  ArrowRight,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useApiData } from "../hooks/useApiData";
import { formatCurrency } from "../utils/helpers";

export default function Dashboard() {
  const { data: summary } = useApiData("/api/dashboard/summary", {});
  const { data: weeklyRevenue } = useApiData("/api/dashboard/weekly", []);
  const { data: categoryData } = useApiData("/api/dashboard/by-category", []);
  const { data: topIncome } = useApiData("/api/dashboard/top-income", []);
  const { data: pending } = useApiData("/api/suggestions", []);

  const topSuggestions = pending.slice(0, 3);
  const today = new Date().toLocaleDateString("en-AU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Dashboard</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Melbourne CBD Cafe &middot; {today}</p>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Revenue (MTD)"
          value={formatCurrency(summary.monthRevenue || 0)}
          trend={
            summary.incomeChange ? `${summary.incomeChange > 0 ? "+" : ""}${summary.incomeChange}%` : null
          }
          up={summary.incomeChange >= 0}
          icon={DollarSign}
        />
        <MetricCard
          title="Expenses (MTD)"
          value={formatCurrency(summary.monthExpenses || 0)}
          trend={
            summary.expenseChange ? `${summary.expenseChange > 0 ? "+" : ""}${summary.expenseChange}%` : null
          }
          up={summary.expenseChange <= 0}
          icon={TrendingDown}
        />
        <MetricCard
          title="Net Profit (MTD)"
          value={formatCurrency(summary.monthProfit || 0)}
          trend={
            summary.profitChange ? `${summary.profitChange > 0 ? "+" : ""}${summary.profitChange}%` : null
          }
          up={summary.monthProfit >= 0}
          icon={TrendingUp}
        />
        <MetricCard
          title="Profit Margin"
          value={`${summary.profitMargin || 0}%`}
          trend={
            summary.marginChange ? `${summary.marginChange > 0 ? "+" : ""}${summary.marginChange}%` : null
          }
          up={summary.marginChange >= 0}
          icon={TrendingUp}
        />
      </div>

      {/* Quick Stats Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <QuickStat icon={Users} label="Customers" value={summary.customers ?? 0} color="text-blue-600" />
        <QuickStat icon={UserCheck} label="Staff" value={summary.staffCount ?? 0} color="text-purple-600" />
        <QuickStat
          icon={Package}
          label="Low Stock Items"
          value={summary.lowStockItems ?? 0}
          color={summary.lowStockItems > 0 ? "text-red-600" : "text-green-600"}
        />
        <QuickStat
          icon={DollarSign}
          label="Today's Revenue"
          value={formatCurrency(summary.todayRevenue || 0)}
          color="text-green-600"
        />
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* AI Suggestions */}
        <div className="bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 p-6 rounded-xl border border-blue-100 dark:border-blue-800 lg:col-span-1">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center text-blue-800 dark:text-blue-300">
              <BrainCircuit size={22} className="mr-2" />
              <h2 className="text-lg font-bold">What to Do Next</h2>
            </div>
            <Link to="/ai-insights" className="text-xs text-blue-600 hover:text-blue-800 flex items-center">
              View all <ArrowRight size={12} className="ml-1" />
            </Link>
          </div>
          {topSuggestions.length === 0 ? (
            <p className="text-sm text-blue-600/60 dark:text-blue-400/60 italic">
              No pending suggestions — the AI is monitoring your cafe.
            </p>
          ) : (
            <ul className="space-y-3">
              {topSuggestions.map((s) => (
                <li
                  key={s.id}
                  className="bg-white dark:bg-slate-800 p-3 rounded-lg shadow-sm text-sm border-l-4 border-blue-500"
                >
                  <span className="font-bold text-gray-800 dark:text-white mb-1 block">{s.title}</span>
                  <p className="text-gray-600 dark:text-slate-400 text-xs">{s.description}</p>
                  {s.expectedImpact && (
                    <p className="text-xs text-green-600 dark:text-green-400 mt-1.5 font-semibold">
                      {s.expectedImpact}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Weekly Revenue Chart */}
        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 lg:col-span-2">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Weekly Revenue vs Costs</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weeklyRevenue}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `$${v}`}
                  tick={{ fontSize: 12 }}
                />
                <Tooltip formatter={(v) => formatCurrency(v)} />
                <Line
                  type="monotone"
                  dataKey="revenue"
                  stroke="#3B82F6"
                  strokeWidth={3}
                  dot={{ r: 4 }}
                  activeDot={{ r: 6 }}
                  name="Revenue"
                />
                <Line
                  type="monotone"
                  dataKey="costs"
                  stroke="#EF4444"
                  strokeWidth={2}
                  strokeDasharray="5 5"
                  dot={{ r: 3 }}
                  name="Costs"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Top Revenue Sources */}
        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 lg:col-span-2">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">
              Top Revenue Sources (This Month)
            </h2>
            <Link
              to="/business-overview"
              className="text-sm text-blue-600 hover:text-blue-800 flex items-center"
            >
              Full breakdown <ArrowRight size={14} className="ml-1" />
            </Link>
          </div>
          {topIncome.length === 0 ? (
            <p className="text-gray-400 text-sm py-8 text-center">No income data for this month yet.</p>
          ) : (
            <div className="space-y-3">
              {topIncome.map((item, i) => {
                const maxVal = topIncome[0]?.total || 1;
                const pct = Math.round((item.total / maxVal) * 100);
                return (
                  <div key={i}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-gray-700 dark:text-slate-300 font-medium">{item.name}</span>
                      <span className="text-gray-900 dark:text-white font-bold">
                        {formatCurrency(item.total)}
                      </span>
                    </div>
                    <div className="w-full bg-gray-100 dark:bg-slate-700 rounded-full h-2">
                      <div
                        className="bg-blue-500 h-2 rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Income by Category Pie */}
        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Income by Category</h2>
          {categoryData.length === 0 ? (
            <p className="text-gray-400 text-sm py-8 text-center">No data yet.</p>
          ) : (
            <>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryData}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={80}
                      dataKey="value"
                      paddingAngle={2}
                    >
                      {categoryData.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => formatCurrency(v)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 mt-2">
                {categoryData.map((c) => (
                  <div key={c.name} className="flex items-center justify-between text-sm">
                    <div className="flex items-center">
                      <div className="w-3 h-3 rounded-full mr-2" style={{ backgroundColor: c.color }} />
                      <span className="text-gray-700 dark:text-slate-300">{c.name}</span>
                    </div>
                    <span className="font-medium text-gray-900 dark:text-white">
                      {formatCurrency(c.value)}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function MetricCard({ title, value, trend, up, icon: Icon }) {
  return (
    <div className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs text-gray-500 dark:text-slate-400 uppercase font-medium">{title}</p>
        <div
          className={`p-1.5 rounded-lg ${up ? "bg-green-100 dark:bg-green-900/30 text-green-600" : "bg-red-100 dark:bg-red-900/30 text-red-600"}`}
        >
          <Icon size={14} />
        </div>
      </div>
      <p className="text-xl font-bold text-gray-900 dark:text-white">{value}</p>
      {trend && (
        <p className={`text-xs mt-1 font-semibold ${up ? "text-green-600" : "text-red-500"}`}>
          {trend} vs last month
        </p>
      )}
    </div>
  );
}

function QuickStat({ icon: Icon, label, value, color }) {
  return (
    <div className="bg-white dark:bg-slate-800 p-3 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 flex items-center gap-3">
      <Icon size={18} className={color} />
      <div>
        <p className="text-[10px] text-gray-500 dark:text-slate-400 uppercase">{label}</p>
        <p className="text-sm font-bold text-gray-900 dark:text-white">{value}</p>
      </div>
    </div>
  );
}
