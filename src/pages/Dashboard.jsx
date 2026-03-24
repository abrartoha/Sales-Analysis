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
  ShoppingBag,
  TrendingUp,
  BrainCircuit,
  AlertCircle,
  ArrowRight,
} from "lucide-react";
import { Link } from "react-router-dom";
import MetricCard from "../components/MetricCard";
import BusinessHealthScore from "../components/BusinessHealthScore";
import DateRangeSelector from "../components/DateRangeSelector";
import {
  hourlySales,
  weeklyRevenue,
  products,
  aiInsights,
} from "../data/mockData";
import { formatCurrency } from "../utils/helpers";

const categoryData = [
  { name: "Coffee", value: 4183, color: "#3B82F6" },
  { name: "Specialty", value: 1468, color: "#8B5CF6" },
  { name: "Pastry", value: 2135, color: "#F59E0B" },
  { name: "Food", value: 735, color: "#10B981" },
];

export default function Dashboard() {
  const topInsights = aiInsights
    .filter((i) => i.priority === "high" || i.priority === "critical")
    .slice(0, 3);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Dashboard
          </h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            Melbourne CBD Cafe &middot; Tuesday, March 24, 2026
          </p>
        </div>
        <div className="flex items-center gap-4">
          <DateRangeSelector />
          <BusinessHealthScore score={88} />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Today's Revenue"
          value="$1,830"
          trend="+12%"
          up
          icon={DollarSign}
        />
        <MetricCard
          title="Transactions"
          value="245"
          trend="+5%"
          up
          icon={ShoppingBag}
        />
        <MetricCard
          title="Avg Order Value"
          value="$7.46"
          trend="-2%"
          up={false}
          icon={TrendingUp}
        />
        <MetricCard
          title="Customers Today"
          value="198"
          trend="+8%"
          up
          icon={Users}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 p-6 rounded-xl border border-blue-100 dark:border-blue-800 lg:col-span-1">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center text-blue-800 dark:text-blue-300">
              <BrainCircuit size={22} className="mr-2" />
              <h2 className="text-lg font-bold">What to Do Next</h2>
            </div>
            <Link
              to="/ai-insights"
              className="text-xs text-blue-600 hover:text-blue-800 flex items-center"
            >
              View all <ArrowRight size={12} className="ml-1" />
            </Link>
          </div>
          <ul className="space-y-3">
            {topInsights.map((insight) => (
              <li
                key={insight.id}
                className={`bg-white dark:bg-slate-800 p-3 rounded-lg shadow-sm text-sm border-l-4 ${
                  insight.priority === "critical"
                    ? "border-red-500"
                    : "border-blue-500"
                }`}
              >
                <span className="font-bold text-gray-800 dark:text-white flex items-center mb-1">
                  {insight.priority === "critical" && (
                    <AlertCircle size={14} className="mr-1 text-red-500" />
                  )}
                  {insight.icon} {insight.title}
                </span>
                <p className="text-gray-600 dark:text-slate-400">
                  {insight.description}
                </p>
                <p className="text-xs text-blue-600 dark:text-blue-400 mt-2 font-semibold">
                  {insight.impact}
                </p>
              </li>
            ))}
          </ul>
        </div>

        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 lg:col-span-2">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
            Weekly Revenue
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weeklyRevenue}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E5E7EB"
                />
                <XAxis
                  dataKey="day"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12 }}
                />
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
                />
                <Line
                  type="monotone"
                  dataKey="costs"
                  stroke="#EF4444"
                  strokeWidth={2}
                  strokeDasharray="5 5"
                  dot={{ r: 3 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 lg:col-span-2">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
            Peak Hours (Today)
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hourlySales}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#E5E7EB"
                />
                <XAxis
                  dataKey="time"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 12 }}
                />
                <Tooltip />
                <Bar dataKey="sales" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
            Sales by Category
          </h2>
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
                <Tooltip formatter={(v) => `${v} sold`} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-2 mt-2">
            {categoryData.map((c) => (
              <div
                key={c.name}
                className="flex items-center justify-between text-sm"
              >
                <div className="flex items-center">
                  <div
                    className="w-3 h-3 rounded-full mr-2"
                    style={{ backgroundColor: c.color }}
                  />
                  <span className="text-gray-700 dark:text-slate-300">
                    {c.name}
                  </span>
                </div>
                <span className="font-medium text-gray-900 dark:text-white">
                  {c.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">
            Top Products
          </h2>
          <Link
            to="/products"
            className="text-sm text-blue-600 hover:text-blue-800 flex items-center"
          >
            View all <ArrowRight size={14} className="ml-1" />
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 dark:border-slate-700">
                <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Product
                </th>
                <th className="text-left py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Category
                </th>
                <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Price
                </th>
                <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Sold
                </th>
                <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Revenue
                </th>
                <th className="text-center py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Trend
                </th>
              </tr>
            </thead>
            <tbody>
              {products.slice(0, 5).map((p) => (
                <tr
                  key={p.id}
                  className="border-b border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/50"
                >
                  <td className="py-3 px-4 font-medium text-gray-900 dark:text-white">
                    {p.name}
                  </td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-1 bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-300 rounded text-xs">
                      {p.category}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">
                    {formatCurrency(p.price)}
                  </td>
                  <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">
                    {p.sold}
                  </td>
                  <td className="py-3 px-4 text-right font-medium text-gray-900 dark:text-white">
                    {formatCurrency(p.price * p.sold)}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span
                      className={`text-xs font-medium ${
                        p.trend === "up"
                          ? "text-green-600"
                          : p.trend === "down"
                            ? "text-red-500"
                            : "text-gray-500"
                      }`}
                    >
                      {p.trend === "up"
                        ? "\u2191"
                        : p.trend === "down"
                          ? "\u2193"
                          : "\u2192"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
