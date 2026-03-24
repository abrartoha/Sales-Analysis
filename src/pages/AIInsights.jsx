import { useState } from "react";
import {
  BrainCircuit,
  Filter,
  Zap,
  TrendingUp,
  Package,
  Users,
  DollarSign,
} from "lucide-react";
import { aiInsights } from "../data/mockData";

const categoryIcons = {
  revenue: DollarSign,
  inventory: Package,
  trend: TrendingUp,
  customer: Users,
  operations: Zap,
};

const priorityColors = {
  critical: "border-red-500 bg-red-50 dark:bg-red-900/10",
  high: "border-blue-500 bg-blue-50 dark:bg-blue-900/10",
  medium: "border-yellow-500 bg-yellow-50 dark:bg-yellow-900/10",
  low: "border-gray-300 bg-gray-50 dark:bg-slate-700/50",
};

export default function AIInsights() {
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");

  const filtered = aiInsights
    .filter((i) => categoryFilter === "all" || i.category === categoryFilter)
    .filter((i) => priorityFilter === "all" || i.priority === priorityFilter);

  const categories = ["all", ...new Set(aiInsights.map((i) => i.category))];
  const priorities = ["all", "critical", "high", "medium", "low"];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center">
          <BrainCircuit size={28} className="mr-2 text-blue-600" /> AI Insights
          & Actions
        </h1>
        <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
          Smart recommendations powered by your data. Not just what happened --
          what to DO next.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        {[
          {
            label: "Total Insights",
            value: aiInsights.length,
            color: "text-blue-600",
          },
          {
            label: "Critical Actions",
            value: aiInsights.filter((i) => i.priority === "critical").length,
            color: "text-red-600",
          },
          {
            label: "Revenue Opportunities",
            value: aiInsights.filter((i) => i.category === "revenue").length,
            color: "text-green-600",
          },
          {
            label: "Est. Weekly Impact",
            value: "+$870",
            color: "text-purple-600",
          },
        ].map((item, i) => (
          <div
            key={i}
            className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700"
          >
            <p className="text-xs text-gray-500 dark:text-slate-400 uppercase font-medium">
              {item.label}
            </p>
            <p className={`text-xl font-bold mt-1 ${item.color}`}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1">
          {categories.map((c) => (
            <button
              key={c}
              onClick={() => setCategoryFilter(c)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors capitalize ${categoryFilter === c ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm" : "text-gray-600 dark:text-slate-400"}`}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1">
          {priorities.map((p) => (
            <button
              key={p}
              onClick={() => setPriorityFilter(p)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors capitalize ${priorityFilter === p ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm" : "text-gray-600 dark:text-slate-400"}`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((insight) => {
          const CategoryIcon = categoryIcons[insight.category] || Zap;
          return (
            <div
              key={insight.id}
              className={`p-5 rounded-xl border-l-4 shadow-sm ${priorityColors[insight.priority]} border border-gray-200 dark:border-slate-700`}
            >
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-center">
                  <span className="text-xl mr-2">{insight.icon}</span>
                  <h3 className="font-bold text-gray-900 dark:text-white">
                    {insight.title}
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${insight.priority === "critical" ? "bg-red-100 text-red-700" : insight.priority === "high" ? "bg-blue-100 text-blue-700" : insight.priority === "medium" ? "bg-yellow-100 text-yellow-700" : "bg-gray-100 text-gray-600"}`}
                  >
                    {insight.priority}
                  </span>
                  <CategoryIcon size={16} className="text-gray-400" />
                </div>
              </div>
              <p className="text-sm text-gray-600 dark:text-slate-400 mb-3">
                {insight.description}
              </p>
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">
                  {insight.impact}
                </span>
                <button className="px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs hover:bg-blue-700 transition-colors">
                  Take Action
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
