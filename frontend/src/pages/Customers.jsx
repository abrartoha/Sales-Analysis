import { useState, useEffect } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import {
  Users,
  Search,
  Crown,
  User,
  UserMinus,
  Download,
  Mail,
  Plus,
  X,
  Check,
  AlertCircle,
  Edit2,
  Trash2,
  RefreshCw,
  DollarSign,
  HelpCircle,
} from "lucide-react";
import { useApiData } from "../hooks/useApiData";
import { apiPost, apiPut, apiDelete } from "../api/client";
import { formatCurrency, exportToCSV } from "../utils/helpers";
import ComposeMessageModal from "../components/ComposeMessageModal";
import { Pagination } from "../components/ui";
import { localToday } from "../utils/format";
import { useToast } from "../context/ToastContext";

const segmentColors = {
  VIP: { bg: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400", icon: Crown },
  Regular: { bg: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400", icon: User },
  Normal: { bg: "bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300", icon: User },
  Low: { bg: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300", icon: UserMinus },
};

const SEGMENTS = ["All", "VIP", "Regular", "Normal", "Low"];
const EMPTY_FORM = { name: "", email: "", phone: "", segment: "Normal", favorite: "", notes: "" };

const PAGE_SIZE = 50;

export default function Customers() {
  const toast = useToast();
  const { data: customers, refetch } = useApiData("/api/customers", []);
  const { data: customerGrowth } = useApiData("/api/customers/growth", []);
  const { data: stats, refetch: refetchStats } = useApiData("/api/customers/stats", {});

  const [search, setSearch] = useState("");
  const [segment, setSegment] = useState("All");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [page, setPage] = useState(1);
  const [showCompose, setShowCompose] = useState(false);

  // Add/Edit modal
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [formLoading, setFormLoading] = useState(false);

  // Visit modal
  const [showVisit, setShowVisit] = useState(false);
  const [visitCustomer, setVisitCustomer] = useState(null);
  const [visitAmount, setVisitAmount] = useState("");
  const [visitDate, setVisitDate] = useState(localToday());
  const [visitNotes, setVisitNotes] = useState("");
  const [visitLoading, setVisitLoading] = useState(false);

  // Delete
  const [deleteId, setDeleteId] = useState(null);

  const filtered = customers
    .filter((c) => segment === "All" || c.segment === segment)
    .filter(
      (c) =>
        c.name.toLowerCase().includes(search.toLowerCase()) ||
        c.email.toLowerCase().includes(search.toLowerCase()),
    );

  const totalCLV = customers.reduce((sum, c) => sum + c.totalSpent, 0);
  const avgVisits = customers.length
    ? Math.round(customers.reduce((sum, c) => sum + c.visits, 0) / customers.length)
    : 0;

  const refetchAll = () => {
    refetch();
    refetchStats();
  };

  function toggleSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }
  function toggleSelectAll() {
    setSelectedIds(selectedIds.size === filtered.length ? new Set() : new Set(filtered.map((c) => c.id)));
  }
  const selectedRecipients = customers
    .filter((c) => selectedIds.has(c.id))
    .map((c) => ({ id: c.id, name: c.name, email: c.email, marketingOptIn: c.marketingOptIn }));

  // The member list can run to thousands; show it a page at a time.
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const allFilteredSelected = filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id));

  function openAdd() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setFormError("");
    setShowForm(true);
  }
  function openEdit(c) {
    setForm({
      name: c.name,
      email: c.email,
      phone: c.phone,
      segment: c.segment,
      favorite: c.favorite,
      notes: c.notes,
    });
    setEditingId(c.id);
    setFormError("");
    setShowForm(true);
  }
  function openVisit(c) {
    setVisitCustomer(c);
    setVisitAmount("");
    setVisitDate(localToday());
    setVisitNotes("");
    setShowVisit(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError("Name is required.");
      return;
    }
    setFormLoading(true);
    setFormError("");
    try {
      if (editingId) {
        await apiPut(`/api/customers/${editingId}`, form);
      } else {
        await apiPost("/api/customers", form);
      }
      setShowForm(false);
      refetchAll();
      if (editingId && selectedCustomer?.id === editingId) {
        setSelectedCustomer({ ...selectedCustomer, ...form });
      }
    } catch (err) {
      setFormError(err.message);
    } finally {
      setFormLoading(false);
    }
  }

  async function handleDelete(id) {
    try {
      await apiDelete(`/api/customers/${id}`);
      setDeleteId(null);
      refetchAll();
      if (selectedCustomer?.id === id) setSelectedCustomer(null);
      toast.success("Customer removed.");
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function handleVisit(e) {
    e.preventDefault();
    setVisitLoading(true);
    try {
      const updated = await apiPost(`/api/customers/${visitCustomer.id}/visit`, {
        amount: parseFloat(visitAmount) || 0,
        date: visitDate,
        notes: visitNotes,
      });
      setShowVisit(false);
      refetchAll();
      setSelectedCustomer(updated);
      toast.success("Visit recorded.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setVisitLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {showCompose && (
        <ComposeMessageModal recipients={selectedRecipients} onClose={() => setShowCompose(false)} />
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Customer Analytics</h1>
          <p className="text-sm text-gray-600 dark:text-slate-400">CRM and customer behavior insights</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {selectedIds.size > 0 && (
            <button
              onClick={() => setShowCompose(true)}
              className="flex items-center px-3 py-2 bg-green-700 text-white rounded-lg text-sm hover:bg-green-800"
            >
              <Mail size={15} className="mr-1.5" /> Message ({selectedIds.size})
            </button>
          )}
          <button
            onClick={() =>
              exportToCSV(
                customers.map(({ notes: _notes, ...rest }) => rest),
                "customers-report",
              )
            }
            className="flex items-center px-3 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-slate-700"
          >
            <Download size={15} className="mr-1.5" /> Export
          </button>
          <button
            onClick={openAdd}
            className="flex items-center px-3 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700"
          >
            <Plus size={15} className="mr-1.5" /> Add Customer
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: "Total Customers",
            value: customers.length,
            sub: stats.newThisMonth > 0 ? `+${stats.newThisMonth} this month` : "No new this month",
            tip: "The total number of active customers in your system. Customers you've added and haven't removed.",
          },
          {
            label: "VIP Customers",
            value: customers.filter((c) => c.segment === "VIP").length,
            sub:
              customers.length > 0
                ? `${Math.round((customers.filter((c) => c.segment === "VIP").reduce((s, c) => s + c.totalSpent, 0) / Math.max(totalCLV, 1)) * 100)}% of revenue`
                : "—",
            tip: "Customers with 50+ visits or $1,000+ total spend. These are your most valuable regulars. The percentage shows how much of your total revenue comes from VIPs.",
          },
          {
            label: "Avg Visits/Customer",
            value: avgVisits,
            sub: "All time average",
            tip: "Total visits across all customers divided by the number of customers. Shows how often your customers come back on average.",
          },
          {
            label: "Total CLV",
            value: formatCurrency(totalCLV),
            sub: "Lifetime value",
            tip: "Customer Lifetime Value — the total amount all your customers have spent at your cafe combined. Higher CLV means stronger customer loyalty.",
          },
        ].map((item, i) => (
          <StatCardWithTip key={i} {...item} />
        ))}
      </div>

      {/* Growth Chart */}
      {customerGrowth.length > 0 && (
        <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Customer Growth</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={customerGrowth}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
                <XAxis dataKey="month" axisLine={false} tickLine={false} />
                <YAxis axisLine={false} tickLine={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="new" fill="#8B5CF6" radius={[4, 4, 0, 0]} name="New Customers" />
                <Bar dataKey="returning" fill="#3B82F6" radius={[4, 4, 0, 0]} name="Returning" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col sm:flex-row flex-wrap gap-3">
        <div className="flex items-center bg-white dark:bg-slate-800 rounded-lg px-3 py-2 border border-gray-200 dark:border-slate-700 w-full sm:w-auto">
          <Search size={16} className="text-gray-500 dark:text-slate-400 mr-2 shrink-0" />
          <input
            aria-label="Search customers"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers by name or email…"
            className="bg-transparent border-none outline-none text-sm flex-1 min-w-0 text-gray-800 dark:text-white"
          />
        </div>
        <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1 overflow-x-auto">
          {SEGMENTS.map((s) => (
            <button
              key={s}
              onClick={() => setSegment(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${segment === s ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm" : "text-gray-600 dark:text-slate-300"}`}
            >
              {s}
            </button>
          ))}
        </div>
        {filtered.length > 0 && (
          <button
            onClick={toggleSelectAll}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 dark:border-slate-600 text-gray-600 dark:text-slate-400 hover:bg-gray-50 dark:hover:bg-slate-700"
          >
            {allFilteredSelected ? "Deselect All" : "Select All"}
          </button>
        )}
      </div>

      {/* Selection bar */}
      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 px-4 py-3 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-800 text-sm text-green-700 dark:text-green-400">
          <Mail size={16} />
          <span>
            <strong>{selectedIds.size}</strong> customer{selectedIds.size !== 1 ? "s" : ""} selected
          </span>
          <button
            onClick={() => setShowCompose(true)}
            className="ml-auto px-3 py-1 bg-green-700 text-white rounded-lg text-xs font-medium hover:bg-green-800"
          >
            Send Promotion
          </button>
          <button
            onClick={() => setSelectedIds(new Set())}
            className="text-green-700 dark:text-green-400 hover:text-green-800 text-xs underline"
          >
            Clear
          </button>
        </div>
      )}

      {/* Table + Detail */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 overflow-hidden">
          {filtered.length === 0 ? (
            <div className="text-center py-16">
              <Users size={40} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
              <p className="text-gray-600 dark:text-slate-400 text-sm">
                {customers.length === 0
                  ? "No customers yet. Add your first customer to get started."
                  : "No customers match your filters."}
              </p>
              {customers.length === 0 && (
                <button
                  onClick={openAdd}
                  className="mt-3 text-sm text-blue-600 dark:text-blue-400 hover:text-blue-700 font-medium"
                >
                  + Add your first customer
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto" role="region" aria-label="Customers" tabIndex={0}>
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 dark:bg-slate-700 border-b border-gray-200 dark:border-slate-600">
                    <th className="py-3 px-4 w-8">
                      <input
                        aria-label="Select every customer shown"
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAll}
                        className="rounded border-gray-300 text-blue-600 dark:text-blue-400"
                      />
                    </th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                      Customer
                    </th>
                    <th className="text-center py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                      Segment
                    </th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                      Visits
                    </th>
                    <th className="text-right py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                      Total Spent
                    </th>
                    <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-slate-300 hidden md:table-cell">
                      Favorite
                    </th>
                    <th className="text-center py-3 px-4 font-medium text-gray-600 dark:text-slate-300 w-24">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => setSelectedCustomer(c)}
                      className={`border-b border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/50 cursor-pointer ${selectedCustomer?.id === c.id ? "bg-blue-50 dark:bg-blue-900/20" : ""} ${selectedIds.has(c.id) ? "bg-green-50/40 dark:bg-green-900/10" : ""}`}
                    >
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        <input
                          aria-label={`Select ${c.name}`}
                          type="checkbox"
                          checked={selectedIds.has(c.id)}
                          onChange={() => toggleSelect(c.id)}
                          className="rounded border-gray-300 text-blue-600 dark:text-blue-400"
                        />
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-gray-900 dark:text-white">{c.name}</p>
                        <p className="text-xs text-gray-600 dark:text-slate-400">{c.email || "No email"}</p>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`px-2 py-1 rounded text-xs font-medium ${segmentColors[c.segment]?.bg}`}
                        >
                          {c.segment}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right text-gray-700 dark:text-slate-300">{c.visits}</td>
                      <td className="py-3 px-4 text-right font-medium text-gray-900 dark:text-white">
                        {formatCurrency(c.totalSpent)}
                      </td>
                      <td className="py-3 px-4 text-gray-700 dark:text-slate-300 hidden md:table-cell">
                        {c.favorite || "—"}
                      </td>
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => openVisit(c)}
                            title="Record Visit"
                            className="p-1.5 text-green-500 hover:bg-green-50 dark:hover:bg-green-900/20 rounded"
                          >
                            <DollarSign size={14} />
                          </button>
                          <button
                            onClick={() => openEdit(c)}
                            title="Edit"
                            className="p-1.5 text-gray-500 dark:text-slate-400 hover:text-blue-600 rounded"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            onClick={() => setDeleteId(c.id)}
                            title="Delete"
                            className="p-1.5 text-gray-500 dark:text-slate-400 hover:text-red-500 rounded"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="px-4 py-3 border-t border-gray-100 dark:border-slate-700 flex items-center justify-between gap-3">
                <p className="text-xs text-gray-600 dark:text-slate-400">
                  {filtered.length.toLocaleString("en-AU")} member{filtered.length === 1 ? "" : "s"}
                </p>
                <Pagination page={currentPage} totalPages={pageCount} onChange={setPage} />
              </div>
            </div>
          )}
        </div>

        {/* Detail Panel */}
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700 p-6">
          {selectedCustomer ? (
            <div>
              <div className="flex items-center mb-4">
                <div className="w-12 h-12 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center text-blue-700 dark:text-blue-400 font-bold text-lg">
                  {selectedCustomer.name.charAt(0)}
                </div>
                <div className="ml-3">
                  <h3 className="font-bold text-gray-900 dark:text-white">{selectedCustomer.name}</h3>
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-medium ${segmentColors[selectedCustomer.segment]?.bg}`}
                  >
                    {selectedCustomer.segment}
                  </span>
                </div>
              </div>
              <div className="space-y-3 text-sm">
                {[
                  ["Email", selectedCustomer.email || "N/A"],
                  ["Phone", selectedCustomer.phone || "N/A"],
                  ["Total Visits", selectedCustomer.visits],
                  ["Total Spent", formatCurrency(selectedCustomer.totalSpent)],
                  ["CLV", formatCurrency(selectedCustomer.totalSpent * 1.5)],
                  ["Favorite", selectedCustomer.favorite || "N/A"],
                  ["Last Visit", selectedCustomer.lastVisit || "Never"],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between">
                    <span className="text-gray-600 dark:text-slate-400">{label}</span>
                    <span
                      className={`text-gray-800 dark:text-white ${label === "CLV" ? "font-bold text-green-700 dark:text-green-400" : ""}`}
                    >
                      {value}
                    </span>
                  </div>
                ))}
                {selectedCustomer.notes && (
                  <div className="pt-3 border-t border-gray-200 dark:border-slate-700">
                    <p className="text-gray-600 dark:text-slate-400 text-xs uppercase font-semibold mb-1">
                      Notes
                    </p>
                    <p className="text-gray-700 dark:text-slate-300">{selectedCustomer.notes}</p>
                  </div>
                )}
              </div>
              <div className="flex gap-2 mt-4">
                <button
                  onClick={() => openVisit(selectedCustomer)}
                  className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-green-700 text-white rounded-lg text-sm hover:bg-green-800"
                >
                  <DollarSign size={14} /> Record Visit
                </button>
                {selectedCustomer.email && (
                  <button
                    onClick={() => {
                      setSelectedIds(new Set([selectedCustomer.id]));
                      setShowCompose(true);
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-slate-700"
                  >
                    <Mail size={14} /> Message
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-gray-500 dark:text-slate-400 py-12">
              <Users size={40} className="mb-3" />
              <p className="text-sm">Select a customer to view details</p>
            </div>
          )}
        </div>
      </div>

      {/* ═══ Add/Edit Customer Modal ═══ */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-slate-700">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                {editingId ? "Edit Customer" : "Add Customer"}
              </h2>
              <button
                aria-label="Close"
                onClick={() => setShowForm(false)}
                className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {formError && (
                <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 rounded-lg text-sm">
                  <AlertCircle size={15} /> {formError}
                </div>
              )}
              <div>
                <label
                  htmlFor="customers-full-name"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                >
                  Full Name *
                </label>
                <input
                  id="customers-full-name"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Sarah Chen"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="customers-email"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Email
                  </label>
                  <input
                    id="customers-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="customer@email.com"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="customers-phone"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Phone
                  </label>
                  <input
                    id="customers-phone"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+61 412 345 678"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="customers-segment"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Segment
                  </label>
                  <select
                    id="customers-segment"
                    value={form.segment}
                    onChange={(e) => setForm({ ...form, segment: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  >
                    {SEGMENTS.filter((s) => s !== "All").map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="customers-favorite-item"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Favorite Item
                  </label>
                  <input
                    id="customers-favorite-item"
                    value={form.favorite}
                    onChange={(e) => setForm({ ...form, favorite: e.target.value })}
                    placeholder="e.g. Flat White"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="customers-notes"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                >
                  Notes
                </label>
                <textarea
                  id="customers-notes"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Preferences, allergies, regular order…"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white resize-none"
                />
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 py-2.5 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formLoading}
                  className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {formLoading ? <RefreshCw size={14} className="animate-spin" /> : <Check size={15} />}
                  {formLoading ? "Saving…" : editingId ? "Save Changes" : "Add Customer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══ Record Visit Modal ═══ */}
      {showVisit && visitCustomer && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-w-sm">
            <div className="flex items-center justify-between p-5 border-b border-green-200 dark:border-green-800">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <DollarSign size={20} className="text-green-500" /> Record Visit
              </h2>
              <button
                aria-label="Close"
                onClick={() => setShowVisit(false)}
                className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleVisit} className="p-5 space-y-4">
              <p className="text-sm text-gray-600 dark:text-slate-400">
                Recording a visit for{" "}
                <strong className="text-gray-900 dark:text-white">{visitCustomer.name}</strong>
              </p>
              <p className="text-xs text-gray-500 dark:text-slate-400">
                Current: {visitCustomer.visits} visits · {formatCurrency(visitCustomer.totalSpent)} spent
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="customers-amount-spent"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Amount Spent ($)
                  </label>
                  <input
                    id="customers-amount-spent"
                    type="number"
                    step="0.01"
                    min="0"
                    value={visitAmount}
                    onChange={(e) => setVisitAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="customers-date"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Date
                  </label>
                  <input
                    id="customers-date"
                    type="date"
                    value={visitDate}
                    onChange={(e) => setVisitDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="customers-notes-2"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                >
                  Notes (optional)
                </label>
                <input
                  id="customers-notes-2"
                  value={visitNotes}
                  onChange={(e) => setVisitNotes(e.target.value)}
                  placeholder="What they ordered…"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                />
              </div>
              <div className="p-3 bg-green-50 dark:bg-green-900/20 rounded-lg text-xs text-green-700 dark:text-green-400">
                Segment auto-upgrades: 50+ visits or $1,000+ spent → VIP, 20+ visits or $400+ → Regular
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setShowVisit(false)}
                  className="flex-1 py-2.5 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={visitLoading}
                  className="flex-1 py-2.5 bg-green-700 text-white rounded-lg text-sm hover:bg-green-800 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {visitLoading ? <RefreshCw size={14} className="animate-spin" /> : <Check size={15} />}
                  {visitLoading ? "Recording…" : "Record Visit"}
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
            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">Remove Customer?</h3>
            <p className="text-sm text-gray-600 dark:text-slate-400 mb-6">
              This customer will be removed from your CRM. Visit history is preserved.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteId(null)}
                className="flex-1 py-2 border border-gray-300 dark:border-slate-600 rounded-lg text-sm text-gray-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(deleteId)}
                className="flex-1 py-2 bg-red-600 text-white rounded-lg text-sm hover:bg-red-700"
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCardWithTip({ label, value, sub, tip }) {
  const [showTip, setShowTip] = useState(false);

  useEffect(() => {
    if (!showTip) return;
    const close = () => setShowTip(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [showTip]);

  return (
    <div className="relative bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-600 dark:text-slate-400 uppercase font-medium">{label}</p>
        <button
          aria-label={`What ${label} means`}
          aria-expanded={showTip}
          onClick={(e) => {
            e.stopPropagation();
            setShowTip((v) => !v);
          }}
          className="p-0.5 text-gray-300 dark:text-slate-600 hover:text-gray-500 dark:hover:text-slate-400 transition-colors"
        >
          <HelpCircle size={14} />
        </button>
      </div>
      <p className="text-xl font-bold text-gray-900 dark:text-white mt-1">{value}</p>
      <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">{sub}</p>
      {showTip && (
        <div className="absolute z-10 top-full left-0 right-0 mt-1 p-3 bg-gray-900 dark:bg-slate-700 text-white text-xs rounded-lg shadow-lg leading-relaxed">
          {tip}
          <div className="absolute -top-1 left-4 w-2 h-2 bg-gray-900 dark:bg-slate-700 rotate-45" />
        </div>
      )}
    </div>
  );
}
