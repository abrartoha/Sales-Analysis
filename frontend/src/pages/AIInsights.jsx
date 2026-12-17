import { useState } from "react";
import {
  BrainCircuit,
  Zap,
  CheckCircle,
  XCircle,
  Clock,
  RefreshCw,
  History,
  Activity,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Package,
  Users,
  TrendingDown,
  CalendarClock,
  Sparkles,
  DollarSign,
} from "lucide-react";
import { useApiData } from "../hooks/useApiData";
import { apiPost } from "../api/client";

/* ═══════════════════ CONSTANTS ═══════════════════ */

const typeConfig = {
  promotion: {
    color: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
    label: "Promotion",
    icon: DollarSign,
  },
  inventory_action: {
    color: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
    label: "Inventory",
    icon: Package,
  },
  customer_outreach: {
    color: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
    label: "Outreach",
    icon: Users,
  },
  staffing: {
    color: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
    label: "Staffing",
    icon: Users,
  },
  menu_change: {
    color: "bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-400",
    label: "Menu",
    icon: Zap,
  },
};

const triggerIcons = {
  sales_drop: TrendingDown,
  inventory_alert: Package,
  dormant_customer: Users,
  slow_period_prediction: CalendarClock,
};

const severityConfig = {
  critical: {
    color: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
    dot: "bg-red-600",
    ring: "ring-red-200 dark:ring-red-800",
  },
  high: {
    color: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400",
    dot: "bg-orange-500",
    ring: "ring-orange-200 dark:ring-orange-800",
  },
  medium: {
    color: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400",
    dot: "bg-yellow-500",
    ring: "ring-yellow-200 dark:ring-yellow-800",
  },
  low: {
    color: "bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300",
    dot: "bg-gray-400",
    ring: "ring-gray-200 dark:ring-slate-700",
  },
};

const statusBadge = {
  approved: {
    color: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
    icon: CheckCircle,
  },
  rejected: { color: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300", icon: XCircle },
  pending: { color: "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400", icon: Clock },
  expired: { color: "bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300", icon: Clock },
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

/* ═══════════════════ MAIN COMPONENT ═══════════════════ */

export default function AIInsights() {
  // AI Agent data
  const {
    data: pending,
    loading: pendingLoading,
    refetch: refetchPending,
  } = useApiData("/api/suggestions", []);
  const { data: statsData, refetch: refetchStats } = useApiData("/api/suggestions/stats", {});
  const { data: historyData, refetch: refetchHistory } = useApiData("/api/suggestions/history", {
    suggestions: [],
  });
  const { data: triggers, refetch: refetchTriggers } = useApiData("/api/suggestions/triggers", []);

  const [scanning, setScanning] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectFeedback, setRejectFeedback] = useState("");
  const [actionLoading, setActionLoading] = useState(null);
  const [showHistory, setShowHistory] = useState(true);
  const [showTriggers, setShowTriggers] = useState(true);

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

  const history = historyData.suggestions || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center">
            <BrainCircuit size={28} className="mr-2 text-blue-600 dark:text-blue-400" /> AI Insights
          </h1>
          <p className="text-sm text-gray-600 dark:text-slate-400 mt-0.5">
            Patterns spotted in your sales, stock and customers, each with a suggested action for you to
            approve or dismiss.
            {statsData.engine && (
              <span className="block text-xs mt-1">
                Suggestions are currently written by{" "}
                {statsData.engine.mode === "ai"
                  ? `the AI model (${statsData.engine.model})`
                  : "the built-in playbook"}
                .
              </span>
            )}
          </p>
        </div>
        <button
          onClick={handleScan}
          disabled={scanning}
          className="flex items-center px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors disabled:opacity-50"
        >
          <RefreshCw size={16} className={`mr-2 ${scanning ? "animate-spin" : ""}`} />
          {scanning ? "Scanning…" : "Run Scan Now"}
        </button>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <StatCard
          label="Pending Actions"
          value={statsData.pending ?? 0}
          color="text-yellow-700 dark:text-yellow-400"
          icon={Zap}
          alert={statsData.pending > 0}
        />
        <StatCard
          label="Approved"
          value={statsData.approved ?? 0}
          color="text-green-700 dark:text-green-400"
          icon={CheckCircle}
        />
        <StatCard
          label="Rejected"
          value={statsData.rejected ?? 0}
          color="text-red-600 dark:text-red-400"
          icon={XCircle}
        />
        <StatCard
          label="Total Generated"
          value={statsData.total ?? 0}
          color="text-blue-600 dark:text-blue-400"
          icon={BrainCircuit}
        />
        <StatCard
          label="Last Scan"
          value={timeAgo(statsData.lastScanAt)}
          color="text-indigo-600 dark:text-indigo-400"
          icon={Clock}
          isText
        />
      </div>

      {/* ═══ SECTION 1: Action Required ═══ */}
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-200 dark:border-slate-700 bg-yellow-50/50 dark:bg-yellow-900/5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-yellow-100 dark:bg-yellow-900/30">
                <Zap size={16} className="text-yellow-700 dark:text-yellow-400" />
              </div>
              <div>
                <h2 className="text-base font-bold text-gray-900 dark:text-white">Action Required</h2>
                <p className="text-xs text-gray-600 dark:text-slate-400">
                  {pending.length} suggestion{pending.length !== 1 ? "s" : ""} awaiting your decision
                </p>
              </div>
            </div>
            {pending.length > 0 && (
              <span className="px-2.5 py-1 bg-yellow-200 dark:bg-yellow-800 text-yellow-800 dark:text-yellow-200 text-xs font-bold rounded-full">
                {pending.length}
              </span>
            )}
          </div>
        </div>
        <div className="p-5">
          {pendingLoading ? (
            <div className="flex justify-center py-8">
              <div className="w-8 h-8 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : pending.length === 0 ? (
            <div className="text-center py-8">
              <Sparkles size={36} className="mx-auto text-gray-300 dark:text-slate-600 mb-2" />
              <p className="text-sm font-medium text-gray-900 dark:text-white">All Clear</p>
              <p className="text-xs text-gray-600 dark:text-slate-400 mt-0.5 max-w-sm mx-auto">
                No pending suggestions. The AI is monitoring your cafe and will alert you when it spots
                something.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {pending.map((s) => (
                <SuggestionCard
                  key={s.id}
                  suggestion={s}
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
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ═══ SECTION 2: Recent Alerts ═══ */}
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
        <button
          onClick={() => setShowTriggers((v) => !v)}
          className="w-full px-5 py-4 border-b border-gray-200 dark:border-slate-700 bg-indigo-50/50 dark:bg-indigo-900/5 flex items-center justify-between hover:bg-indigo-50 dark:hover:bg-indigo-900/10 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-indigo-100 dark:bg-indigo-900/30">
              <Activity size={16} className="text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="text-left">
              <h2 className="text-base font-bold text-gray-900 dark:text-white">Recent Alerts</h2>
              <p className="text-xs text-gray-600 dark:text-slate-400">
                Business patterns detected by the AI engine
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {triggers.length > 0 && (
              <span className="px-2 py-0.5 bg-indigo-200 dark:bg-indigo-800 text-indigo-800 dark:text-indigo-200 text-[10px] font-bold rounded-full">
                {triggers.length}
              </span>
            )}
            {showTriggers ? (
              <ChevronUp size={16} className="text-gray-500 dark:text-slate-400" />
            ) : (
              <ChevronDown size={16} className="text-gray-500 dark:text-slate-400" />
            )}
          </div>
        </button>
        {showTriggers && (
          <div className="p-5">
            {triggers.length === 0 ? (
              <div className="text-center py-6">
                <Activity size={32} className="mx-auto text-gray-300 dark:text-slate-600 mb-2" />
                <p className="text-sm text-gray-600 dark:text-slate-400">
                  No alerts yet. The engine runs every 30 minutes.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {triggers.slice(0, 10).map((t) => (
                  <TriggerCard key={t.id} trigger={t} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ═══ SECTION 3: Decision History ═══ */}
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
        <button
          onClick={() => setShowHistory((v) => !v)}
          className="w-full px-5 py-4 border-b border-gray-200 dark:border-slate-700 flex items-center justify-between hover:bg-gray-50 dark:hover:bg-slate-700/50 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-gray-100 dark:bg-slate-700">
              <History size={16} className="text-gray-600 dark:text-slate-400" />
            </div>
            <div className="text-left">
              <h2 className="text-base font-bold text-gray-900 dark:text-white">Decision History</h2>
              <p className="text-xs text-gray-600 dark:text-slate-400">
                Past suggestions you've approved or rejected
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {history.length > 0 && (
              <span className="px-2 py-0.5 bg-gray-200 dark:bg-slate-700 text-gray-600 dark:text-slate-300 text-[10px] font-bold rounded-full">
                {history.length}
              </span>
            )}
            {showHistory ? (
              <ChevronUp size={16} className="text-gray-500 dark:text-slate-400" />
            ) : (
              <ChevronDown size={16} className="text-gray-500 dark:text-slate-400" />
            )}
          </div>
        </button>
        {showHistory && (
          <div>
            {history.length === 0 ? (
              <div className="text-center py-8 px-5">
                <History size={32} className="mx-auto text-gray-300 dark:text-slate-600 mb-2" />
                <p className="text-sm text-gray-600 dark:text-slate-400">
                  Your approved and rejected suggestions will appear here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto" role="region" aria-label="Decision history" tabIndex={0}>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-700/50">
                      <th className="text-left px-4 py-3 text-xs font-medium text-gray-600 dark:text-slate-300">
                        Date
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-gray-600 dark:text-slate-300">
                        Type
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-gray-600 dark:text-slate-300">
                        Suggestion
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-gray-600 dark:text-slate-300">
                        Decision
                      </th>
                      <th className="text-left px-4 py-3 text-xs font-medium text-gray-600 dark:text-slate-300 hidden sm:table-cell">
                        Impact
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-slate-700">
                    {history.map((s) => {
                      const cfg = typeConfig[s.suggestionType] || typeConfig.promotion;
                      const status =
                        s.status === "pending" && s.expiresAt && new Date(s.expiresAt) < new Date()
                          ? "expired"
                          : s.status;
                      const badge = statusBadge[status] || statusBadge.pending;
                      const BadgeIcon = badge.icon;
                      return (
                        <tr key={s.id} className="hover:bg-gray-50 dark:hover:bg-slate-700/50">
                          <td className="px-4 py-3 text-gray-600 dark:text-slate-400 whitespace-nowrap text-xs">
                            {new Date(s.createdAt).toLocaleDateString("en-AU", {
                              day: "numeric",
                              month: "short",
                            })}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 rounded text-xs font-medium ${cfg.color}`}>
                              {cfg.label}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-gray-900 dark:text-white font-medium max-w-[300px] truncate">
                            {s.title}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium capitalize ${badge.color}`}
                            >
                              <BadgeIcon size={11} /> {status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-gray-600 dark:text-slate-400 text-xs hidden sm:table-cell">
                            {s.expectedImpact || "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ═══════════════════ SUB-COMPONENTS ═══════════════════ */

function StatCard({ label, value, color, icon: Icon, alert, isText }) {
  return (
    <div
      className={`p-4 rounded-xl shadow-sm border ${alert ? "border-yellow-300 dark:border-yellow-700 bg-yellow-50/50 dark:bg-yellow-900/10" : "border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800"}`}
    >
      <div className="flex items-center justify-between mb-1">
        <p className="text-[10px] text-gray-600 dark:text-slate-400 uppercase font-medium tracking-wide">
          {label}
        </p>
        <Icon size={14} className={color} />
      </div>
      <p className={`text-xl font-bold ${color}`}>{isText ? value : value}</p>
    </div>
  );
}

function SuggestionCard({
  suggestion: s,
  expandedId,
  setExpandedId,
  rejectingId,
  setRejectingId,
  rejectFeedback,
  setRejectFeedback,
  actionLoading,
  onApprove,
  onReject,
}) {
  const cfg = typeConfig[s.suggestionType] || typeConfig.promotion;
  const CfgIcon = cfg.icon;
  const isExpanded = expandedId === s.id;
  const isRejecting = rejectingId === s.id;
  const isLoading = actionLoading === s.id;

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
      <div className="p-5">
        {/* Header */}
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-2">
            <div className={`p-1.5 rounded-lg ${cfg.color}`}>
              <CfgIcon size={14} />
            </div>
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${cfg.color}`}>{cfg.label}</span>
            <span className="text-xs text-gray-500 dark:text-slate-400">{timeAgo(s.createdAt)}</span>
            <span
              className="px-2 py-0.5 rounded text-[10px] font-medium bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-slate-300"
              title={
                s.generatedBy === "ai"
                  ? "Written by the language model from your figures"
                  : "Written by the built-in playbook from your figures"
              }
            >
              {s.generatedBy === "ai" ? "AI written" : "Playbook"}
            </span>
          </div>
          {s.expectedImpact && (
            <span className="text-sm font-bold text-green-700 dark:text-green-400">{s.expectedImpact}</span>
          )}
        </div>

        {/* Content */}
        <h3 className="text-base font-bold text-gray-900 dark:text-white mb-1.5">{s.title}</h3>
        <p className="text-sm text-gray-600 dark:text-slate-400 mb-3">{s.description}</p>

        {/* Action Items */}
        {s.actionItems?.length > 0 && (
          <div className="mb-3 bg-indigo-50 dark:bg-indigo-900/10 rounded-lg p-3 space-y-1.5">
            <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-400 uppercase tracking-wide mb-1">
              Recommended Steps
            </p>
            {s.actionItems.map((item, i) => (
              <div key={i} className="flex items-start text-sm">
                <span className="text-indigo-600 dark:text-indigo-400 font-bold mr-2 mt-0.5 text-xs">
                  {i + 1}.
                </span>
                <span className="text-gray-700 dark:text-slate-300 text-xs">{item}</span>
              </div>
            ))}
          </div>
        )}

        {/* Reasoning toggle */}
        {s.reasoning && (
          <>
            <button
              onClick={() => setExpandedId(isExpanded ? null : s.id)}
              className="flex items-center text-xs text-gray-600 dark:text-slate-400 hover:text-gray-700 dark:hover:text-slate-300 mb-3"
            >
              {isExpanded ? (
                <ChevronUp size={14} className="mr-1" />
              ) : (
                <ChevronDown size={14} className="mr-1" />
              )}
              {isExpanded ? "Hide reasoning" : "Why this suggestion?"}
            </button>
            {isExpanded && (
              <div className="bg-gray-50 dark:bg-slate-700/50 rounded-lg p-3 mb-3 text-xs text-gray-600 dark:text-slate-400 italic leading-relaxed">
                {s.reasoning}
              </div>
            )}
          </>
        )}

        {/* Reject feedback */}
        {isRejecting && (
          <div className="bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800 rounded-lg p-3 mb-3">
            <p className="text-xs text-red-700 dark:text-red-400 font-medium mb-2">
              Why are you rejecting this? (optional)
            </p>
            <textarea
              aria-label="Why are you rejecting this suggestion? (optional)"
              value={rejectFeedback}
              onChange={(e) => setRejectFeedback(e.target.value)}
              placeholder="e.g. Already tried this, not relevant right now…"
              className="w-full px-3 py-2 text-xs border border-red-200 dark:border-red-800 rounded-lg bg-white dark:bg-slate-800 text-gray-900 dark:text-white resize-none"
              rows={2}
            />
            <div className="flex gap-2 mt-2">
              <button
                onClick={() => onReject(s.id)}
                disabled={isLoading}
                className="px-3 py-1.5 bg-red-600 text-white rounded-lg text-xs font-medium hover:bg-red-700 disabled:opacity-50"
              >
                {isLoading ? "Rejecting…" : "Confirm Reject"}
              </button>
              <button
                onClick={() => {
                  setRejectingId(null);
                  setRejectFeedback("");
                }}
                className="px-3 py-1.5 bg-gray-200 dark:bg-slate-700 text-gray-700 dark:text-slate-300 rounded-lg text-xs font-medium"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Approve / Reject buttons */}
        {!isRejecting && (
          <div className="flex items-center gap-2 pt-3 border-t border-gray-100 dark:border-slate-700">
            <button
              onClick={() => onApprove(s.id)}
              disabled={isLoading}
              className="flex items-center px-4 py-2 bg-green-700 text-white rounded-lg text-sm font-medium hover:bg-green-800 transition-colors disabled:opacity-50"
            >
              <CheckCircle size={15} className="mr-1.5" />
              {isLoading ? "Approving…" : "Approve"}
            </button>
            <button
              onClick={() => setRejectingId(s.id)}
              className="flex items-center px-4 py-2 bg-gray-100 dark:bg-slate-700 text-gray-700 dark:text-slate-300 rounded-lg text-sm font-medium hover:bg-gray-200 dark:hover:bg-slate-600 transition-colors"
            >
              <XCircle size={15} className="mr-1.5" /> Reject
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function TriggerCard({ trigger: t }) {
  const TriggerIcon = triggerIcons[t.triggerType] || AlertTriangle;
  const sev = severityConfig[t.severity] || severityConfig.medium;

  const detail = t.details
    ? t.triggerType === "inventory_alert" && t.details.items
      ? `Items: ${t.details.items.map((i) => i.name).join(", ")}`
      : t.triggerType === "dormant_customer" && t.details.count
        ? `${t.details.count} customers inactive`
        : t.triggerType === "sales_drop"
          ? `$${t.details.todaySales} by ${t.details.throughLabel} against a usual $${t.details.expectedSales} (${t.details.dropPercent}% down)`
          : t.triggerType === "slow_period_prediction" && t.details.slowHours
            ? `${t.details.day}: ${t.details.slowHours.map((h) => h.label).join(", ")}`
            : null
    : null;

  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 p-4 flex items-start gap-3">
      <div className={`mt-0.5 p-2 rounded-lg ${sev.color}`}>
        <TriggerIcon size={16} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${sev.color}`}>
            {t.severity}
          </span>
          <span className="text-[10px] text-gray-500 dark:text-slate-400">{timeAgo(t.detectedAt)}</span>
        </div>
        <h4 className="text-sm font-semibold text-gray-900 dark:text-white">{t.title}</h4>
        {detail && <p className="text-xs text-gray-600 dark:text-slate-400 mt-0.5 truncate">{detail}</p>}
      </div>
    </div>
  );
}
