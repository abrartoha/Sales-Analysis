import { useState } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { Megaphone, TrendingUp, DollarSign, Eye, MousePointer, Mail } from "lucide-react";
import { useApiData } from "../hooks/useApiData";
import { formatCurrency } from "../utils/helpers";
import ComposeMessageModal from "../components/ComposeMessageModal";

export default function Marketing() {
  const { data: campaigns } = useApiData("/api/campaigns", []);
  const { data: customers } = useApiData("/api/customers", []);
  const [showCompose, setShowCompose] = useState(false);
  const [targetSegment, setTargetSegment] = useState("all");

  const segmentRecipients = customers
    .filter((c) => c.email && (targetSegment === "all" || c.segment === targetSegment))
    .map((c) => ({ name: c.name, email: c.email }));

  const chartData = campaigns.map((c) => ({
    name: c.name.length > 20 ? c.name.slice(0, 20) + ".." : c.name,
    impressions: c.impressions,
    clicks: c.clicks,
    conversions: c.conversions,
  }));
  const totalSpent = campaigns.reduce((sum, c) => sum + c.spent, 0);
  const totalConversions = campaigns.reduce((sum, c) => sum + c.conversions, 0);
  const avgROI = campaigns.length
    ? (campaigns.reduce((sum, c) => sum + c.roi, 0) / campaigns.length).toFixed(1)
    : "0";

  return (
    <div className="space-y-6">
      {showCompose && (
        <ComposeMessageModal recipients={segmentRecipients} onClose={() => setShowCompose(false)} />
      )}

      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center">
            <Megaphone size={24} className="mr-2" /> Marketing Analytics
          </h1>
          <p className="text-sm text-gray-500 dark:text-slate-400">Campaign performance and ROI tracking</p>
        </div>

        {/* Notify customers quick-send */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={targetSegment}
            onChange={(e) => setTargetSegment(e.target.value)}
            className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white flex-1 sm:flex-none"
          >
            <option value="all">All Customers</option>
            <option value="VIP">VIP only</option>
            <option value="Regular">Regular only</option>
            <option value="Normal">Normal only</option>
          </select>
          <button
            onClick={() => setShowCompose(true)}
            disabled={segmentRecipients.length === 0}
            className="flex items-center px-4 py-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white rounded-lg text-sm transition-colors"
          >
            <Mail size={16} className="mr-2" />
            Notify ({segmentRecipients.length})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: "Total Spent",
            value: formatCurrency(totalSpent),
            icon: DollarSign,
            color: "text-blue-600",
          },
          { label: "Total Impressions", value: "38K", icon: Eye, color: "text-purple-600" },
          {
            label: "Total Conversions",
            value: totalConversions,
            icon: MousePointer,
            color: "text-green-600",
          },
          { label: "Average ROI", value: `${avgROI}x`, icon: TrendingUp, color: "text-yellow-600" },
        ].map((item, i) => {
          const Icon = item.icon;
          return (
            <div
              key={i}
              className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-gray-500 dark:text-slate-400 uppercase font-medium">
                    {item.label}
                  </p>
                  <p className={`text-xl font-bold mt-1 ${item.color}`}>{item.value}</p>
                </div>
                <Icon size={20} className="text-gray-400" />
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Campaign Funnel</h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
              <YAxis axisLine={false} tickLine={false} />
              <Tooltip />
              <Legend />
              <Bar dataKey="impressions" fill="#8B5CF6" radius={[4, 4, 0, 0]} name="Impressions" />
              <Bar dataKey="clicks" fill="#3B82F6" radius={[4, 4, 0, 0]} name="Clicks" />
              <Bar dataKey="conversions" fill="#10B981" radius={[4, 4, 0, 0]} name="Conversions" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-50 dark:bg-slate-700 border-b border-gray-200 dark:border-slate-600">
                {[
                  "Campaign",
                  "Platform",
                  "Budget",
                  "Spent",
                  "Impressions",
                  "Clicks",
                  "Conversions",
                  "ROI",
                  "Status",
                ].map((h) => (
                  <th
                    key={h}
                    className={`py-3 px-4 font-medium text-gray-500 ${["Budget", "Spent", "Impressions", "Clicks", "Conversions", "ROI"].includes(h) ? "text-right" : h === "Status" ? "text-center" : "text-left"}`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => (
                <tr
                  key={c.id}
                  className="border-b border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/50"
                >
                  <td className="py-3 px-4 font-medium text-gray-900 dark:text-white">{c.name}</td>
                  <td className="py-3 px-4">
                    <span className="px-2 py-1 bg-gray-100 dark:bg-slate-700 rounded text-xs">
                      {c.platform}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-gray-500">{formatCurrency(c.budget)}</td>
                  <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">
                    {formatCurrency(c.spent)}
                  </td>
                  <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">
                    {c.impressions.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">{c.clicks}</td>
                  <td className="py-3 px-4 text-right font-medium text-gray-900 dark:text-white">
                    {c.conversions}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <span className={`font-bold ${c.roi >= 3 ? "text-green-600" : "text-yellow-600"}`}>
                      {c.roi}x
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span
                      className={`px-2 py-1 rounded text-xs font-medium capitalize ${c.status === "active" ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"}`}
                    >
                      {c.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-gradient-to-br from-green-50 to-blue-50 dark:from-green-900/20 dark:to-blue-900/20 p-6 rounded-xl border border-green-100 dark:border-green-800">
        <h2 className="text-lg font-bold text-green-800 dark:text-green-300 mb-3">
          AI Marketing Recommendations
        </h2>
        <div className="space-y-3 text-sm">
          <div className="bg-white dark:bg-slate-800 p-3 rounded-lg shadow-sm border-l-4 border-green-500">
            <p className="font-bold text-gray-800 dark:text-white">
              Best Performing: Loyalty Program (8.5x ROI)
            </p>
            <p className="text-gray-600 dark:text-slate-400">
              Email campaigns have the highest conversion rate. Consider expanding your loyalty program with a
              referral bonus.
            </p>
          </div>
          <div className="bg-white dark:bg-slate-800 p-3 rounded-lg shadow-sm border-l-4 border-blue-500">
            <p className="font-bold text-gray-800 dark:text-white">Scale TikTok Presence</p>
            <p className="text-gray-600 dark:text-slate-400">
              Your Student Happy Hour campaign has the highest impression count (15K) at the lowest budget.
              Double the budget to reach more students.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
