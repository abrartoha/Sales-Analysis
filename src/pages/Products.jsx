import { useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { Search, Download, Star } from "lucide-react";
import { products } from "../data/mockData";
import { formatCurrency, exportToCSV } from "../utils/helpers";

const categories = ["All", ...new Set(products.map((p) => p.category))];

export default function Products() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [sortBy, setSortBy] = useState("sold");

  const filtered = products
    .filter((p) => category === "All" || p.category === category)
    .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => b[sortBy] - a[sortBy]);

  const chartData = filtered.map((p) => ({
    name: p.name.length > 12 ? p.name.slice(0, 12) + ".." : p.name,
    revenue: p.price * p.sold,
    profit: (p.price - p.cost) * p.sold,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Products
          </h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">
            Performance analysis for all menu items
          </p>
        </div>
        <button
          onClick={() => exportToCSV(products, "products-report")}
          className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition-colors"
        >
          <Download size={16} className="mr-2" /> Export CSV
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="flex items-center bg-white dark:bg-slate-800 rounded-lg px-3 py-2 border border-gray-200 dark:border-slate-700">
          <Search size={16} className="text-gray-400 mr-2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products..."
            className="bg-transparent border-none outline-none text-sm w-48 text-gray-800 dark:text-white"
          />
        </div>
        <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1">
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${category === c ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm" : "text-gray-600 dark:text-slate-400"}`}
            >
              {c}
            </button>
          ))}
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white"
        >
          <option value="sold">Sort by Units Sold</option>
          <option value="price">Sort by Price</option>
          <option value="rating">Sort by Rating</option>
        </select>
      </div>

      <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">
          Revenue vs Profit by Product
        </h2>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} layout="vertical">
              <CartesianGrid
                strokeDasharray="3 3"
                horizontal={false}
                stroke="#E5E7EB"
              />
              <XAxis
                type="number"
                tickFormatter={(v) => `$${v / 1000}k`}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                dataKey="name"
                type="category"
                axisLine={false}
                tickLine={false}
                width={100}
                tick={{ fontSize: 11 }}
              />
              <Tooltip formatter={(v) => formatCurrency(v)} />
              <Bar
                dataKey="revenue"
                fill="#3B82F6"
                radius={[0, 4, 4, 0]}
                name="Revenue"
              />
              <Bar
                dataKey="profit"
                fill="#10B981"
                radius={[0, 4, 4, 0]}
                name="Profit"
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 dark:bg-slate-700 border-b border-gray-200 dark:border-slate-600">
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
                  Cost
                </th>
                <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Margin
                </th>
                <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Sold
                </th>
                <th className="text-right py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Revenue
                </th>
                <th className="text-center py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Rating
                </th>
                <th className="text-center py-3 px-4 font-medium text-gray-500 dark:text-slate-400">
                  Trend
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr
                  key={p.id}
                  className="border-b border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/50"
                >
                  <td className="py-3 px-4 font-medium text-gray-900 dark:text-white">
                    {p.name}
                  </td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-1 bg-gray-100 dark:bg-slate-700 rounded text-xs text-gray-600 dark:text-slate-300">
                      {p.category}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">
                    {formatCurrency(p.price)}
                  </td>
                  <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">
                    {formatCurrency(p.cost)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <span
                      className={`font-medium ${(p.price - p.cost) / p.price > 0.65 ? "text-green-600" : "text-yellow-600"}`}
                    >
                      {(((p.price - p.cost) / p.price) * 100).toFixed(0)}%
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">
                    {p.sold}
                  </td>
                  <td className="py-3 px-4 text-right font-medium text-gray-900 dark:text-white">
                    {formatCurrency(p.price * p.sold)}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span className="flex items-center justify-center text-yellow-500">
                      <Star size={14} className="mr-1 fill-current" />{" "}
                      {p.rating}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span
                      className={`text-xs font-bold px-2 py-1 rounded ${p.trend === "up" ? "bg-green-100 text-green-700" : p.trend === "down" ? "bg-red-100 text-red-700" : "bg-gray-100 text-gray-600"}`}
                    >
                      {p.trend === "up"
                        ? "\u2191 Up"
                        : p.trend === "down"
                          ? "\u2193 Down"
                          : "\u2192 Stable"}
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
