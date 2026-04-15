import { useState } from "react";
import {
  Bot, Zap, CheckCircle, XCircle, Clock, RefreshCw,
  History, Activity, ChevronDown, ChevronUp, AlertTriangle,
  Package, Users, TrendingDown, CalendarClock, Sparkles,
} from "lucide-react";
import { useApiData } from "../hooks/useApiData";
import { apiPost } from "../api/client";

const typeConfig = {
  promotion: { color: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400", label: "Promotion" },
  inventory_action: { color: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400", label: "Inventory" },
  customer_outreach: { color: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400", label: "Outreach" },
  staffing: { color: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400", label: "Staffing" },
  menu_change: { color: "bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-400", label: "Menu" },
};

const triggerIcons = {
  sales_drop: TrendingDown,
  inventory_alert: Package,
  dormant_customer: Users,
  slow_period_prediction: CalendarClock,
};

const severityColors = {
  critical: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  high: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
  medium: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400",
  low: "bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-400",
};

const statusBadge = {
  approved: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
  rejected: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  pending: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400",
  expired: "bg-gray-100 text-gray-500 dark:bg-slate-700 dark:text-slate-500",
};

function timeAgo(isoStr) {
  if (!isoStr) return "Never";
  const diff = Date.now() - new Date(isoStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function AIAgent() {
  const [tab, setTab] = useState("pending");
  const { data: pending, loading: pendingLoading, refetch: refetchPending } = useApiData("/api/suggestions", []);
  const { data: statsData, refetch: refetchStats } = useApiData("/api/suggestions/stats", {});
  const { data: historyData, refetch: refetchHistory } = useApiData("/api/suggestions/history", { suggestions: [] });
  const { data: triggers, refetch: refetchTriggers } = useApiData("/api/suggestions/triggers", []);
  const [scanning, setScanning] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectFeedback, setRejectFeedback] = useState("");
  const [actionLoading, setActionLoading] = useState(null);

  const refetchAll = () => {
    refetchPending();
    refetchStats();
    refetchHistory();
    refetchTriggers();
  };

  const handleScan = async () => {
    setScanning(true);
    try {
      await apiPost("/api/suggestions/run", {});
      refetchAll();
    } catch (err) {
      console.error("Scan failed:", err);
    } finally {
      setScanning(false);
    }
  };

  const handleApprove = async (id) => {
    setActionLoading(id);
    try {
      await apiPost(`/api/suggestions/${id}/approve`, {});
      refetchAll();
    } catch (err) {
      console.error("Approve failed:", err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (id) => {
    setActionLoading(id);
    try {
      await apiPost(`/api/suggestions/${id}/reject`, { feedback: rejectFeedback });
      setRejectingId(null);
      setRejectFeedback("");
      refetchAll();
    } catch (err) {
      console.error("Reject failed:", err);
    } finally {
      setActionLoading(null);
    }
  };

  const tabs = [
    { id: "pending", label: "Pending", icon: Zap, count: pending.length },
    { id: "history", label: "History", icon: History },
    { id: "triggers", label: "Trigger Feed", icon: Activity },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center">
          <Bot size={28} className="mr-2 text-indigo-600" /> AI Agent
        </h1>
        <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
          Autonomous pattern detection and smart suggestions for your cafe
        </p>
      </div>

      {/* Stats Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: "Pending Actions", value: statsData.pending ?? 0, color: "text-yellow-600" },
          { label: "Approved", value: statsData.approved ?? 0, color: "text-green-600" },
          { label: "Rejected", value: statsData.rejected ?? 0, color: "text-red-600" },
          { label: "Total Generated", value: statsData.total ?? 0, color: "text-blue-600" },
          { label: "Last Scan", value: timeAgo(statsData.lastScanAt), color: "text-indigo-600", isText: true },
        ].map((item, i) => (
          <div key={i} className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
            <p className="text-xs text-gray-500 dark:text-slate-400 uppercase font-medium">{item.label}</p>
            <p className={`text-xl font-bold mt-1 ${item.color}`}>
              {item.isText ? item.value : item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Scan Button + Tab Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                tab === t.id
                  ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm"
                  : "text-gray-600 dark:text-slate-400"
              }`}
            >
              <t.icon size={14} className="mr-1.5" />
              {t.label}
              {t.count != null && t.count > 0 && (
                <span className="ml-1.5 bg-indigo-600 text-white text-[10px] px-1.5 py-0.5 rounded-full">{t.count}</span>
              )}
            </button>
          ))}
        </div>

        <button
          onClick={handleScan}
          disabled={scanning}
          className="flex items-center px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors disabled:opacity-50"
        >
          <RefreshCw size={16} className={`mr-2 ${scanning ? "animate-spin" : ""}`} />
          {scanning ? "Scanning..." : "Run Scan Now"}
        </button>
      </div>

      {/* Tab Content */}
      {tab === "pending" && (
        <PendingTab
          suggestions={pending}
          loading={pendingLoading}
          expandedId={expandedId}
          setExpandedId={setExpandedId}
          rejectingId={rejectingId}
          setRejectingId={setRejectingId}
          rejectFeedback={rejectFeedback}
          setRejectFeedback={setRejectFeedback}
          actionLoading={actionLoading}
          onApprove={handleApprove}
          onReject={handleReject}
        />
      )}

      {tab === "history" && (
        <HistoryTab suggestions={historyData.suggestions || []} />
      )}

      {tab === "triggers" && (
        <TriggersTab triggers={triggers} />
      )}
    </div>
  );
}

// ─── Pending Suggestions Tab ──────────────────────────────────────────────────
function PendingTab({
  suggestions, loading, expandedId, setExpandedId,
  rejectingId, setRejectingId, rejectFeedback, setRejectFeedback,
  actionLoading, onApprove, onReject,
}) {
  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (suggestions.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 p-12 text-center">
        <Sparkles size={48} className="mx-auto text-indigo-400 mb-4" />
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">No Pending Suggestions</h3>
        <p className="text-sm text-gray-500 dark:text-slate-400 max-w-md mx-auto">
          The AI agent is monitoring your cafe and will generate actionable suggestions when patterns are detected.
          You can also click "Run Scan Now" to trigger an immediate analysis.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {suggestions.map((s) => {
        const cfg = typeConfig[s.suggestionType] || typeConfig.promotion;
        const isExpanded = expandedId === s.id;
        const isRejecting = rejectingId === s.id;
        const isLoading = actionLoading === s.id;

        return (
          <div
            key={s.id}
            className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden"
          >
            <div className="p-5">
              {/* Header Row */}
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${cfg.color}`}>
                    {cfg.label}
                  </span>
                  <span className="text-xs text-gray-400 dark:text-slate-500">{timeAgo(s.createdAt)}</span>
                </div>
                {s.expectedImpact && (
                  <span className="text-sm font-semibold text-green-600 dark:text-green-400">{s.expectedImpact}</span>
                )}
              </div>

              {/* Title + Description */}
              <h3 className="text-base font-bold text-gray-900 dark:text-white mb-2">{s.title}</h3>
              <p className="text-sm text-gray-600 dark:text-slate-400 mb-3">{s.description}</p>

              {/* Action Items */}
              {s.actionItems && s.actionItems.length > 0 && (
                <div className="mb-3 space-y-1.5">
                  {s.actionItems.map((item, i) => (
                    <div key={i} className="flex items-start text-sm">
                      <span className="text-indigo-500 font-bold mr-2 mt-0.5">{i + 1}.</span>
                      <span className="text-gray-700 dark:text-slate-300">{item}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Expandable Reasoning */}
              {s.reasoning && (
                <button
                  onClick={() => setExpandedId(isExpanded ? null : s.id)}
                  className="flex items-center text-xs text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-300 mb-3"
                >
                  {isExpanded ? <ChevronUp size={14} className="mr-1" /> : <ChevronDown size={14} className="mr-1" />}
                  {isExpanded ? "Hide reasoning" : "Show reasoning"}
                </button>
              )}
              {isExpanded && s.reasoning && (
                <div className="bg-gray-50 dark:bg-slate-700/50 rounded-lg p-3 mb-3 text-sm text-gray-600 dark:text-slate-400 italic">
                  {s.reasoning}
                </div>
              )}

              {/* Reject Feedback Modal */}
              {isRejecting && (
                <div className="bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800 rounded-lg p-3 mb-3">
                  <p className="text-sm text-red-700 dark:text-red-400 mb-2">Why are you rejecting this? (optional)</p>
                  <textarea
                    value={rejectFeedback}
                    onChange={(e) => setRejectFeedback(e.target.value)}
                    placeholder="e.g. Not relevant right now, already tried this..."
                    className="w-full px-3 py-2 text-sm border border-red-200 dark:border-red-800 rounded-lg bg-white dark:bg-slate-800 text-gray-900 dark:text-white resize-none"
                    rows={2}
                  />
                  <div className="flex gap-2 mt-2">
                    <button
                      onClick={() => onReject(s.id)}
                      disabled={isLoading}
                      className="px-3 py-1.5 bg-red-600 text-white rounded-lg text-xs font-medium hover:bg-red-700 disabled:opacity-50"
                    >
                      {isLoading ? "Rejecting..." : "Confirm Reject"}
                    </button>
                    <button
                      onClick={() => { setRejectingId(null); setRejectFeedback(""); }}
                      className="px-3 py-1.5 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 rounded-lg text-xs font-medium hover:bg-gray-300"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              {!isRejecting && (
                <div className="flex items-center gap-2 pt-2 border-t border-gray-100 dark:border-slate-700">
                  <button
                    onClick={() => onApprove(s.id)}
                    disabled={isLoading}
                    className="flex items-center px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 transition-colors disabled:opacity-50"
                  >
                    <CheckCircle size={16} className="mr-1.5" />
                    {isLoading ? "Approving..." : "Approve"}
                  </button>
                  <button
                    onClick={() => setRejectingId(s.id)}
                    className="flex items-center px-4 py-2 bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-300 rounded-lg text-sm font-medium hover:bg-gray-200 dark:hover:bg-slate-600 transition-colors"
                  >
                    <XCircle size={16} className="mr-1.5" />
                    Reject
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── History Tab ──────────────────────────────────────────────────────────────
function HistoryTab({ suggestions }) {
  const [expandedId, setExpandedId] = useState(null);

  if (suggestions.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 p-12 text-center">
        <History size={48} className="mx-auto text-gray-400 mb-4" />
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">No History Yet</h3>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          Approved and rejected suggestions will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 dark:border-slate-700">
              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 dark:text-slate-400 uppercase">Date</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 dark:text-slate-400 uppercase">Type</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 dark:text-slate-400 uppercase">Title</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 dark:text-slate-400 uppercase">Status</th>
              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 dark:text-slate-400 uppercase">Impact</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
            {suggestions.map((s) => {
              const cfg = typeConfig[s.suggestionType] || typeConfig.promotion;
              const status = s.status === "pending" && s.expiresAt && new Date(s.expiresAt) < new Date() ? "expired" : s.status;
              const isExpanded = expandedId === s.id;

              return (
                <tr
                  key={s.id}
                  className="hover:bg-gray-50 dark:hover:bg-slate-700/50 cursor-pointer"
                  onClick={() => setExpandedId(isExpanded ? null : s.id)}
                >
                  <td className="px-4 py-3 text-gray-600 dark:text-slate-400 whitespace-nowrap">
                    {new Date(s.createdAt).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${cfg.color}`}>{cfg.label}</span>
                  </td>
                  <td className="px-4 py-3 text-gray-900 dark:text-white font-medium">{s.title}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${statusBadge[status] || statusBadge.pending}`}>
                      {status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-slate-400 text-xs">{s.expectedImpact || "-"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Triggers Feed Tab ────────────────────────────────────────────────────────
function TriggersTab({ triggers }) {
  if (triggers.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 p-12 text-center">
        <Activity size={48} className="mx-auto text-gray-400 mb-4" />
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">No Triggers Detected Yet</h3>
        <p className="text-sm text-gray-500 dark:text-slate-400">
          The pattern engine runs every 30 minutes. Click "Run Scan Now" to check immediately.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {triggers.map((t) => {
        const TriggerIcon = triggerIcons[t.triggerType] || AlertTriangle;
        const sevColor = severityColors[t.severity] || severityColors.medium;

        return (
          <div
            key={t.id}
            className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 p-4 flex items-start gap-3"
          >
            <div className="mt-0.5 p-2 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg">
              <TriggerIcon size={18} className="text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${sevColor}`}>
                  {t.severity}
                </span>
                <span className="text-xs text-gray-400 dark:text-slate-500">
                  {timeAgo(t.detectedAt)}
                </span>
              </div>
              <h4 className="text-sm font-semibold text-gray-900 dark:text-white">{t.title}</h4>
              {t.details && (
                <p className="text-xs text-gray-500 dark:text-slate-400 mt-1 truncate">
                  {t.triggerType === "inventory_alert" && t.details.items
                    ? `Items: ${t.details.items.map((i) => i.name).join(", ")}`
                    : t.triggerType === "dormant_customer" && t.details.count
                    ? `${t.details.count} customers, e.g. ${t.details.sampleCustomers?.[0]?.name || "N/A"}`
                    : t.triggerType === "sales_drop"
                    ? `$${t.details.currentSales} vs avg $${t.details.avgSales} (${t.details.dropPercent}% drop)`
                    : t.triggerType === "slow_period_prediction" && t.details.slowHours
                    ? `${t.details.day}: ${t.details.slowHours.map((h) => `${h.hour}:00`).join(", ")}`
                    : JSON.stringify(t.details).slice(0, 100)}
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
