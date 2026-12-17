import { useState, useEffect, useCallback, useMemo } from "react";
import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  PieChart,
  BarChart3,
  Plus,
  Edit2,
  Trash2,
  X,
  Check,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Search,
  Calendar,
  Info,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  Receipt,
  Wallet,
  Building2,
  Zap,
  Wrench,
  Shield,
  FileText,
  Megaphone,
  Briefcase,
  Monitor,
  Landmark,
  Sparkles,
  Car,
  AlertTriangle,
  Truck,
  Package,
  Coffee,
  Users,
  HelpCircle,
} from "lucide-react";
import { apiGet, apiPost, apiPut, apiDelete } from "../api/client";
import { formatCurrency } from "../utils/helpers";
import { useToast } from "../context/ToastContext";

/* ───────────── Icon map for expense categories ───────────── */
const CATEGORY_ICONS = {
  "sales-revenue": Coffee,
  "delivery-platform": Truck,
  catering: Building2,
  "gift-cards-vouchers": Receipt,
  "loyalty-program": Sparkles,
  "other-income": Wallet,
  "labour-costs": Users,
  cogs: Package,
  "packaging-consumables": Package,
  "rent-occupancy": Building2,
  utilities: Zap,
  "equipment-maintenance": Wrench,
  insurance: Shield,
  "licensing-registration": FileText,
  "compliance-regulatory": FileText,
  "marketing-advertising": Megaphone,
  "professional-services": Briefcase,
  "technology-software": Monitor,
  "banking-finance": Landmark,
  "cleaning-hygiene": Sparkles,
  depreciation: TrendingDown,
  "vehicle-delivery": Car,
  "emergency-contingency": AlertTriangle,
  "supply-chain": Truck,
};

const TABS = [
  { key: "income", label: "Income Overview", icon: TrendingUp, color: "green" },
  { key: "expense", label: "Expense Overview", icon: TrendingDown, color: "red" },
  { key: "overview", label: "Business Overview", icon: PieChart, color: "blue" },
];

const FREQUENCIES = [
  { value: "one-time", label: "One-time" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "fortnightly", label: "Fortnightly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "annually", label: "Annually" },
];

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function monthStart() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

function monthEnd() {
  const d = new Date();
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, "0")}-${String(last.getDate()).padStart(2, "0")}`;
}

/* ════════════════════════════════ COMPONENT ════════════════════════════════ */

export default function BusinessOverview() {
  const toast = useToast();
  const [tab, setTab] = useState("income");
  const [categories, setCategories] = useState({ income: [], expense: [] });
  const [entries, setEntries] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [dateFrom, setDateFrom] = useState(monthStart());
  const [dateTo, setDateTo] = useState(monthEnd());
  const [filterCategory, setFilterCategory] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  // Modal
  const [showModal, setShowModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [modalType, setModalType] = useState("expense"); // income | expense

  // Form
  const [form, setForm] = useState({
    category: "",
    subcategory: "",
    amount: "",
    date: todayStr(),
    frequency: "one-time",
    description: "",
    notes: "",
    gstIncluded: true,
    taxDeductible: true,
  });
  const [formError, setFormError] = useState("");
  const [formLoading, setFormLoading] = useState(false);

  // Expanded categories in list view
  const [expandedCats, setExpandedCats] = useState(new Set());

  // Delete confirm
  const [deleteId, setDeleteId] = useState(null);

  /* ───────────── Data fetching ───────────── */
  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cats, ents, sum] = await Promise.all([
        apiGet("/api/finance/categories"),
        apiGet(`/api/finance/entries?from=${dateFrom}&to=${dateTo}`),
        apiGet(`/api/finance/summary?from=${dateFrom}&to=${dateTo}`),
      ]);
      setCategories(cats);
      setEntries(ents);
      setSummary(sum);
    } catch {
      // silent — useApiData already handles errors
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  /* ───────────── Derived data ───────────── */
  const incomeEntries = useMemo(() => entries.filter((e) => e.type === "income"), [entries]);
  const expenseEntries = useMemo(() => entries.filter((e) => e.type === "expense"), [entries]);

  const currentEntries = tab === "income" ? incomeEntries : expenseEntries;

  const filteredEntries = useMemo(() => {
    let result = currentEntries;
    if (filterCategory) result = result.filter((e) => e.category === filterCategory);
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      result = result.filter(
        (e) =>
          e.description?.toLowerCase().includes(term) ||
          e.category.toLowerCase().includes(term) ||
          e.subcategory.toLowerCase().includes(term) ||
          e.notes?.toLowerCase().includes(term),
      );
    }
    return result;
  }, [currentEntries, filterCategory, searchTerm]);

  // Group by category
  const grouped = useMemo(() => {
    const groups = {};
    for (const entry of filteredEntries) {
      if (!groups[entry.category]) groups[entry.category] = [];
      groups[entry.category].push(entry);
    }
    return groups;
  }, [filteredEntries]);

  const activeCats = tab === "income" ? categories.income : categories.expense;

  function getCatLabel(key) {
    const cat = activeCats.find((c) => c.key === key);
    return cat?.label || key;
  }
  function getSubLabel(catKey, subKey) {
    const cat = activeCats.find((c) => c.key === catKey);
    const sub = cat?.subcategories.find((s) => s.key === subKey);
    return sub?.label || subKey;
  }
  function getSubPlaceholder(catKey, subKey) {
    const cat = activeCats.find((c) => c.key === catKey);
    const sub = cat?.subcategories.find((s) => s.key === subKey);
    return sub?.placeholder || "";
  }

  /* ───────────── Modal handlers ───────────── */
  function openAdd(type) {
    setModalType(type);
    setEditingEntry(null);
    setForm({
      category: "",
      subcategory: "",
      amount: "",
      date: todayStr(),
      frequency: "one-time",
      description: "",
      notes: "",
      gstIncluded: true,
      taxDeductible: true,
    });
    setFormError("");
    setShowModal(true);
  }

  function openEdit(entry) {
    setModalType(entry.type);
    setEditingEntry(entry);
    setForm({
      category: entry.category,
      subcategory: entry.subcategory,
      amount: String(entry.amount),
      date: entry.date,
      frequency: entry.frequency,
      description: entry.description,
      notes: entry.notes,
      gstIncluded: entry.gstIncluded,
      taxDeductible: entry.taxDeductible,
    });
    setFormError("");
    setShowModal(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError("");
    const amount = parseFloat(form.amount);
    if (isNaN(amount) || amount < 0) {
      setFormError("Enter a valid amount.");
      return;
    }
    if (!form.category) {
      setFormError("Select a category.");
      return;
    }
    if (!form.subcategory) {
      setFormError("Select a subcategory.");
      return;
    }

    setFormLoading(true);
    try {
      const payload = {
        type: modalType,
        category: form.category,
        subcategory: form.subcategory,
        amount,
        date: form.date,
        frequency: form.frequency,
        description: form.description,
        notes: form.notes,
        gstIncluded: form.gstIncluded,
        taxDeductible: form.taxDeductible,
      };

      if (editingEntry) {
        await apiPut(`/api/finance/entries/${editingEntry.id}`, payload);
      } else {
        await apiPost("/api/finance/entries", payload);
      }
      setShowModal(false);
      await fetchAll();
    } catch (err) {
      setFormError(err.message || "Failed to save entry.");
    } finally {
      setFormLoading(false);
    }
  }

  async function handleDelete(id) {
    try {
      await apiDelete(`/api/finance/entries/${id}`);
      setDeleteId(null);
      await fetchAll();
      toast.success("Entry removed.");
    } catch (err) {
      setDeleteId(null);
      toast.error(err.message);
    }
  }

  function toggleCat(key) {
    setExpandedCats((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  const selectedCatData = (modalType === "income" ? categories.income : categories.expense).find(
    (c) => c.key === form.category,
  );

  /* ════════════════════════ RENDER ════════════════════════ */

  if (loading && !summary) {
    return (
      <div className="flex items-center justify-center py-20">
        <RefreshCw size={24} className="animate-spin text-blue-600 dark:text-blue-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Business Overview</h1>
          <p className="text-sm text-gray-600 dark:text-slate-400">
            Track your income, expenses, and financial health
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => openAdd("income")}
            className="flex items-center gap-2 px-3 py-2 bg-green-700 text-white rounded-lg text-sm hover:bg-green-800 transition-colors"
          >
            <Plus size={15} /> Add Income
          </button>
          <button
            onClick={() => openAdd("expense")}
            className="flex items-center gap-2 px-3 py-2 bg-red-600 text-white rounded-lg text-sm hover:bg-red-700 transition-colors"
          >
            <Plus size={15} /> Add Expense
          </button>
        </div>
      </div>

      {/* Date Range Filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Calendar size={14} className="text-gray-500 dark:text-slate-400" />
          <input
            aria-label="From date"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-2 py-1.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-800 dark:text-white"
          />
          <span className="text-gray-500 dark:text-slate-400 text-sm">to</span>
          <input
            aria-label="To date"
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-2 py-1.5 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-800 dark:text-white"
          />
        </div>
        <div className="flex gap-1">
          {[
            {
              label: "This Month",
              fn: () => {
                setDateFrom(monthStart());
                setDateTo(monthEnd());
              },
            },
            {
              label: "Last 3 Months",
              fn: () => {
                const d = new Date();
                d.setMonth(d.getMonth() - 3);
                setDateFrom(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`);
                setDateTo(monthEnd());
              },
            },
            {
              label: "This Year",
              fn: () => {
                setDateFrom(`${new Date().getFullYear()}-01-01`);
                setDateTo(monthEnd());
              },
            },
          ].map((q) => (
            <button
              key={q.label}
              onClick={q.fn}
              className="px-2.5 py-1 text-xs bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-slate-300 rounded-md hover:bg-gray-200 dark:hover:bg-slate-600 transition-colors"
            >
              {q.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <SummaryCard label="Total Income" value={summary.totalIncome} icon={TrendingUp} color="green" />
          <SummaryCard label="Total Expenses" value={summary.totalExpenses} icon={TrendingDown} color="red" />
          <SummaryCard
            label="Net Profit"
            value={summary.netProfit}
            icon={summary.netProfit >= 0 ? ArrowUpRight : ArrowDownRight}
            color={summary.netProfit >= 0 ? "green" : "red"}
          />
          <SummaryCard label="Entries" value={summary.entryCount.total} icon={Receipt} color="blue" raw />
        </div>
      )}

      {/* Tabs */}
      <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1 overflow-x-auto">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => {
              setTab(t.key);
              setFilterCategory("");
              setSearchTerm("");
            }}
            className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === t.key
                ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm"
                : "text-gray-600 dark:text-slate-300"
            }`}
          >
            <t.icon size={15} />
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === "overview" ? (
        <OverviewTab summary={summary} categories={categories} />
      ) : (
        <EntriesTab
          type={tab}
          entries={filteredEntries}
          grouped={grouped}
          activeCats={activeCats}
          expandedCats={expandedCats}
          toggleCat={toggleCat}
          getCatLabel={getCatLabel}
          getSubLabel={getSubLabel}
          openAdd={() => openAdd(tab)}
          openEdit={openEdit}
          setDeleteId={setDeleteId}
          filterCategory={filterCategory}
          setFilterCategory={setFilterCategory}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          summary={summary}
        />
      )}

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-slate-700">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                {editingEntry ? "Edit" : "Add"} {modalType === "income" ? "Income" : "Expense"} Entry
              </h2>
              <button
                aria-label="Close"
                onClick={() => setShowModal(false)}
                className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg"
              >
                <X size={18} className="text-gray-600 dark:text-slate-400" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {formError && (
                <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 rounded-lg text-sm">
                  <AlertCircle size={15} /> {formError}
                </div>
              )}

              {/* Category */}
              <div>
                <label
                  htmlFor="business-overview-category"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                >
                  Category *
                </label>
                <select
                  id="business-overview-category"
                  value={form.category}
                  required
                  onChange={(e) => setForm({ ...form, category: e.target.value, subcategory: "" })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                >
                  <option value="">Select a category…</option>
                  {(modalType === "income" ? categories.income : categories.expense).map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
                {selectedCatData && (
                  <p className="mt-1 text-xs text-gray-500 dark:text-slate-400 flex items-start gap-1">
                    <Info size={11} className="mt-0.5 shrink-0" />
                    {selectedCatData.description}
                  </p>
                )}
              </div>

              {/* Subcategory */}
              {form.category && selectedCatData && (
                <div>
                  <label
                    htmlFor="business-overview-subcategory"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Subcategory *
                  </label>
                  <select
                    id="business-overview-subcategory"
                    value={form.subcategory}
                    required
                    onChange={(e) => setForm({ ...form, subcategory: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  >
                    <option value="">Select…</option>
                    {selectedCatData.subcategories.map((s) => (
                      <option key={s.key} value={s.key}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                  {form.subcategory && (
                    <p className="mt-1 text-xs text-blue-600 dark:text-blue-400 flex items-start gap-1">
                      <HelpCircle size={11} className="mt-0.5 shrink-0" />
                      {getSubPlaceholder(form.category, form.subcategory)}
                    </p>
                  )}
                </div>
              )}

              {/* Amount + Date */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="business-overview-amount"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Amount (AUD) *
                  </label>
                  <input
                    id="business-overview-amount"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="business-overview-date"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Date *
                  </label>
                  <input
                    id="business-overview-date"
                    type="date"
                    required
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
              </div>

              {/* Frequency */}
              <div>
                <label
                  htmlFor="business-overview-frequency"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                >
                  Frequency
                </label>
                <select
                  id="business-overview-frequency"
                  value={form.frequency}
                  onChange={(e) => setForm({ ...form, frequency: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                >
                  {FREQUENCIES.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Description */}
              <div>
                <label
                  htmlFor="business-overview-description"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                >
                  Description{" "}
                  <span className="text-gray-500 dark:text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  id="business-overview-description"
                  value={form.description}
                  maxLength={500}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Brief description of this entry…"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                />
              </div>

              {/* GST + Tax Deductible */}
              <div className="flex gap-6">
                <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.gstIncluded}
                    onChange={(e) => setForm({ ...form, gstIncluded: e.target.checked })}
                    className="rounded border-gray-300 dark:border-slate-600"
                  />
                  GST included
                </label>
                <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.taxDeductible}
                    onChange={(e) => setForm({ ...form, taxDeductible: e.target.checked })}
                    className="rounded border-gray-300 dark:border-slate-600"
                  />
                  Tax deductible
                </label>
              </div>

              {/* Notes */}
              <div>
                <label
                  htmlFor="business-overview-notes"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                >
                  Notes <span className="text-gray-500 dark:text-slate-400 font-normal">(optional)</span>
                </label>
                <textarea
                  id="business-overview-notes"
                  rows={2}
                  value={form.notes}
                  maxLength={1000}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Any additional notes…"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white resize-none"
                />
              </div>

              {/* Actions */}
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="flex-1 py-2.5 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formLoading}
                  className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {formLoading ? <RefreshCw size={14} className="animate-spin" /> : <Check size={15} />}
                  {formLoading ? "Saving…" : editingEntry ? "Save Changes" : "Add Entry"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteId && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl p-6 max-w-sm w-full">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">Delete Entry?</h3>
            <p className="text-sm text-gray-600 dark:text-slate-400 mb-6">
              This entry will be removed from your financial records.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteId(null)}
                className="flex-1 py-2 border border-gray-300 dark:border-slate-600 rounded-lg text-sm text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(deleteId)}
                className="flex-1 py-2 bg-red-600 text-white rounded-lg text-sm hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ════════════════════ SUMMARY CARD ════════════════════ */

function SummaryCard({ label, value, icon: Icon, color, raw }) {
  const colors = {
    green: "text-green-800 dark:text-green-400 bg-green-100 dark:bg-green-900/30",
    red: "text-red-700 dark:text-red-400 bg-red-100 dark:bg-red-900/30",
    blue: "text-blue-700 dark:text-blue-400 bg-blue-100 dark:bg-blue-900/30",
  };
  return (
    <div className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs text-gray-600 dark:text-slate-400 uppercase font-medium">{label}</p>
        <div className={`p-1.5 rounded-lg ${colors[color]}`}>
          <Icon size={16} />
        </div>
      </div>
      <p
        className={`text-xl font-bold ${color === "red" && !raw ? "text-red-600 dark:text-red-400" : color === "green" && !raw ? "text-green-700 dark:text-green-400" : "text-gray-900 dark:text-white"}`}
      >
        {raw ? value : formatCurrency(value)}
      </p>
    </div>
  );
}

/* ════════════════════ ENTRIES TAB ════════════════════ */

function EntriesTab({
  type,
  entries,
  grouped,
  activeCats,
  expandedCats,
  toggleCat,
  getCatLabel,
  getSubLabel,
  openAdd,
  openEdit,
  setDeleteId,
  filterCategory,
  setFilterCategory,
  searchTerm,
  setSearchTerm,
  summary,
}) {
  const isIncome = type === "income";
  const byCategory = isIncome ? summary?.incomeByCategory : summary?.expenseByCategory;
  const totalAmount = entries.reduce((s, e) => s + e.amount, 0);

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-slate-400"
          />
          <input
            aria-label="Search entries"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search entries…"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-800 dark:text-white"
          />
        </div>
        <select
          aria-label="Filter by category"
          value={filterCategory}
          onChange={(e) => setFilterCategory(e.target.value)}
          className="px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-800 dark:text-white"
        >
          <option value="">All Categories</option>
          {activeCats.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {/* Category breakdown cards */}
      {byCategory && Object.keys(byCategory).length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {Object.entries(byCategory)
            .sort(([, a], [, b]) => b.total - a.total)
            .slice(0, 8)
            .map(([catKey, data]) => {
              const CatIcon = CATEGORY_ICONS[catKey] || Receipt;
              const pct = totalAmount > 0 ? ((data.total / totalAmount) * 100).toFixed(1) : 0;
              return (
                <button
                  key={catKey}
                  onClick={() => setFilterCategory(filterCategory === catKey ? "" : catKey)}
                  className={`text-left p-3 rounded-xl border transition-colors ${
                    filterCategory === catKey
                      ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20"
                      : "border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-50 dark:hover:bg-slate-700/50"
                  }`}
                >
                  <CatIcon
                    size={16}
                    className={`mb-1.5 ${isIncome ? "text-green-500" : "text-red-600 dark:text-red-400"}`}
                  />
                  <p className="text-xs text-gray-600 dark:text-slate-400 truncate">{getCatLabel(catKey)}</p>
                  <p className="text-sm font-bold text-gray-900 dark:text-white">
                    {formatCurrency(data.total)}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-slate-400">
                    {pct}% · {data.count} entries
                  </p>
                </button>
              );
            })}
        </div>
      )}

      {/* Entries list grouped by category */}
      {entries.length === 0 ? (
        <div className="text-center py-12 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700">
          <DollarSign size={36} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
          <p className="text-gray-600 dark:text-slate-400 text-sm">
            No {isIncome ? "income" : "expense"} entries for this period.
          </p>
          <button
            onClick={openAdd}
            className="mt-3 text-sm text-blue-600 dark:text-blue-400 hover:text-blue-700 font-medium"
          >
            + Add your first {isIncome ? "income" : "expense"} entry
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {Object.entries(grouped)
            .sort(([, a], [, b]) => b.reduce((s, e) => s + e.amount, 0) - a.reduce((s, e) => s + e.amount, 0))
            .map(([catKey, catEntries]) => {
              const CatIcon = CATEGORY_ICONS[catKey] || Receipt;
              const catTotal = catEntries.reduce((s, e) => s + e.amount, 0);
              const isExpanded = expandedCats.has(catKey);

              return (
                <div
                  key={catKey}
                  className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm overflow-hidden"
                >
                  <button
                    onClick={() => toggleCat(catKey)}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-slate-700/50 transition-colors text-left"
                  >
                    <CatIcon
                      size={18}
                      className={isIncome ? "text-green-500" : "text-red-600 dark:text-red-400"}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-900 dark:text-white">
                        {getCatLabel(catKey)}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-slate-400">{catEntries.length} entries</p>
                    </div>
                    <p
                      className={`text-sm font-bold ${isIncome ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
                    >
                      {formatCurrency(catTotal)}
                    </p>
                    {isExpanded ? (
                      <ChevronDown size={16} className="text-gray-500 dark:text-slate-400" />
                    ) : (
                      <ChevronRight size={16} className="text-gray-500 dark:text-slate-400" />
                    )}
                  </button>

                  {isExpanded && (
                    <div className="border-t border-gray-100 dark:border-slate-700">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-gray-50 dark:bg-slate-700/50">
                            <th className="text-left py-2 px-4 text-xs font-medium text-gray-600 dark:text-slate-300">
                              Subcategory
                            </th>
                            <th className="text-left py-2 px-4 text-xs font-medium text-gray-600 dark:text-slate-300 hidden sm:table-cell">
                              Description
                            </th>
                            <th className="text-left py-2 px-4 text-xs font-medium text-gray-600 dark:text-slate-300">
                              Date
                            </th>
                            <th className="text-right py-2 px-4 text-xs font-medium text-gray-600 dark:text-slate-300">
                              Amount
                            </th>
                            <th className="text-center py-2 px-4 text-xs font-medium text-gray-600 dark:text-slate-300 w-20">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {catEntries
                            .sort((a, b) => b.date.localeCompare(a.date))
                            .map((entry) => (
                              <tr
                                key={entry.id}
                                className="border-t border-gray-50 dark:border-slate-700/50 hover:bg-gray-50 dark:hover:bg-slate-700/30"
                              >
                                <td className="py-2.5 px-4">
                                  <p className="text-gray-800 dark:text-slate-200">
                                    {getSubLabel(catKey, entry.subcategory)}
                                  </p>
                                  {entry.frequency !== "one-time" && (
                                    <span className="text-[10px] px-1.5 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 rounded capitalize">
                                      {entry.frequency}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-4 text-gray-600 dark:text-slate-400 hidden sm:table-cell max-w-[200px] truncate">
                                  {entry.description || "—"}
                                </td>
                                <td className="py-2.5 px-4 text-gray-600 dark:text-slate-400 whitespace-nowrap">
                                  {new Date(entry.date + "T12:00:00").toLocaleDateString("en-AU", {
                                    day: "numeric",
                                    month: "short",
                                  })}
                                </td>
                                <td className="py-2.5 px-4 text-right font-medium text-gray-900 dark:text-white">
                                  {formatCurrency(entry.amount)}
                                </td>
                                <td className="py-2.5 px-4 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    <button
                                      onClick={() => openEdit(entry)}
                                      title="Edit"
                                      className="p-1 text-gray-500 dark:text-slate-400 hover:text-blue-600 rounded"
                                    >
                                      <Edit2 size={14} />
                                    </button>
                                    <button
                                      onClick={() => setDeleteId(entry.id)}
                                      title="Delete"
                                      className="p-1 text-gray-500 dark:text-slate-400 hover:text-red-500 rounded"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}

/* ════════════════════ OVERVIEW TAB ════════════════════ */

function OverviewTab({ summary, categories }) {
  if (!summary) return null;

  const { totalIncome, totalExpenses, netProfit, ratios, gst, expenseByCategory } = summary;
  const isProfit = netProfit >= 0;

  // Build sorted expense list for P&L
  const expenseRows = categories.expense
    .map((cat) => ({
      key: cat.key,
      label: cat.label,
      total: expenseByCategory?.[cat.key]?.total || 0,
    }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);

  const incomeRows = categories.income
    .map((cat) => ({
      key: cat.key,
      label: cat.label,
      total: summary.incomeByCategory?.[cat.key]?.total || 0,
    }))
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);

  return (
    <div className="space-y-6">
      {/* Key Ratios */}
      {ratios && Object.keys(ratios).length > 0 && (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
            <BarChart3 size={16} className="text-blue-600 dark:text-blue-400" /> Key Financial Ratios
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            <RatioCard
              label="Gross Margin"
              value={ratios.grossMargin}
              suffix="%"
              good={ratios.grossMargin > 0}
            />
            <RatioCard label="Net Margin" value={ratios.netMargin} suffix="%" good={ratios.netMargin > 0} />
            <RatioCard
              label="Labour Cost"
              value={ratios.labourPercent}
              suffix="%"
              target="30–35%"
              warning={ratios.labourPercent > 35}
            />
            <RatioCard
              label="COGS"
              value={ratios.cogsPercent}
              suffix="%"
              target="25–35%"
              warning={ratios.cogsPercent > 35}
            />
            <RatioCard
              label="Rent"
              value={ratios.rentPercent}
              suffix="%"
              target="10–15%"
              warning={ratios.rentPercent > 15}
            />
            <RatioCard
              label="Prime Cost"
              value={ratios.primeCost}
              suffix="%"
              target="< 65%"
              warning={ratios.primeCost > 65}
            />
          </div>
          {summary.payables?.count > 0 && (
            <p className="mt-4 text-xs text-gray-600 dark:text-slate-300 bg-gray-50 dark:bg-slate-700/40 rounded-lg px-3 py-2">
              Still to pay: {formatCurrency(summary.payables.amount)} across {summary.payables.count} supplier
              invoice{summary.payables.count === 1 ? "" : "s"} raised in this period. Their cost is already
              counted above.
            </p>
          )}
        </div>
      )}

      {/* P&L Summary */}
      <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-200 dark:border-slate-700">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2">
            <Receipt size={16} className="text-blue-600 dark:text-blue-400" /> Profit & Loss Summary
          </h3>
        </div>
        <div className="divide-y divide-gray-100 dark:divide-slate-700">
          {/* Income section */}
          <div className="px-5 py-3 bg-green-50/50 dark:bg-green-900/10">
            <p className="text-xs font-bold text-green-700 dark:text-green-400 uppercase mb-2">Income</p>
            {incomeRows.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-slate-400 italic">No income entries</p>
            ) : (
              incomeRows.map((row) => (
                <div key={row.key} className="flex justify-between py-1">
                  <span className="text-sm text-gray-700 dark:text-slate-300">{row.label}</span>
                  <span className="text-sm font-medium text-gray-900 dark:text-white">
                    {formatCurrency(row.total)}
                  </span>
                </div>
              ))
            )}
            <div className="flex justify-between pt-2 mt-2 border-t border-green-200 dark:border-green-800">
              <span className="text-sm font-bold text-green-700 dark:text-green-400">Total Income</span>
              <span className="text-sm font-bold text-green-700 dark:text-green-400">
                {formatCurrency(totalIncome)}
              </span>
            </div>
          </div>

          {/* Expenses section */}
          <div className="px-5 py-3 bg-red-50/50 dark:bg-red-900/10">
            <p className="text-xs font-bold text-red-700 dark:text-red-400 uppercase mb-2">Expenses</p>
            {expenseRows.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-slate-400 italic">No expense entries</p>
            ) : (
              expenseRows.map((row) => (
                <div key={row.key} className="flex justify-between py-1">
                  <span className="text-sm text-gray-700 dark:text-slate-300">{row.label}</span>
                  <span className="text-sm font-medium text-gray-900 dark:text-white">
                    {formatCurrency(row.total)}
                  </span>
                </div>
              ))
            )}
            <div className="flex justify-between pt-2 mt-2 border-t border-red-200 dark:border-red-800">
              <span className="text-sm font-bold text-red-700 dark:text-red-400">Total Expenses</span>
              <span className="text-sm font-bold text-red-700 dark:text-red-400">
                {formatCurrency(totalExpenses)}
              </span>
            </div>
          </div>

          {/* Net Profit */}
          <div
            className={`px-5 py-4 ${isProfit ? "bg-green-50 dark:bg-green-900/20" : "bg-red-50 dark:bg-red-900/20"}`}
          >
            <div className="flex justify-between items-center">
              <span
                className={`text-base font-bold ${isProfit ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"}`}
              >
                {isProfit ? "Net Profit" : "Net Loss"}
              </span>
              <span
                className={`text-lg font-bold ${isProfit ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"}`}
              >
                {formatCurrency(Math.abs(netProfit))}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* GST Summary */}
      {gst && (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm p-5">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-4 flex items-center gap-2">
            <Landmark size={16} className="text-blue-600 dark:text-blue-400" /> GST Summary
            <span className="text-xs text-gray-500 dark:text-slate-400 font-normal">(BAS-ready figures)</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-3 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800">
              <p className="text-xs text-green-700 dark:text-green-400 font-medium">GST Collected (1A)</p>
              <p className="text-lg font-bold text-green-700 dark:text-green-300">
                {formatCurrency(gst.collected)}
              </p>
              <p className="text-[10px] text-green-500">1/11th of GST-inclusive income</p>
            </div>
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800">
              <p className="text-xs text-red-600 dark:text-red-400 font-medium">GST Paid (1B)</p>
              <p className="text-lg font-bold text-red-700 dark:text-red-300">{formatCurrency(gst.paid)}</p>
              <p className="text-[10px] text-red-600 dark:text-red-400">1/11th of GST-inclusive expenses</p>
            </div>
            <div
              className={`p-3 rounded-lg border ${
                gst.owing >= 0
                  ? "bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800"
                  : "bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800"
              }`}
            >
              <p
                className={`text-xs font-medium ${gst.owing >= 0 ? "text-amber-700 dark:text-amber-400" : "text-blue-600 dark:text-blue-400"}`}
              >
                {gst.owing >= 0 ? "GST Owing to ATO" : "GST Refund Due"}
              </p>
              <p
                className={`text-lg font-bold ${gst.owing >= 0 ? "text-amber-700 dark:text-amber-300" : "text-blue-700 dark:text-blue-300"}`}
              >
                {formatCurrency(Math.abs(gst.owing))}
              </p>
              <p
                className={`text-[10px] ${gst.owing >= 0 ? "text-amber-500" : "text-blue-600 dark:text-blue-400"}`}
              >
                {gst.owing >= 0 ? "Amount to pay when lodging BAS" : "Refund claimable on next BAS"}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Guidance Box */}
      <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-200 dark:border-blue-800 p-5">
        <h3 className="text-sm font-semibold text-blue-800 dark:text-blue-300 mb-2 flex items-center gap-2">
          <Info size={15} /> Australian Cafe Industry Benchmarks
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-blue-700 dark:text-blue-400">
          <p>
            • <strong>Labour costs:</strong> 30–35% of revenue
          </p>
          <p>
            • <strong>COGS:</strong> 25–35% of revenue
          </p>
          <p>
            • <strong>Rent:</strong> 10–15% of revenue
          </p>
          <p>
            • <strong>Prime cost</strong> (Labour + COGS): under 65%
          </p>
          <p>
            • <strong>Net profit margin:</strong> 5–15% is healthy
          </p>
          <p>
            • <strong>GST:</strong> Lodge BAS quarterly (or monthly if turnover $20M+)
          </p>
          <p>
            • <strong>Super:</strong> Due quarterly — 28 days after quarter ends
          </p>
          <p>
            • <strong>Emergency fund:</strong> Set aside 2–5% of revenue
          </p>
        </div>
      </div>
    </div>
  );
}

/* ════════════════════ RATIO CARD ════════════════════ */

function RatioCard({ label, value, suffix, target, good, warning }) {
  const color = warning
    ? "text-amber-700 dark:text-amber-400"
    : good === false
      ? "text-red-600 dark:text-red-400"
      : good
        ? "text-green-700 dark:text-green-400"
        : "text-gray-900 dark:text-white";
  return (
    <div className="text-center">
      <p className="text-xs text-gray-600 dark:text-slate-400 mb-1">{label}</p>
      <p className={`text-lg font-bold ${color}`}>
        {value}
        {suffix}
      </p>
      {target && <p className="text-[10px] text-gray-500 dark:text-slate-400">Target: {target}</p>}
    </div>
  );
}
