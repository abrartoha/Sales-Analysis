import { useState } from "react";
import {
  Shield,
  Calendar,
  DollarSign,
  Download,
  CheckCircle,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  TrendingUp,
  Package,
  Users,
  Info,
} from "lucide-react";
import { useApiData } from "../hooks/useApiData";
import { apiDownload, apiPut, apiPost, apiGet } from "../api/client";
import { useToast } from "../context/ToastContext";
import { formatCurrency } from "../utils/helpers";

const SECTION_CLASS =
  "bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm";

export default function Compliance() {
  const toast = useToast();
  const { data: gstData } = useApiData("/api/compliance/gst", null);
  const { data: basData } = useApiData("/api/compliance/bas", null);
  const { data: surcharges, refetch: refetchSurcharges } = useApiData("/api/compliance/surcharges", null);
  const { data: holidays } = useApiData("/api/compliance/holidays", null);
  const { data: penaltyRef } = useApiData("/api/compliance/penalty-rates", null);
  const { data: labourCost } = useApiData("/api/compliance/labour-cost", null);
  const { data: delivery, refetch: refetchDelivery } = useApiData("/api/compliance/delivery", null);

  const [selectedQuarter, setSelectedQuarter] = useState(null);
  const [surchargeForm, setSurchargeForm] = useState(null);
  const [surchargeLoading, setSurchargeLoading] = useState(false);
  const [expandedSection, setExpandedSection] = useState("gst");

  const [deliveryForm, setDeliveryForm] = useState(null);
  const [deliveryLoading, setDeliveryLoading] = useState(false);

  function toggle(section) {
    setExpandedSection((s) => (s === section ? null : section));
  }

  async function fetchQuarterBAS(quarter) {
    setSelectedQuarter(quarter);
    try {
      const data = await apiGet(`/api/compliance/bas?quarter=${quarter}`);
      return data;
    } catch {
      return null;
    }
  }

  async function saveSurcharges() {
    if (!surchargeForm) return;
    setSurchargeLoading(true);
    try {
      await apiPut("/api/compliance/surcharges", surchargeForm);
      refetchSurcharges();
      setSurchargeForm(null);
      toast.success("Surcharge settings saved.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSurchargeLoading(false);
    }
  }

  async function saveDelivery() {
    if (!deliveryForm) return;
    setDeliveryLoading(true);
    try {
      await apiPost("/api/compliance/delivery", deliveryForm);
      refetchDelivery();
      setDeliveryForm(null);
      toast.success("Delivery platform settings saved.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeliveryLoading(false);
    }
  }

  // Exports need the session's access token, so they are fetched and saved
  // rather than opened as a plain link.
  async function downloadURL(path) {
    try {
      await apiDownload(path, path.split("/").pop());
    } catch (err) {
      toast.error(err.message);
    }
  }

  const labourStatus = labourCost?.status;
  // Shades chosen to stay readable on the tinted panels below, in both themes.
  const labourColor =
    labourStatus === "healthy"
      ? "text-green-800 dark:text-green-400"
      : labourStatus === "warning"
        ? "text-amber-800 dark:text-amber-400"
        : "text-red-700 dark:text-red-300";
  const labourBg =
    labourStatus === "healthy"
      ? "bg-green-100 dark:bg-green-900/30"
      : labourStatus === "warning"
        ? "bg-amber-100 dark:bg-amber-900/30"
        : "bg-red-100 dark:bg-red-900/30";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Compliance & Tax</h1>
          <p className="text-sm text-gray-600 dark:text-slate-400">
            GST, BAS, surcharges, Fair Work — Australian business compliance
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => downloadURL("/api/compliance/export/bas-csv")}
            className="flex items-center px-3 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-slate-700"
          >
            <Download size={15} className="mr-1.5" /> BAS CSV
          </button>
          <button
            onClick={() => downloadURL("/api/compliance/export/xero-csv")}
            className="flex items-center px-3 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700"
          >
            <Download size={15} className="mr-1.5" /> Xero Journal CSV
          </button>
        </div>
      </div>

      {/* GST Summary */}
      <div className={SECTION_CLASS}>
        <button onClick={() => toggle("gst")} className="w-full flex items-center justify-between p-6">
          <div className="flex items-center gap-2">
            <DollarSign size={20} className="text-green-700 dark:text-green-400" />
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">GST Summary</h2>
          </div>
          {expandedSection === "gst" ? (
            <ChevronUp size={18} className="text-gray-500 dark:text-slate-400" />
          ) : (
            <ChevronDown size={18} className="text-gray-500 dark:text-slate-400" />
          )}
        </button>
        {expandedSection === "gst" && gstData && (
          <div className="px-6 pb-6 space-y-4">
            <p className="text-sm text-gray-600 dark:text-slate-400">
              {gstData.period?.label || "Current quarter"}
            </p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                {
                  label: "Total Sales (incl. GST)",
                  value: formatCurrency(gstData.summary.totalInclGST),
                  color: "text-gray-900 dark:text-white",
                },
                {
                  label: "GST Collected (1A)",
                  value: formatCurrency(gstData.summary.gstCollected),
                  color: "text-blue-600 dark:text-blue-400",
                },
                {
                  label: "GST Credits (1B)",
                  value: formatCurrency(gstData.summary.gstCreditsOnPurchases),
                  color: "text-purple-600 dark:text-purple-400",
                },
                {
                  label: "Net GST Payable",
                  value: formatCurrency(gstData.summary.netGSTPayable),
                  color:
                    gstData.summary.netGSTPayable > 0
                      ? "text-red-600 dark:text-red-400"
                      : "text-green-700 dark:text-green-400",
                },
              ].map((c) => (
                <div key={c.label} className="bg-gray-50 dark:bg-slate-700/50 rounded-xl p-4">
                  <p className="text-xs text-gray-600 dark:text-slate-400 mb-1">{c.label}</p>
                  <p className={`text-xl font-bold ${c.color}`}>{c.value}</p>
                </div>
              ))}
            </div>

            <div className="flex items-start gap-2 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
              <Info size={15} className="text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
              <p className="text-xs text-blue-700 dark:text-blue-300">
                GST is one eleventh of GST-inclusive sales; GST-free sales such as retail coffee beans are
                left out. Credits come from ledger expenses marked as including GST. A quarterly BAS is due on
                the 28th of the month after the quarter ends (28 February for October to December). Confirm
                the figures with your accountant before lodging.
              </p>
            </div>

            {/* Quarterly breakdown table */}
            {gstData.quarterlyBreakdown && (
              <div className="overflow-x-auto" role="region" aria-label="GST by quarter" tabIndex={0}>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-slate-700">
                      <th className="text-left py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        Quarter
                      </th>
                      <th className="text-right py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        Total Sales
                      </th>
                      <th className="text-right py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        GST Collected
                      </th>
                      <th className="text-right py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        Net GST
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {gstData.quarterlyBreakdown.map((q) => (
                      <tr key={q.quarter} className="border-b border-gray-100 dark:border-slate-700/50">
                        <td className="py-2 px-3 font-medium text-gray-900 dark:text-white">{q.label}</td>
                        <td className="py-2 px-3 text-right text-gray-700 dark:text-slate-300">
                          {formatCurrency(q.totalSalesInclGST)}
                        </td>
                        <td className="py-2 px-3 text-right text-blue-600 dark:text-blue-400">
                          {formatCurrency(q.gstCollected)}
                        </td>
                        <td
                          className={`py-2 px-3 text-right font-bold ${q.netGST > 0 ? "text-red-600 dark:text-red-400" : "text-green-700 dark:text-green-400"}`}
                        >
                          {q.netGST > 0
                            ? `Pay ${formatCurrency(q.netGST)}`
                            : `Refund ${formatCurrency(Math.abs(q.netGST))}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* BAS Report */}
      <div className={SECTION_CLASS}>
        <button onClick={() => toggle("bas")} className="w-full flex items-center justify-between p-6">
          <div className="flex items-center gap-2">
            <Shield size={20} className="text-blue-600 dark:text-blue-400" />
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">BAS Report</h2>
            {basData && (
              <span className="text-xs bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 px-2 py-0.5 rounded-full">
                {basData.quarterLabel}
              </span>
            )}
          </div>
          {expandedSection === "bas" ? (
            <ChevronUp size={18} className="text-gray-500 dark:text-slate-400" />
          ) : (
            <ChevronDown size={18} className="text-gray-500 dark:text-slate-400" />
          )}
        </button>
        {expandedSection === "bas" && basData && (
          <div className="px-6 pb-6 space-y-4">
            {/* Quarter selector */}
            {basData.availableQuarters && (
              <div className="flex flex-wrap gap-2">
                {basData.availableQuarters.map((q) => (
                  <button
                    key={q.quarter}
                    onClick={() => fetchQuarterBAS(q.quarter)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${selectedQuarter === q.quarter ? "bg-blue-600 text-white" : "bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-600"}`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            )}

            {/* BAS Fields */}
            <div className="space-y-2">
              {basData.breakdown?.map((row) => (
                <div
                  key={row.field}
                  className={`flex items-center justify-between p-3 rounded-lg ${row.highlight ? "bg-blue-50 dark:bg-blue-900/20" : "bg-gray-50 dark:bg-slate-700/30"}`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold bg-blue-600 text-white px-2 py-0.5 rounded">
                      {row.field}
                    </span>
                    <span className="text-sm text-gray-700 dark:text-slate-300">{row.label}</span>
                  </div>
                  <span
                    className={`text-sm font-bold ${row.net && row.value > 0 ? "text-red-700 dark:text-red-400" : row.net && row.value < 0 ? "text-green-800 dark:text-green-400" : "text-gray-900 dark:text-white"}`}
                  >
                    {formatCurrency(Math.abs(row.value))}
                    {row.net && row.value > 0 && " (payable)"}
                    {row.net && row.value < 0 && " (refund)"}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 p-3 bg-amber-50 dark:bg-amber-900/20 rounded-lg">
              <AlertCircle size={15} className="text-amber-500 shrink-0" />
              <p className="text-xs text-amber-700 dark:text-amber-300">
                BAS due: <strong>{basData.dueDate}</strong> · This is a system estimate. Verify with your
                registered BAS agent or accountant before lodging with the ATO.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Surcharges */}
      <div className={SECTION_CLASS}>
        <button onClick={() => toggle("surcharge")} className="w-full flex items-center justify-between p-6">
          <div className="flex items-center gap-2">
            <TrendingUp size={20} className="text-orange-700 dark:text-orange-400" />
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">Surcharge Configuration</h2>
          </div>
          {expandedSection === "surcharge" ? (
            <ChevronUp size={18} className="text-gray-500 dark:text-slate-400" />
          ) : (
            <ChevronDown size={18} className="text-gray-500 dark:text-slate-400" />
          )}
        </button>
        {expandedSection === "surcharge" && surcharges && (
          <div className="px-6 pb-6 space-y-4">
            <div className="flex items-start gap-2 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
              <Info size={15} className="text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
              <p className="text-xs text-blue-700 dark:text-blue-300">
                Under Australian consumer law (ACL), surcharges must be clearly disclosed on menus and at the
                point of sale. Max card surcharge is cost-recovery only (typically ≤1.5%).
              </p>
            </div>

            {surchargeForm ? (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="enabled"
                    checked={surchargeForm.enabled}
                    onChange={(e) => setSurchargeForm({ ...surchargeForm, enabled: e.target.checked })}
                    className="w-4 h-4 accent-blue-600"
                  />
                  <label htmlFor="enabled" className="text-sm font-medium text-gray-700 dark:text-slate-300">
                    Surcharges enabled
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="compliance-weekend-surcharge"
                      className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                    >
                      Weekend Surcharge (%)
                    </label>
                    <input
                      id="compliance-weekend-surcharge"
                      type="number"
                      step="0.5"
                      min="0"
                      max="20"
                      value={surchargeForm.weekendRate}
                      onChange={(e) =>
                        setSurchargeForm({ ...surchargeForm, weekendRate: parseFloat(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="compliance-public-holiday-surcharge"
                      className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                    >
                      Public Holiday Surcharge (%)
                    </label>
                    <input
                      id="compliance-public-holiday-surcharge"
                      type="number"
                      step="0.5"
                      min="0"
                      max="25"
                      value={surchargeForm.publicHolidayRate}
                      onChange={(e) =>
                        setSurchargeForm({ ...surchargeForm, publicHolidayRate: parseFloat(e.target.value) })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    id="disclosed"
                    checked={surchargeForm.disclosedOnMenu}
                    onChange={(e) =>
                      setSurchargeForm({ ...surchargeForm, disclosedOnMenu: e.target.checked })
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  <label
                    htmlFor="disclosed"
                    className="text-sm font-medium text-gray-700 dark:text-slate-300"
                  >
                    Disclosed on menu (ACL required)
                  </label>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => setSurchargeForm(null)}
                    className="flex-1 py-2 border border-gray-300 dark:border-slate-600 rounded-lg text-sm text-gray-700 dark:text-slate-300"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={saveSurcharges}
                    disabled={surchargeLoading}
                    className="flex-1 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
                  >
                    {surchargeLoading ? "Saving…" : "Save"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-gray-50 dark:bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-gray-600 dark:text-slate-400">Status</p>
                    <p
                      className={`font-bold mt-1 ${surcharges.enabled ? "text-green-700 dark:text-green-400" : "text-gray-500 dark:text-slate-400"}`}
                    >
                      {surcharges.enabled ? "Enabled" : "Disabled"}
                    </p>
                  </div>
                  <div className="bg-gray-50 dark:bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-gray-600 dark:text-slate-400">Weekend Rate</p>
                    <p className="text-xl font-bold text-gray-900 dark:text-white mt-1">
                      {surcharges.weekendRate}%
                    </p>
                  </div>
                  <div className="bg-gray-50 dark:bg-slate-700/50 rounded-xl p-4">
                    <p className="text-xs text-gray-600 dark:text-slate-400">Public Holiday Rate</p>
                    <p className="text-xl font-bold text-gray-900 dark:text-white mt-1">
                      {surcharges.publicHolidayRate}%
                    </p>
                  </div>
                </div>
                <div
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm ${surcharges.disclosedOnMenu ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400" : "bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400"}`}
                >
                  {surcharges.disclosedOnMenu ? <CheckCircle size={15} /> : <AlertCircle size={15} />}
                  {surcharges.disclosedOnMenu
                    ? "Disclosed on menu (ACL compliant)"
                    : "Not marked as disclosed — required by Australian Consumer Law"}
                </div>
                <button
                  onClick={() => setSurchargeForm({ ...surcharges })}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700"
                >
                  Edit Surcharges
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Public Holidays */}
      <div className={SECTION_CLASS}>
        <button onClick={() => toggle("holidays")} className="w-full flex items-center justify-between p-6">
          <div className="flex items-center gap-2">
            <Calendar size={20} className="text-red-600 dark:text-red-400" />
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">Upcoming VIC Public Holidays</h2>
          </div>
          {expandedSection === "holidays" ? (
            <ChevronUp size={18} className="text-gray-500 dark:text-slate-400" />
          ) : (
            <ChevronDown size={18} className="text-gray-500 dark:text-slate-400" />
          )}
        </button>
        {expandedSection === "holidays" && holidays && (
          <div className="px-6 pb-6">
            <div className="space-y-2">
              {holidays.holidays.map((h) => (
                <div
                  key={h.date}
                  className="flex items-center justify-between p-3 bg-gray-50 dark:bg-slate-700/30 rounded-lg"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-2 h-2 rounded-full ${h.daysAway === 0 ? "bg-red-600" : h.daysAway <= 7 ? "bg-amber-500" : "bg-gray-300 dark:bg-slate-500"}`}
                    />
                    <div>
                      <p className="text-sm font-medium text-gray-900 dark:text-white">{h.name}</p>
                      <p className="text-xs text-gray-600 dark:text-slate-400">{h.date}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span
                      className={`text-xs font-bold px-2 py-1 rounded-full ${
                        h.daysAway === 0
                          ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"
                          : h.daysAway <= 7
                            ? "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400"
                            : "bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {h.daysAway === 0 ? "Today" : `${h.daysAway}d away`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Labour Cost */}
      {labourCost && (
        <div className={SECTION_CLASS}>
          <button onClick={() => toggle("labour")} className="w-full flex items-center justify-between p-6">
            <div className="flex items-center gap-2">
              <Users size={20} className="text-purple-600 dark:text-purple-400" />
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">Labour Cost Analysis</h2>
              <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${labourBg} ${labourColor}`}>
                {labourCost.labourCostPercent}%
              </span>
            </div>
            {expandedSection === "labour" ? (
              <ChevronUp size={18} className="text-gray-500 dark:text-slate-400" />
            ) : (
              <ChevronDown size={18} className="text-gray-500 dark:text-slate-400" />
            )}
          </button>
          {expandedSection === "labour" && (
            <div className="px-6 pb-6 space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-gray-50 dark:bg-slate-700/50 rounded-xl p-4">
                  <p className="text-xs text-gray-600 dark:text-slate-400">Active Staff</p>
                  <p className="text-xl font-bold text-gray-900 dark:text-white mt-1">
                    {labourCost.staffCount}
                  </p>
                </div>
                <div className="bg-gray-50 dark:bg-slate-700/50 rounded-xl p-4">
                  <p className="text-xs text-gray-600 dark:text-slate-400">Avg Weekly Revenue</p>
                  <p className="text-xl font-bold text-gray-900 dark:text-white mt-1">
                    {formatCurrency(labourCost.avgWeeklyRevenue)}
                  </p>
                </div>
                <div className="bg-gray-50 dark:bg-slate-700/50 rounded-xl p-4">
                  <p className="text-xs text-gray-600 dark:text-slate-400">Avg Weekly Payroll</p>
                  <p className="text-xl font-bold text-gray-900 dark:text-white mt-1">
                    {formatCurrency(labourCost.avgWeeklyPayroll)}
                  </p>
                </div>
                <div className={`rounded-xl p-4 ${labourBg}`}>
                  <p className={`text-xs font-medium ${labourColor}`}>Labour Cost %</p>
                  <p className={`text-2xl font-bold mt-1 ${labourColor}`}>{labourCost.labourCostPercent}%</p>
                  <p className={`text-xs mt-1 ${labourColor}`}>Healthy: {labourCost.benchmark.healthy}</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                {Object.entries(labourCost.staffByEmploymentType).map(([type, count]) => (
                  <div key={type} className="text-center bg-gray-50 dark:bg-slate-700/50 rounded-lg p-3">
                    <p className="text-lg font-bold text-gray-900 dark:text-white">{count}</p>
                    <p className="text-xs text-gray-600 dark:text-slate-400 capitalize">{type}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Delivery Platforms */}
      {delivery && (
        <div className={SECTION_CLASS}>
          <button onClick={() => toggle("delivery")} className="w-full flex items-center justify-between p-6">
            <div className="flex items-center gap-2">
              <Package size={20} className="text-amber-500" />
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">Delivery Platform Margins</h2>
            </div>
            {expandedSection === "delivery" ? (
              <ChevronUp size={18} className="text-gray-500 dark:text-slate-400" />
            ) : (
              <ChevronDown size={18} className="text-gray-500 dark:text-slate-400" />
            )}
          </button>
          {expandedSection === "delivery" && (
            <div className="px-6 pb-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-gray-50 dark:bg-slate-700/50 rounded-xl p-4">
                  <p className="text-xs text-gray-600 dark:text-slate-400">Gross Revenue</p>
                  <p className="text-xl font-bold text-gray-900 dark:text-white mt-1">
                    {formatCurrency(delivery.summary.totalGrossRevenue)}
                  </p>
                </div>
                <div className="bg-red-50 dark:bg-red-900/20 rounded-xl p-4">
                  <p className="text-xs text-red-700 dark:text-red-400">Commission Paid</p>
                  <p className="text-xl font-bold text-red-600 dark:text-red-400 mt-1">
                    {formatCurrency(delivery.summary.totalCommission)}
                  </p>
                </div>
                <div className="bg-green-50 dark:bg-green-900/20 rounded-xl p-4">
                  <p className="text-xs text-green-700 dark:text-green-400">Net Revenue</p>
                  <p className="text-xl font-bold text-green-700 dark:text-green-400 mt-1">
                    {formatCurrency(delivery.summary.totalNetRevenue)}
                  </p>
                </div>
              </div>
              <div
                className="overflow-x-auto"
                role="region"
                aria-label="Delivery platform margins"
                tabIndex={0}
              >
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-slate-700">
                      <th className="text-left py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        Platform
                      </th>
                      <th className="text-right py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        Orders
                      </th>
                      <th className="text-right py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        Gross
                      </th>
                      <th className="text-right py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        Commission
                      </th>
                      <th className="text-right py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        Net
                      </th>
                      <th className="text-right py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        Margin
                      </th>
                      <th className="py-2 px-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {delivery.platforms.map((p) => (
                      <tr key={p.id} className="border-b border-gray-100 dark:border-slate-700/50">
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2">
                            <div
                              className={`w-2 h-2 rounded-full ${p.enabled ? "bg-green-500" : "bg-gray-300"}`}
                            />
                            <span className="font-medium text-gray-900 dark:text-white">{p.name}</span>
                            <span className="text-xs text-gray-500 dark:text-slate-400">
                              ({p.commissionRate}%)
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right text-gray-700 dark:text-slate-300">
                          {p.monthlyOrders}
                        </td>
                        <td className="py-2 px-3 text-right text-gray-700 dark:text-slate-300">
                          {formatCurrency(p.monthlyRevenue)}
                        </td>
                        <td className="py-2 px-3 text-right text-red-600 dark:text-red-400">
                          {formatCurrency(p.commissionAmount)}
                        </td>
                        <td className="py-2 px-3 text-right font-medium text-gray-900 dark:text-white">
                          {formatCurrency(p.netRevenue)}
                        </td>
                        <td className="py-2 px-3 text-right">
                          <span
                            className={`font-bold ${p.effectiveMargin >= 65 ? "text-green-700 dark:text-green-400" : p.effectiveMargin >= 60 ? "text-amber-700 dark:text-amber-400" : "text-red-600 dark:text-red-400"}`}
                          >
                            {p.effectiveMargin}%
                          </span>
                        </td>
                        <td className="py-2 px-3">
                          <button
                            onClick={() => setDeliveryForm({ ...p })}
                            className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {deliveryForm && (
                <div className="border border-gray-200 dark:border-slate-700 rounded-xl p-4 space-y-3">
                  <h3 className="font-semibold text-gray-900 dark:text-white text-sm">
                    Edit: {deliveryForm.name}
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="compliance-commission-rate"
                        className="block text-xs text-gray-600 dark:text-slate-400 mb-1"
                      >
                        Commission Rate (%)
                      </label>
                      <input
                        id="compliance-commission-rate"
                        type="number"
                        step="0.5"
                        value={deliveryForm.commissionRate}
                        onChange={(e) =>
                          setDeliveryForm({ ...deliveryForm, commissionRate: parseFloat(e.target.value) })
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="compliance-monthly-orders"
                        className="block text-xs text-gray-600 dark:text-slate-400 mb-1"
                      >
                        Monthly Orders
                      </label>
                      <input
                        id="compliance-monthly-orders"
                        type="number"
                        value={deliveryForm.monthlyOrders}
                        onChange={(e) =>
                          setDeliveryForm({ ...deliveryForm, monthlyOrders: parseInt(e.target.value) })
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="compliance-monthly-revenue"
                        className="block text-xs text-gray-600 dark:text-slate-400 mb-1"
                      >
                        Monthly Revenue ($)
                      </label>
                      <input
                        id="compliance-monthly-revenue"
                        type="number"
                        step="0.01"
                        value={deliveryForm.monthlyRevenue}
                        onChange={(e) =>
                          setDeliveryForm({ ...deliveryForm, monthlyRevenue: parseFloat(e.target.value) })
                        }
                        className="w-full px-3 py-1.5 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                      />
                    </div>
                    <div className="flex items-center gap-2 mt-4">
                      <input
                        id="compliance-platform-enabled"
                        type="checkbox"
                        checked={deliveryForm.enabled}
                        onChange={(e) => setDeliveryForm({ ...deliveryForm, enabled: e.target.checked })}
                        className="w-4 h-4 accent-blue-600"
                      />
                      <label
                        htmlFor="compliance-platform-enabled"
                        className="text-xs text-gray-700 dark:text-slate-300"
                      >
                        Enabled
                      </label>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setDeliveryForm(null)}
                      className="flex-1 py-1.5 border border-gray-300 dark:border-slate-600 rounded-lg text-sm text-gray-700 dark:text-slate-300"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={saveDelivery}
                      disabled={deliveryLoading}
                      className="flex-1 py-1.5 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
                    >
                      {deliveryLoading ? "Saving…" : "Save"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Penalty Rates Reference */}
      {penaltyRef && (
        <div className={SECTION_CLASS}>
          <button onClick={() => toggle("penalty")} className="w-full flex items-center justify-between p-6">
            <div className="flex items-center gap-2">
              <Shield size={20} className="text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                Fair Work Penalty Rates Reference
              </h2>
            </div>
            {expandedSection === "penalty" ? (
              <ChevronUp size={18} className="text-gray-500 dark:text-slate-400" />
            ) : (
              <ChevronDown size={18} className="text-gray-500 dark:text-slate-400" />
            )}
          </button>
          {expandedSection === "penalty" && (
            <div className="px-6 pb-6 space-y-4">
              <div className="flex items-start gap-2 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                <Info size={15} className="text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
                <p className="text-xs text-blue-700 dark:text-blue-300">
                  <strong>{penaltyRef.awardName}</strong> · Effective from {penaltyRef.effectiveFrom}
                </p>
              </div>
              <div className="overflow-x-auto" role="region" aria-label="Penalty rates" tabIndex={0}>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 dark:border-slate-700">
                      <th className="text-left py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        Day Type
                      </th>
                      <th className="text-center py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        Full-Time
                      </th>
                      <th className="text-center py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        Part-Time
                      </th>
                      <th className="text-center py-2 px-3 font-medium text-gray-600 dark:text-slate-300">
                        Casual
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {["weekday", "saturday", "sunday", "holiday"].map((dayType) => {
                      const desc = {
                        weekday: "Monday–Friday",
                        saturday: "Saturday",
                        sunday: "Sunday",
                        holiday: "Public Holiday",
                      }[dayType];
                      return (
                        <tr key={dayType} className="border-b border-gray-100 dark:border-slate-700/50">
                          <td className="py-2 px-3 text-gray-700 dark:text-slate-300">{desc}</td>
                          {["full-time", "part-time", "casual"].map((empType) => {
                            const emp = penaltyRef.penaltyRates.find((r) => r.employmentType === empType);
                            const rate = emp?.rates.find((r) => r.dayType === dayType);
                            const multiplier = rate?.multiplier ?? 1;
                            return (
                              <td key={empType} className="py-2 px-3 text-center">
                                <span
                                  className={`font-bold text-sm ${multiplier >= 2 ? "text-red-600 dark:text-red-400" : multiplier >= 1.5 ? "text-orange-700 dark:text-orange-400" : multiplier > 1 ? "text-amber-700 dark:text-amber-400" : "text-gray-700 dark:text-slate-300"}`}
                                >
                                  {multiplier}×
                                </span>
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {penaltyRef.notes.map((note, i) => (
                  <p key={i} className="text-xs text-gray-600 dark:text-slate-400">
                    • {note}
                  </p>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
