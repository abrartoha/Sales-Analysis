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
import { Store, MapPin, Star, Users, DollarSign } from "lucide-react";
import { branches } from "../data/mockData";
import { formatCurrency } from "../utils/helpers";

export default function Branches() {
  const chartData = branches.map((b) => ({
    name: b.name,
    revenue: b.revenue,
    orders: b.orders,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center">
          <Store size={24} className="mr-2" /> Multi-Branch Management
        </h1>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Compare performance across all locations
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {branches.map((branch) => (
          <div
            key={branch.id}
            className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700"
          >
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-bold text-gray-900 dark:text-white text-lg">
                  {branch.name}
                </h3>
                <p className="text-xs text-gray-500 flex items-center mt-1">
                  <MapPin size={12} className="mr-1" /> {branch.address}
                </p>
              </div>
              <span className="px-2 py-1 bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 rounded text-xs font-medium capitalize">
                {branch.status}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-gray-500 flex items-center">
                  <DollarSign size={12} className="mr-1" /> Revenue (MTD)
                </p>
                <p className="text-lg font-bold text-gray-900 dark:text-white">
                  {formatCurrency(branch.revenue)}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-500 flex items-center">
                  <Users size={12} className="mr-1" /> Orders
                </p>
                <p className="text-lg font-bold text-gray-900 dark:text-white">
                  {branch.orders.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-500 flex items-center">
                  <Star size={12} className="mr-1" /> Rating
                </p>
                <p className="text-lg font-bold text-yellow-600">
                  {branch.rating}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-500">Staff</p>
                <p className="text-lg font-bold text-gray-900 dark:text-white">
                  {branch.staff}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
          Branch Comparison
        </h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#E5E7EB"
              />
              <XAxis dataKey="name" axisLine={false} tickLine={false} />
              <YAxis
                yAxisId="left"
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `$${v / 1000}k`}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                formatter={(v, name) =>
                  name === "revenue" ? formatCurrency(v) : v
                }
              />
              <Legend />
              <Bar
                yAxisId="left"
                dataKey="revenue"
                fill="#3B82F6"
                radius={[4, 4, 0, 0]}
                name="Revenue"
              />
              <Bar
                yAxisId="right"
                dataKey="orders"
                fill="#10B981"
                radius={[4, 4, 0, 0]}
                name="Orders"
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-gradient-to-br from-blue-50 to-purple-50 dark:from-blue-900/20 dark:to-purple-900/20 p-6 rounded-xl border border-blue-100 dark:border-blue-800">
        <h2 className="text-lg font-bold text-blue-800 dark:text-blue-300 mb-3">
          Branch Insights
        </h2>
        <div className="space-y-3 text-sm">
          <div className="bg-white dark:bg-slate-800 p-3 rounded-lg shadow-sm border-l-4 border-purple-500">
            <p className="font-bold text-gray-800 dark:text-white">
              Fitzroy has the highest rating (4.8)
            </p>
            <p className="text-gray-600 dark:text-slate-400">
              Consider implementing Fitzroy's customer service practices across
              other branches.
            </p>
          </div>
          <div className="bg-white dark:bg-slate-800 p-3 rounded-lg shadow-sm border-l-4 border-blue-500">
            <p className="font-bold text-gray-800 dark:text-white">
              Melbourne CBD generates the most revenue
            </p>
            <p className="text-gray-600 dark:text-slate-400">
              But has the lowest rating (4.6). Focus on improving service
              quality -- could unlock additional 10% revenue growth.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
