import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Package,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Search,
  Download,
  Plus,
  ArrowDownToLine,
  ArrowUpFromLine,
  Edit2,
  Trash2,
  X,
  Check,
  AlertCircle,
  RefreshCw,
  History,
  DollarSign,
} from "lucide-react";
import { apiGet, apiPost, apiPut, apiDelete } from "../api/client";
import { formatCurrency, exportToCSV } from "../utils/helpers";
import { useToast } from "../context/ToastContext";
import { ConfirmDialog, Pagination } from "../components/ui";

const STATUS_STYLES = {
  "out-of-stock": {
    bg: "bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-400",
    icon: XCircle,
    color: "text-gray-600 dark:text-slate-300",
    rowBg: "bg-gray-50/50 dark:bg-gray-900/10",
  },
  critical: {
    bg: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",
    icon: XCircle,
    color: "text-red-600 dark:text-red-400",
    rowBg: "bg-red-50/50 dark:bg-red-900/10",
  },
  low: {
    bg: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
    icon: AlertTriangle,
    color: "text-amber-500",
    rowBg: "",
  },
  ok: {
    bg: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
    icon: CheckCircle,
    color: "text-green-500",
    rowBg: "",
  },
};

const TABS = [
  { key: "items", label: "Stock Items", icon: Package },
  { key: "transactions", label: "Transaction Log", icon: History },
];

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* ════════════════════════════════ MAIN ════════════════════════════════ */

export default function Inventory() {
  const toast = useToast();
  const [tab, setTab] = useState("items");
  const [categories, setCategories] = useState(null);
  const [items, setItems] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterCategory, setFilterCategory] = useState("");
  const [txnFilter, setTxnFilter] = useState("all"); // all | stock-in | stock-out

  // Modals
  const [showAddItem, setShowAddItem] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [showStockIn, setShowStockIn] = useState(false);
  const [showStockOut, setShowStockOut] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null); // for stock-in/out targeting specific item
  const [deleteId, setDeleteId] = useState(null);
  const [reversing, setReversing] = useState(null);
  const [reverseBusy, setReverseBusy] = useState(false);
  const [txnPage, setTxnPage] = useState(1);

  /* ───────────── Data ───────────── */
  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cats, itms, txns, sum] = await Promise.all([
        apiGet("/api/inventory/categories"),
        apiGet("/api/inventory/items"),
        apiGet("/api/inventory/transactions"),
        apiGet("/api/inventory/summary"),
      ]);
      setCategories(cats);
      setItems(itms);
      setTransactions(txns);
      setSummary(sum);
    } catch {
      /* silent */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  /* ───────────── Derived ───────────── */
  const filtered = useMemo(() => {
    let result = items;
    if (filterStatus !== "all") result = result.filter((i) => i.status === filterStatus);
    if (filterCategory) result = result.filter((i) => i.category === filterCategory);
    if (search) {
      const term = search.toLowerCase();
      result = result.filter(
        (i) => i.name.toLowerCase().includes(term) || i.supplier?.toLowerCase().includes(term),
      );
    }
    return result;
  }, [items, filterStatus, filterCategory, search]);

  const filteredTxns = useMemo(() => {
    if (txnFilter === "all") return transactions;
    return transactions.filter((t) => t.type === txnFilter);
  }, [transactions, txnFilter]);

  // The list can run to hundreds of rows; show it a page at a time.
  const TXN_PAGE_SIZE = 25;
  const txnPages = Math.max(1, Math.ceil(filteredTxns.length / TXN_PAGE_SIZE));
  const shownTxnPage = Math.min(txnPage, txnPages);
  const pagedTxns = filteredTxns.slice((shownTxnPage - 1) * TXN_PAGE_SIZE, shownTxnPage * TXN_PAGE_SIZE);

  const counts = useMemo(() => {
    const c = { "out-of-stock": 0, critical: 0, low: 0, ok: 0 };
    items.forEach((i) => {
      c[i.status] = (c[i.status] || 0) + 1;
    });
    return c;
  }, [items]);

  function getCatLabel(key) {
    return categories?.categories.find((c) => c.key === key)?.label || key;
  }

  /* ───────────── Handlers ───────────── */
  function openStockIn(item) {
    setSelectedItem(item);
    setShowStockIn(true);
  }
  function openStockOut(item) {
    setSelectedItem(item);
    setShowStockOut(true);
  }

  function openEditItem(item) {
    setEditingItem(item);
    setShowAddItem(true);
  }

  async function handleDeleteItem(id) {
    try {
      await apiDelete(`/api/inventory/items/${id}`);
      setDeleteId(null);
      await fetchAll();
      toast.success("Item removed from stock.");
    } catch (err) {
      setDeleteId(null);
      toast.error(err.message);
    }
  }

  async function reverseMovement() {
    setReverseBusy(true);
    try {
      await apiDelete(`/api/inventory/transactions/${reversing.id}`);
      await fetchAll();
      toast.success("Movement reversed and the stock level adjusted.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setReverseBusy(false);
      setReversing(null);
    }
  }

  /* ════════════════════════ RENDER ════════════════════════ */

  if (loading && !categories) {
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
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Inventory Management</h1>
          <p className="text-sm text-gray-600 dark:text-slate-400">
            Track stock levels, stock-in deliveries, and daily usage
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => {
              setEditingItem(null);
              setShowAddItem(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition-colors"
          >
            <Plus size={15} /> Add Item
          </button>
          <button
            onClick={() => {
              setSelectedItem(null);
              setShowStockIn(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 bg-green-700 text-white rounded-lg text-sm hover:bg-green-800 transition-colors"
          >
            <ArrowDownToLine size={15} /> Stock In
          </button>
          <button
            onClick={() => {
              setSelectedItem(null);
              setShowStockOut(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 bg-orange-700 text-white rounded-lg text-sm hover:bg-orange-800 transition-colors"
          >
            <ArrowUpFromLine size={15} /> Stock Out
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <SumCard label="Total Items" value={items.length} icon={Package} color="blue" />
        <SumCard
          label="Out of Stock"
          value={counts["out-of-stock"]}
          icon={XCircle}
          color="gray"
          alert={counts["out-of-stock"] > 0}
        />
        <SumCard
          label="Critical"
          value={counts.critical}
          icon={XCircle}
          color="red"
          alert={counts.critical > 0}
        />
        <SumCard
          label="Low Stock"
          value={counts.low}
          icon={AlertTriangle}
          color="amber"
          alert={counts.low > 0}
        />
        <SumCard
          label="Stock Value"
          value={formatCurrency(summary?.totalValue || 0)}
          icon={DollarSign}
          color="green"
          raw
        />
      </div>

      {/* Tabs */}
      <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md transition-colors ${
              tab === t.key
                ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm"
                : "text-gray-600 dark:text-slate-300"
            }`}
          >
            <t.icon size={15} /> {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === "items" ? (
        <>
          {/* Filters */}
          <div className="flex flex-col sm:flex-row flex-wrap gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-slate-400"
              />
              <input
                aria-label="Search stock items"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search items or suppliers…"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-800 dark:text-white"
              />
            </div>
            <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1 overflow-x-auto">
              {[
                { value: "all", label: "All" },
                { value: "out-of-stock", label: "Out" },
                { value: "critical", label: "Critical" },
                { value: "low", label: "Low" },
                { value: "ok", label: "OK" },
              ].map((f) => (
                <button
                  key={f.value}
                  onClick={() => setFilterStatus(f.value)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filterStatus === f.value
                      ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm"
                      : "text-gray-600 dark:text-slate-300"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            {categories && (
              <select
                aria-label="Filter by category"
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-800 dark:text-white"
              >
                <option value="">All Categories</option>
                {categories.categories.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            )}
            <button
              onClick={() => exportToCSV(filtered, "inventory-report")}
              className="flex items-center gap-1.5 px-3 py-2 border border-gray-200 dark:border-slate-700 rounded-lg text-sm text-gray-600 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-700"
            >
              <Download size={14} /> Export
            </button>
          </div>

          {/* Items Table */}
          {filtered.length === 0 ? (
            <div className="text-center py-12 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700">
              <Package size={36} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
              <p className="text-gray-600 dark:text-slate-400 text-sm">
                {items.length === 0
                  ? "No stock items yet. Add your first item to get started."
                  : "No items match your filters."}
              </p>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm overflow-hidden">
              <div className="overflow-x-auto" role="region" aria-label="Stock items" tabIndex={0}>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-slate-700 border-b border-gray-200 dark:border-slate-600">
                      <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                        Item
                      </th>
                      <th className="text-center py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                        Status
                      </th>
                      <th className="text-right py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                        Stock
                      </th>
                      <th className="text-right py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                        Min
                      </th>
                      <th className="text-right py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                        Cost/Unit
                      </th>
                      <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-slate-300 hidden lg:table-cell">
                        Supplier
                      </th>
                      <th className="text-center py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((item) => {
                      const st = STATUS_STYLES[item.status] || STATUS_STYLES.ok;
                      const StatusIcon = st.icon;
                      return (
                        <tr
                          key={item.id}
                          className={`border-b border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/50 ${st.rowBg}`}
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <StatusIcon size={16} className={st.color} />
                              <div>
                                <p className="font-medium text-gray-900 dark:text-white">{item.name}</p>
                                <p className="text-[10px] text-gray-500 dark:text-slate-400">
                                  {getCatLabel(item.category)}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className={`px-2 py-1 rounded text-xs font-medium ${st.bg}`}>
                              {item.status === "out-of-stock"
                                ? "Out"
                                : item.status.charAt(0).toUpperCase() + item.status.slice(1)}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-medium text-gray-900 dark:text-white">
                            {item.currentStock}{" "}
                            <span className="text-gray-500 dark:text-slate-400 text-xs">{item.unit}</span>
                          </td>
                          <td className="py-3 px-4 text-right text-gray-600 dark:text-slate-400">
                            {item.minStock} <span className="text-xs">{item.unit}</span>
                          </td>
                          <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">
                            {formatCurrency(item.costPerUnit)}/{item.unit}
                          </td>
                          <td className="py-3 px-4 text-gray-600 dark:text-slate-400 hidden lg:table-cell">
                            {item.supplier || "—"}
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                onClick={() => openStockIn(item)}
                                title="Stock In"
                                className="p-1.5 text-green-500 hover:bg-green-50 dark:hover:bg-green-900/20 rounded transition-colors"
                              >
                                <ArrowDownToLine size={14} />
                              </button>
                              <button
                                onClick={() => openStockOut(item)}
                                title="Stock Out"
                                className="p-1.5 text-orange-700 dark:text-orange-400 hover:bg-orange-50 dark:hover:bg-orange-900/20 rounded transition-colors"
                              >
                                <ArrowUpFromLine size={14} />
                              </button>
                              <button
                                onClick={() => openEditItem(item)}
                                title="Edit"
                                className="p-1.5 text-gray-500 dark:text-slate-400 hover:text-blue-600 rounded"
                              >
                                <Edit2 size={14} />
                              </button>
                              <button
                                onClick={() => setDeleteId(item.id)}
                                title="Delete"
                                className="p-1.5 text-gray-500 dark:text-slate-400 hover:text-red-500 rounded"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : (
        /* ═══ TRANSACTIONS TAB ═══ */
        <>
          <div className="flex flex-wrap gap-3 items-center">
            <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1">
              {[
                { value: "all", label: "All" },
                { value: "stock-in", label: "Stock In" },
                { value: "stock-out", label: "Stock Out" },
              ].map((f) => (
                <button
                  key={f.value}
                  onClick={() => setTxnFilter(f.value)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    txnFilter === f.value
                      ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm"
                      : "text-gray-600 dark:text-slate-300"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <p className="text-sm text-gray-500 dark:text-slate-400">
              {filteredTxns.length} most recent movement{filteredTxns.length === 1 ? "" : "s"}
            </p>
          </div>

          {filteredTxns.length === 0 ? (
            <div className="text-center py-12 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700">
              <History size={36} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
              <p className="text-gray-600 dark:text-slate-400 text-sm">No transactions recorded yet.</p>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm overflow-hidden">
              <div className="overflow-x-auto" role="region" aria-label="Stock movements" tabIndex={0}>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-slate-700 border-b border-gray-200 dark:border-slate-600">
                      <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                        Date
                      </th>
                      <th className="text-center py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                        Type
                      </th>
                      <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                        Item
                      </th>
                      <th className="text-right py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                        Qty
                      </th>
                      <th className="text-right py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                        Stock After
                      </th>
                      <th className="text-right py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                        Cost
                      </th>
                      <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-slate-300 hidden md:table-cell">
                        Reason
                      </th>
                      <th className="text-center py-3 px-4 font-medium text-gray-600 dark:text-slate-300 w-16">
                        Undo
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedTxns.map((txn) => {
                      const isIn = txn.type === "stock-in";
                      return (
                        <tr
                          key={txn.id}
                          className="border-b border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/50"
                        >
                          <td className="py-2.5 px-4 text-gray-600 dark:text-slate-400 whitespace-nowrap">
                            {new Date(txn.date + "T12:00:00").toLocaleDateString("en-AU", {
                              day: "numeric",
                              month: "short",
                            })}
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${
                                isIn
                                  ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400"
                                  : "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400"
                              }`}
                            >
                              {isIn ? <ArrowDownToLine size={10} /> : <ArrowUpFromLine size={10} />}
                              {isIn ? "In" : "Out"}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 font-medium text-gray-900 dark:text-white">
                            {txn.itemName}
                          </td>
                          <td className="py-2.5 px-4 text-right font-medium">
                            <span
                              className={
                                isIn
                                  ? "text-green-700 dark:text-green-400"
                                  : "text-orange-700 dark:text-orange-400"
                              }
                            >
                              {isIn ? "+" : "-"}
                              {txn.quantity} {txn.unit}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right text-gray-600 dark:text-slate-300">
                            {txn.newStock} {txn.unit}
                          </td>
                          <td className="py-2.5 px-4 text-right text-gray-600 dark:text-slate-300">
                            {formatCurrency(txn.totalCost)}
                          </td>
                          <td className="py-2.5 px-4 text-gray-600 dark:text-slate-400 hidden md:table-cell capitalize text-xs">
                            {txn.reason?.replace(/-/g, " ") || "—"}
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            <button
                              onClick={() => setReversing(txn)}
                              title="Reverse this movement"
                              aria-label="Reverse this movement"
                              className="p-1 text-gray-500 dark:text-slate-400 hover:text-red-500 rounded"
                            >
                              <RefreshCw size={13} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="p-3 border-t border-gray-100 dark:border-slate-700">
                <Pagination page={shownTxnPage} totalPages={txnPages} onChange={setTxnPage} />
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={Boolean(reversing)}
        title="Reverse this movement?"
        message={
          reversing
            ? `${reversing.type === "stock-in" ? "The delivery of" : "The usage of"} ${reversing.quantity} ${reversing.unit} of ${reversing.itemName} will be undone and the stock level adjusted.`
            : ""
        }
        confirmLabel="Reverse"
        danger
        busy={reverseBusy}
        onCancel={() => setReversing(null)}
        onConfirm={reverseMovement}
      />

      {/* ═══ ADD/EDIT ITEM MODAL ═══ */}
      {showAddItem && (
        <ItemModal
          categories={categories}
          editingItem={editingItem}
          onClose={() => {
            setShowAddItem(false);
            setEditingItem(null);
          }}
          onSaved={fetchAll}
        />
      )}

      {/* ═══ STOCK-IN MODAL ═══ */}
      {showStockIn && (
        <TransactionModal
          type="stock-in"
          items={items}
          preselectedItem={selectedItem}
          reasons={categories?.stockInReasons || []}
          onClose={() => {
            setShowStockIn(false);
            setSelectedItem(null);
          }}
          onSaved={fetchAll}
        />
      )}

      {/* ═══ STOCK-OUT MODAL ═══ */}
      {showStockOut && (
        <TransactionModal
          type="stock-out"
          items={items}
          preselectedItem={selectedItem}
          reasons={categories?.stockOutReasons || []}
          onClose={() => {
            setShowStockOut(false);
            setSelectedItem(null);
          }}
          onSaved={fetchAll}
        />
      )}

      {/* Delete Confirm */}
      {deleteId && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl p-6 max-w-sm w-full">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">Delete Stock Item?</h3>
            <p className="text-sm text-gray-600 dark:text-slate-400 mb-6">
              This item and its stock data will be removed. Transaction history is preserved.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteId(null)}
                className="flex-1 py-2 border border-gray-300 dark:border-slate-600 rounded-lg text-sm text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDeleteItem(deleteId)}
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

function SumCard({ label, value, icon: Icon, color, raw, alert: isAlert }) {
  const colors = {
    blue: "text-blue-700 dark:text-blue-400 bg-blue-100 dark:bg-blue-900/30",
    red: "text-red-700 dark:text-red-400 bg-red-100 dark:bg-red-900/30",
    amber: "text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/30",
    green: "text-green-800 dark:text-green-400 bg-green-100 dark:bg-green-900/30",
    gray: "text-gray-600 dark:text-slate-400 bg-gray-100 dark:bg-gray-700",
  };
  return (
    <div
      className={`p-4 rounded-xl border shadow-sm ${isAlert ? "border-red-300 dark:border-red-800 bg-red-50/50 dark:bg-red-900/10" : "border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800"}`}
    >
      <div className="flex items-center justify-between mb-1">
        <p className="text-xs text-gray-600 dark:text-slate-400 uppercase font-medium">{label}</p>
        <div className={`p-1.5 rounded-lg ${colors[color]}`}>
          <Icon size={14} />
        </div>
      </div>
      <p className="text-xl font-bold text-gray-900 dark:text-white">{raw ? value : value}</p>
    </div>
  );
}

/* ════════════════════ ADD/EDIT ITEM MODAL ════════════════════ */

function ItemModal({ categories, editingItem, onClose, onSaved }) {
  const [form, setForm] = useState(
    editingItem
      ? {
          name: editingItem.name,
          unit: editingItem.unit,
          category: editingItem.category,
          currentStock: String(editingItem.currentStock),
          minStock: String(editingItem.minStock),
          costPerUnit: String(editingItem.costPerUnit),
          supplier: editingItem.supplier,
          notes: editingItem.notes,
        }
      : {
          name: "",
          unit: "kg",
          category: "",
          currentStock: "0",
          minStock: "0",
          costPerUnit: "0",
          supplier: "",
          notes: "",
        },
  );
  const [usePreset, setUsePreset] = useState(!editingItem);
  const [presetCat, setPresetCat] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const selectedCat = categories?.categories.find((c) => c.key === presetCat);

  function pickPreset(item) {
    setForm({ ...form, name: item.name, unit: item.unit, category: presetCat });
    setUsePreset(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (!form.name.trim()) {
      setError("Item name is required.");
      return;
    }
    if (!form.category) {
      setError("Select a category.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name,
        unit: form.unit,
        category: form.category,
        currentStock: parseFloat(form.currentStock) || 0,
        minStock: parseFloat(form.minStock) || 0,
        costPerUnit: parseFloat(form.costPerUnit) || 0,
        supplier: form.supplier,
        notes: form.notes,
      };
      if (editingItem) {
        await apiPut(`/api/inventory/items/${editingItem.id}`, payload);
      } else {
        await apiPost("/api/inventory/items", payload);
      }
      onClose();
      await onSaved();
    } catch (err) {
      setError(err.message || "Failed to save.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-slate-700">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">
            {editingItem ? "Edit Stock Item" : "Add Stock Item"}
          </h2>
          <button
            aria-label="Close"
            onClick={onClose}
            className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg"
          >
            <X size={18} className="text-gray-600 dark:text-slate-400" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 rounded-lg text-sm">
              <AlertCircle size={15} /> {error}
            </div>
          )}

          {/* Preset picker (only for add) */}
          {!editingItem && (
            <div>
              <div className="flex items-center gap-3 mb-3">
                <button
                  onClick={() => setUsePreset(true)}
                  className={`text-xs px-3 py-1.5 rounded-md ${usePreset ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" : "bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-slate-300"}`}
                >
                  Choose from list
                </button>
                <button
                  onClick={() => setUsePreset(false)}
                  className={`text-xs px-3 py-1.5 rounded-md ${!usePreset ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" : "bg-gray-100 dark:bg-slate-700 text-gray-600 dark:text-slate-300"}`}
                >
                  Custom item
                </button>
              </div>

              {usePreset && (
                <div className="space-y-3 mb-4">
                  <select
                    aria-label="Preset category"
                    value={presetCat}
                    onChange={(e) => setPresetCat(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  >
                    <option value="">Select a category…</option>
                    {categories?.categories.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  {selectedCat && (
                    <div className="max-h-48 overflow-y-auto border border-gray-200 dark:border-slate-700 rounded-lg divide-y divide-gray-100 dark:divide-slate-700">
                      {selectedCat.items.map((item) => (
                        <button
                          key={item.name}
                          onClick={() => pickPreset(item)}
                          className="w-full text-left px-3 py-2.5 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors"
                        >
                          <p className="text-sm font-medium text-gray-900 dark:text-white">{item.name}</p>
                          <p className="text-xs text-gray-500 dark:text-slate-400">
                            Unit: {item.unit} — {item.guidance}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Form */}
          {(!usePreset || editingItem) && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="inventory-item-name"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                >
                  Item Name *
                </label>
                <input
                  id="inventory-item-name"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Coffee Beans (House Blend)"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="inventory-unit"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Unit *
                  </label>
                  <select
                    id="inventory-unit"
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  >
                    {categories?.units.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="inventory-category"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Category *
                  </label>
                  <select
                    id="inventory-category"
                    value={form.category}
                    required
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  >
                    <option value="">Select…</option>
                    {categories?.categories.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="inventory-current-stock"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Current Stock
                  </label>
                  <input
                    id="inventory-current-stock"
                    type="number"
                    step="any"
                    min="0"
                    value={form.currentStock}
                    onChange={(e) => setForm({ ...form, currentStock: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inventory-min-stock"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Min Stock
                  </label>
                  <input
                    id="inventory-min-stock"
                    type="number"
                    step="any"
                    min="0"
                    value={form.minStock}
                    onChange={(e) => setForm({ ...form, minStock: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                  <p className="text-[10px] text-gray-500 dark:text-slate-400 mt-0.5">
                    Alert when stock drops below this
                  </p>
                </div>
                <div>
                  <label
                    htmlFor="inventory-cost-unit"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Cost / Unit ($)
                  </label>
                  <input
                    id="inventory-cost-unit"
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.costPerUnit}
                    onChange={(e) => setForm({ ...form, costPerUnit: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="inventory-supplier"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                >
                  Supplier
                </label>
                <input
                  id="inventory-supplier"
                  value={form.supplier}
                  onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                  placeholder="e.g. Campos Coffee, Dairy Farmers"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                />
              </div>

              <div>
                <label
                  htmlFor="inventory-notes"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                >
                  Notes
                </label>
                <textarea
                  id="inventory-notes"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Storage instructions, shelf life, etc."
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white resize-none"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2.5 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {saving ? <RefreshCw size={14} className="animate-spin" /> : <Check size={15} />}
                  {saving ? "Saving…" : editingItem ? "Save Changes" : "Add Item"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

/* ════════════════════ STOCK-IN / STOCK-OUT MODAL ════════════════════ */

function TransactionModal({ type, items, preselectedItem, reasons, onClose, onSaved }) {
  const isIn = type === "stock-in";
  const [form, setForm] = useState({
    itemId: preselectedItem?.id || "",
    quantity: "",
    date: todayStr(),
    reason: isIn ? "supplier-delivery" : "daily-usage",
    costPerUnit: preselectedItem ? String(preselectedItem.costPerUnit) : "",
    notes: "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const selectedItem = items.find((i) => i.id === form.itemId);

  // Update costPerUnit when item changes
  function handleItemChange(itemId) {
    const item = items.find((i) => i.id === itemId);
    setForm({ ...form, itemId, costPerUnit: item ? String(item.costPerUnit) : "" });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    const quantity = parseFloat(form.quantity);
    if (!form.itemId) {
      setError("Select an item.");
      return;
    }
    if (isNaN(quantity) || quantity <= 0) {
      setError("Enter a valid quantity.");
      return;
    }

    setSaving(true);
    try {
      await apiPost("/api/inventory/transactions", {
        itemId: form.itemId,
        type,
        quantity,
        date: form.date,
        reason: form.reason,
        costPerUnit: form.costPerUnit ? parseFloat(form.costPerUnit) : undefined,
        notes: form.notes,
      });
      onClose();
      await onSaved();
    } catch (err) {
      setError(err.message || "Failed to record transaction.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-w-md">
        <div
          className={`flex items-center justify-between p-5 border-b ${isIn ? "border-green-200 dark:border-green-800" : "border-orange-200 dark:border-orange-800"}`}
        >
          <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
            {isIn ? (
              <ArrowDownToLine size={20} className="text-green-500" />
            ) : (
              <ArrowUpFromLine size={20} className="text-orange-700 dark:text-orange-400" />
            )}
            {isIn ? "Stock In" : "Stock Out"}
          </h2>
          <button
            aria-label="Close"
            onClick={onClose}
            className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg"
          >
            <X size={18} className="text-gray-600 dark:text-slate-400" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 rounded-lg text-sm">
              <AlertCircle size={15} /> {error}
            </div>
          )}

          {/* Item selector */}
          <div>
            <label
              htmlFor="inventory-item"
              className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
            >
              Item *
            </label>
            <select
              id="inventory-item"
              value={form.itemId}
              required
              onChange={(e) => handleItemChange(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
            >
              <option value="">Select item…</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.currentStock} {item.unit} in stock)
                </option>
              ))}
            </select>
          </div>

          {/* Quantity + Date */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="inventory-quantity"
                className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
              >
                Quantity ({selectedItem?.unit || "units"}) *
              </label>
              <input
                id="inventory-quantity"
                type="number"
                step="any"
                min="0.001"
                required
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                placeholder={isIn ? "How much received" : "How much used"}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
              />
            </div>
            <div>
              <label
                htmlFor="inventory-date"
                className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
              >
                Date *
              </label>
              <input
                id="inventory-date"
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
              />
            </div>
          </div>

          {/* Current stock info */}
          {selectedItem && (
            <div
              className={`p-3 rounded-lg text-xs ${isIn ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400" : "bg-orange-50 dark:bg-orange-900/20 text-orange-700 dark:text-orange-400"}`}
            >
              <p>
                Current stock:{" "}
                <strong>
                  {selectedItem.currentStock} {selectedItem.unit}
                </strong>
              </p>
              {form.quantity && (
                <p className="mt-0.5">
                  After this:{" "}
                  <strong>
                    {isIn
                      ? (selectedItem.currentStock + parseFloat(form.quantity || 0)).toFixed(2)
                      : Math.max(0, selectedItem.currentStock - parseFloat(form.quantity || 0)).toFixed(
                          2,
                        )}{" "}
                    {selectedItem.unit}
                  </strong>
                </p>
              )}
            </div>
          )}

          {/* Reason */}
          <div>
            <label
              htmlFor="inventory-reason"
              className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
            >
              Reason
            </label>
            <select
              id="inventory-reason"
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
            >
              {reasons.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          {/* Cost per unit (mainly for stock-in) */}
          {isIn && (
            <div>
              <label
                htmlFor="inventory-cost-per"
                className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
              >
                Cost per {selectedItem?.unit || "unit"} ($)
              </label>
              <input
                id="inventory-cost-per"
                type="number"
                step="0.01"
                min="0"
                value={form.costPerUnit}
                onChange={(e) => setForm({ ...form, costPerUnit: e.target.value })}
                placeholder="Purchase price per unit"
                className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
              />
              <p className="text-[10px] text-gray-500 dark:text-slate-400 mt-0.5">
                Updates the item's cost per unit with latest purchase price
              </p>
            </div>
          )}

          {/* Notes */}
          <div>
            <label
              htmlFor="inventory-notes-2"
              className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
            >
              Notes
            </label>
            <textarea
              id="inventory-notes-2"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder={
                isIn ? "Invoice #, supplier notes, batch info…" : "Why was this stock used/removed…"
              }
              className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white resize-none"
            />
          </div>

          {/* Actions */}
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`flex-1 py-2.5 text-white rounded-lg text-sm disabled:opacity-50 flex items-center justify-center gap-2 ${
                isIn ? "bg-green-700 hover:bg-green-800" : "bg-orange-700 hover:bg-orange-800"
              }`}
            >
              {saving ? <RefreshCw size={14} className="animate-spin" /> : <Check size={15} />}
              {saving ? "Recording…" : isIn ? "Record Stock In" : "Record Stock Out"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
