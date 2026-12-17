import { Fragment, useState } from "react";
import {
  Users,
  Plus,
  Edit2,
  Trash2,
  Phone,
  Mail,
  Search,
  Briefcase,
  ChevronDown,
  ChevronUp,
  X,
  Check,
  AlertCircle,
  Eye,
  EyeOff,
  UserX,
  Clock,
  DollarSign,
} from "lucide-react";
import { useApiData } from "../hooks/useApiData";
import { apiPost, apiPut, apiDelete, apiGet } from "../api/client";
import { formatCurrency } from "../utils/helpers";
import { localToday } from "../utils/format";
import { useToast } from "../context/ToastContext";

const ROLES = ["barista", "senior-barista", "cashier", "kitchen", "supervisor", "manager", "cleaner"];
const EMP_TYPES = ["casual", "part-time", "full-time"];

const EMPTY_FORM = {
  name: "",
  email: "",
  phone: "",
  role: "barista",
  employmentType: "casual",
  baseHourlyRate: "",
  startDate: "",
  tfnLastFour: "",
  emergencyContactName: "",
  emergencyContactPhone: "",
  notes: "",
  branch: "",
  password: "",
};

const EMP_COLORS = {
  "full-time": "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  "part-time": "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300",
  casual: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
};

export default function Staff() {
  const toast = useToast();
  const { data: staff, loading, error: fetchError, refetch } = useApiData("/api/staff", []);
  // Branches and the minimum pay rate come from the server, so the form never goes stale.
  const { data: meta } = useApiData("/api/staff/roles", { branches: [], minimumHourlyRate: null });
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [formLoading, setFormLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [deleteId, setDeleteId] = useState(null);
  const [search, setSearch] = useState("");
  const [filterEmp, setFilterEmp] = useState("All");
  const [expandedId, setExpandedId] = useState(null);
  const [payData, setPayData] = useState({});
  const [showInactive, setShowInactive] = useState(false);
  const [inactiveStaff, setInactiveStaff] = useState([]);
  const [inactiveLoading, setInactiveLoading] = useState(false);
  const [inactiveSearch, setInactiveSearch] = useState("");

  const filtered = staff
    .filter((s) => filterEmp === "All" || s.employmentType === filterEmp)
    .filter(
      (s) =>
        s.name.toLowerCase().includes(search.toLowerCase()) ||
        s.email.toLowerCase().includes(search.toLowerCase()) ||
        s.role.toLowerCase().includes(search.toLowerCase()),
    );

  function openAdd() {
    setForm({ ...EMPTY_FORM, branch: meta.branches[0] ?? "" });
    setEditingId(null);
    setFormError("");
    setShowForm(true);
  }

  function openEdit(member) {
    setForm({
      name: member.name,
      email: member.email,
      phone: member.phone || "",
      role: member.role,
      employmentType: member.employmentType,
      baseHourlyRate: String(member.baseHourlyRate),
      startDate: member.startDate || "",
      tfnLastFour: "",
      emergencyContactName: member.emergencyContact?.name || "",
      emergencyContactPhone: member.emergencyContact?.phone || "",
      notes: member.notes || "",
      branch: member.branch || "CBD",
      password: "",
    });
    setShowPw(false);
    setEditingId(member.id);
    setFormError("");
    setShowForm(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormLoading(true);
    setFormError("");
    try {
      const { password, ...rest } = form;
      const payload = { ...rest, baseHourlyRate: parseFloat(form.baseHourlyRate) };

      if (editingId) {
        await apiPut(`/api/staff/${editingId}`, payload);
        if (password) {
          await apiPut(`/api/staff/${editingId}/password`, { password });
        }
      } else {
        await apiPost("/api/staff", { ...payload, password: password || undefined });
      }
      setShowForm(false);
      refetch();
    } catch (err) {
      setFormError(err.message || "Failed to save staff member.");
    } finally {
      setFormLoading(false);
    }
  }

  async function handleDelete(id) {
    try {
      const result = await apiDelete(`/api/staff/${id}`);
      setDeleteId(null);
      refetch();
      toast.success(
        result.removedShifts
          ? `Staff member deactivated and taken off ${result.removedShifts} upcoming shift${result.removedShifts === 1 ? "" : "s"}.`
          : "Staff member deactivated.",
      );
    } catch (err) {
      setDeleteId(null);
      toast.error(err.message);
    }
  }

  async function loadPaySummary(id) {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    if (payData[id]) return;
    try {
      // Default to last 30 days
      // Last 30 days, in local calendar dates.
      const end = localToday();
      const from = new Date();
      from.setDate(from.getDate() - 30);
      const start = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, "0")}-${String(from.getDate()).padStart(2, "0")}`;
      const data = await apiGet(`/api/staff/${id}/pay?startDate=${start}&endDate=${end}`);
      setPayData((p) => ({ ...p, [id]: data }));
    } catch {
      setPayData((p) => ({ ...p, [id]: null }));
    }
  }

  async function toggleInactive() {
    if (showInactive) {
      setShowInactive(false);
      return;
    }
    setShowInactive(true);
    setInactiveLoading(true);
    try {
      const data = await apiGet("/api/staff/inactive");
      setInactiveStaff(data);
    } catch {
      setInactiveStaff([]);
    } finally {
      setInactiveLoading(false);
    }
  }

  const totalPayroll = staff.reduce(
    (s, m) =>
      s +
      m.baseHourlyRate * (m.employmentType === "full-time" ? 38 : m.employmentType === "part-time" ? 25 : 20),
    0,
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Staff Management</h1>
          <p className="text-sm text-gray-600 dark:text-slate-400">
            {staff.length} active staff · Estimated weekly payroll: {formatCurrency(totalPayroll)}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={toggleInactive}
            className={`flex items-center px-3 py-2 border rounded-lg text-sm transition-colors ${
              showInactive
                ? "border-red-300 dark:border-red-700 text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-900/20"
                : "border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 hover:bg-gray-50 dark:hover:bg-slate-700"
            }`}
          >
            <UserX size={16} className="mr-1.5" /> {showInactive ? "Hide Past Staff" : "Past Staff"}
          </button>
          <button
            onClick={openAdd}
            className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition-colors"
          >
            <Plus size={16} className="mr-2" /> Add Staff Member
          </button>
        </div>
      </div>

      {/* Past Staff Section */}
      {showInactive && (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-700/50">
            <h2 className="font-semibold text-gray-900 dark:text-white flex items-center gap-2">
              <UserX size={16} className="text-red-600 dark:text-red-400" /> Past Staff Members
            </h2>
            <p className="text-xs text-gray-600 dark:text-slate-400 mt-0.5">
              Deactivated staff and their work history
            </p>
          </div>
          <div className="px-5 py-3 border-b border-gray-200 dark:border-slate-700">
            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-slate-400"
              />
              <input
                aria-label="Search past staff"
                value={inactiveSearch}
                onChange={(e) => setInactiveSearch(e.target.value)}
                placeholder="Search past staff by name, email, or phone…"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-800 dark:text-white"
              />
            </div>
          </div>
          {inactiveLoading ? (
            <div className="py-12 text-center text-gray-500 dark:text-slate-400 text-sm">Loading…</div>
          ) : inactiveStaff.length === 0 ? (
            <div className="py-12 text-center">
              <UserX size={32} className="mx-auto text-gray-300 dark:text-slate-600 mb-2" />
              <p className="text-gray-600 dark:text-slate-400 text-sm">No past staff members.</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-slate-700">
              {inactiveStaff
                .filter((s) => {
                  if (!inactiveSearch) return true;
                  const term = inactiveSearch.toLowerCase();
                  return (
                    s.name?.toLowerCase().includes(term) ||
                    s.email?.toLowerCase().includes(term) ||
                    s.phone?.toLowerCase().includes(term)
                  );
                })
                .map((s) => (
                  <div key={s.id} className="px-5 py-4">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-gray-900 dark:text-white">{s.name}</p>
                        <p className="text-xs text-gray-600 dark:text-slate-400 flex items-center gap-1">
                          <Mail size={10} /> {s.email}
                        </p>
                        <div className="flex flex-wrap gap-2 mt-1">
                          <span
                            className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${EMP_COLORS[s.employmentType] || ""}`}
                          >
                            {s.employmentType}
                          </span>
                          <span className="text-xs text-gray-600 dark:text-slate-400 capitalize">
                            {s.role?.replace("-", " ")}
                          </span>
                          <span className="text-xs text-gray-500 dark:text-slate-400">{s.branch}</span>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-4 text-center">
                        <div>
                          <p className="text-xs text-gray-600 dark:text-slate-400">Shifts</p>
                          <p className="text-lg font-bold text-gray-900 dark:text-white">{s.totalShifts}</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-600 dark:text-slate-400 flex items-center justify-center gap-0.5">
                            <Clock size={10} /> Hours
                          </p>
                          <p className="text-lg font-bold text-gray-900 dark:text-white">{s.totalHours}h</p>
                        </div>
                        <div>
                          <p className="text-xs text-gray-600 dark:text-slate-400 flex items-center justify-center gap-0.5">
                            <DollarSign size={10} /> Est. Pay
                          </p>
                          <p className="text-lg font-bold text-green-700 dark:text-green-400">
                            {formatCurrency(s.estimatedPay)}
                          </p>
                        </div>
                      </div>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-3 text-xs text-gray-500 dark:text-slate-400">
                      <span>Rate: {formatCurrency(s.baseHourlyRate)}/hr</span>
                      {s.startDate && <span>Started: {s.startDate}</span>}
                      {s.deactivatedAt && (
                        <span>
                          Deactivated:{" "}
                          {new Date(s.deactivatedAt).toLocaleDateString("en-AU", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: "Total Staff",
            value: staff.length,
            icon: Users,
            color: "text-blue-600 dark:text-blue-400",
          },
          {
            label: "Full-Time",
            value: staff.filter((s) => s.employmentType === "full-time").length,
            icon: Briefcase,
            color: "text-green-700 dark:text-green-400",
          },
          {
            label: "Part-Time",
            value: staff.filter((s) => s.employmentType === "part-time").length,
            icon: Briefcase,
            color: "text-purple-600 dark:text-purple-400",
          },
          {
            label: "Casual",
            value: staff.filter((s) => s.employmentType === "casual").length,
            icon: Briefcase,
            color: "text-amber-700 dark:text-amber-400",
          },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white dark:bg-slate-800 p-4 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs text-gray-600 dark:text-slate-400 uppercase font-medium">{card.label}</p>
              <card.icon size={18} className={card.color} />
            </div>
            <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">{card.value}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row flex-wrap gap-3">
        <input
          aria-label="Search staff"
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, email or role…"
          className="px-3 py-2 rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-gray-800 dark:text-white w-full sm:w-64"
        />
        <div className="flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1">
          {["All", ...EMP_TYPES].map((t) => (
            <button
              key={t}
              onClick={() => setFilterEmp(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                filterEmp === t
                  ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm"
                  : "text-gray-600 dark:text-slate-300"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Staff Table */}
      {loading ? (
        <div className="text-center py-12 text-gray-600 dark:text-slate-400">Loading staff…</div>
      ) : fetchError ? (
        <div className="text-center py-12 text-red-600 dark:text-red-400">{fetchError}</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-12">
          <Users size={40} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
          <p className="text-gray-600 dark:text-slate-400">
            {staff.length === 0
              ? "No staff added yet. Click 'Add Staff Member' to get started."
              : "No staff match your search."}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="overflow-x-auto" role="region" aria-label="Staff" tabIndex={0}>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-gray-50 dark:bg-slate-700 border-b border-gray-200 dark:border-slate-600">
                  <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-slate-300">Name</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-slate-300">Role</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-slate-300">Type</th>
                  <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                    Branch
                  </th>
                  <th className="text-right py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                    Base Rate
                  </th>
                  <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                    Started
                  </th>
                  <th className="text-center py-3 px-4 font-medium text-gray-600 dark:text-slate-300">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((member) => (
                  <Fragment key={member.id}>
                    <tr
                      key={member.id}
                      className="border-b border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/50"
                    >
                      <td className="py-3 px-4">
                        <div>
                          <p className="font-medium text-gray-900 dark:text-white">{member.name}</p>
                          <p className="text-xs text-gray-600 dark:text-slate-400 flex items-center gap-1">
                            <Mail size={10} /> {member.email}
                          </p>
                          {member.phone && (
                            <p className="text-xs text-gray-600 dark:text-slate-400 flex items-center gap-1">
                              <Phone size={10} /> {member.phone}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 capitalize text-gray-700 dark:text-slate-300">
                        {member.role.replace("-", " ")}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-1 rounded text-xs font-medium capitalize ${EMP_COLORS[member.employmentType]}`}
                        >
                          {member.employmentType}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-gray-700 dark:text-slate-300">{member.branch}</td>
                      <td className="py-3 px-4 text-right font-medium text-gray-900 dark:text-white">
                        {formatCurrency(member.baseHourlyRate)}/hr
                      </td>
                      <td className="py-3 px-4 text-gray-600 dark:text-slate-400">
                        {member.startDate || "—"}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => loadPaySummary(member.id)}
                            title="View pay summary"
                            className="p-1.5 text-gray-500 dark:text-slate-400 hover:text-blue-600 rounded"
                          >
                            {expandedId === member.id ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </button>
                          <button
                            onClick={() => openEdit(member)}
                            title="Edit"
                            className="p-1.5 text-gray-500 dark:text-slate-400 hover:text-blue-600 rounded"
                          >
                            <Edit2 size={16} />
                          </button>
                          <button
                            onClick={() => setDeleteId(member.id)}
                            title="Deactivate"
                            className="p-1.5 text-gray-500 dark:text-slate-400 hover:text-red-500 rounded"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                    {expandedId === member.id && (
                      <tr key={`${member.id}-pay`} className="bg-blue-50 dark:bg-slate-700/30">
                        <td colSpan={7} className="px-4 py-3">
                          {payData[member.id] === undefined ? (
                            <p className="text-sm text-gray-600 dark:text-slate-400">Loading pay data…</p>
                          ) : payData[member.id] === null ? (
                            <p className="text-sm text-red-600 dark:text-red-400">Could not load pay data.</p>
                          ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                              <div>
                                <p className="text-xs text-gray-600 dark:text-slate-400">Total Shifts</p>
                                <p className="font-bold text-gray-900 dark:text-white">
                                  {payData[member.id].summary.totalShifts}
                                </p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-600 dark:text-slate-400">Total Hours</p>
                                <p className="font-bold text-gray-900 dark:text-white">
                                  {payData[member.id].summary.totalHours}h
                                </p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-600 dark:text-slate-400">Ordinary Pay</p>
                                <p className="font-bold text-gray-900 dark:text-white">
                                  {formatCurrency(payData[member.id].summary.totalOrdinaryPay)}
                                </p>
                              </div>
                              <div>
                                <p className="text-xs text-gray-600 dark:text-slate-400">
                                  Gross (incl. penalties)
                                </p>
                                <p className="font-bold text-green-700 dark:text-green-400">
                                  {formatCurrency(payData[member.id].summary.totalGross)}
                                </p>
                              </div>
                            </div>
                          )}
                          {payData[member.id] === undefined && null}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-800 rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-slate-700">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">
                {editingId ? "Edit Staff Member" : "Add Staff Member"}
              </h2>
              <button
                aria-label="Close"
                onClick={() => setShowForm(false)}
                className="p-2 hover:bg-gray-100 dark:hover:bg-slate-700 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="flex items-center gap-2 p-3 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 rounded-lg text-sm">
                  <AlertCircle size={16} /> {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="staff-full-name"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Full Name *
                  </label>
                  <input
                    id="staff-full-name"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="staff-email"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Email *
                  </label>
                  <input
                    id="staff-email"
                    required
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    disabled={!!editingId}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white disabled:opacity-50"
                  />
                </div>
                <div>
                  <label
                    htmlFor="staff-phone"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Phone (AU format)
                  </label>
                  <input
                    id="staff-phone"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="0412 345 678"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="staff-role"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Role *
                  </label>
                  <select
                    id="staff-role"
                    required
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white capitalize"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r.replace("-", " ")}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="staff-employment-type"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Employment Type *
                  </label>
                  <select
                    id="staff-employment-type"
                    required
                    value={form.employmentType}
                    onChange={(e) => setForm({ ...form, employmentType: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white capitalize"
                  >
                    {EMP_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="staff-base-hourly-rate"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Base Hourly Rate (AUD) *{" "}
                    {meta.minimumHourlyRate && (
                      <span className="text-gray-500 dark:text-slate-400">
                        (national minimum ${meta.minimumHourlyRate.toFixed(2)})
                      </span>
                    )}
                  </label>
                  <input
                    id="staff-base-hourly-rate"
                    required
                    type="number"
                    step="0.01"
                    min={meta.minimumHourlyRate ?? 0}
                    value={form.baseHourlyRate}
                    onChange={(e) => setForm({ ...form, baseHourlyRate: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="staff-branch"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Branch
                  </label>
                  <select
                    id="staff-branch"
                    value={form.branch}
                    onChange={(e) => setForm({ ...form, branch: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  >
                    {meta.branches.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="staff-start-date"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    Start Date
                  </label>
                  <input
                    id="staff-start-date"
                    type="date"
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
                <div>
                  <label
                    htmlFor="staff-tfn"
                    className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                  >
                    TFN (last 4 digits only)
                  </label>
                  <input
                    id="staff-tfn"
                    maxLength={4}
                    value={form.tfnLastFour}
                    onChange={(e) => setForm({ ...form, tfnLastFour: e.target.value.replace(/\D/g, "") })}
                    placeholder="e.g. 1234"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="border-t border-gray-200 dark:border-slate-700 pt-4">
                <p className="text-xs font-medium text-gray-700 dark:text-slate-300 mb-3">
                  Emergency Contact
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    aria-label="Emergency contact name"
                    placeholder="Name"
                    value={form.emergencyContactName}
                    onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                  <input
                    aria-label="Emergency contact phone"
                    placeholder="Phone"
                    value={form.emergencyContactPhone}
                    onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="staff-notes"
                  className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1"
                >
                  Notes
                </label>
                <textarea
                  id="staff-notes"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Any notes about this staff member…"
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white resize-none"
                />
              </div>

              {/* Portal Password */}
              <div className="border-t border-gray-200 dark:border-slate-700 pt-4">
                <p className="text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">
                  Staff Portal Password
                </p>
                <p className="text-xs text-gray-500 dark:text-slate-400 mb-3">
                  {editingId
                    ? "Leave blank to keep existing password. Enter a new one to change it."
                    : "Set a password so this staff member can log in to the staff portal."}
                </p>
                <div className="relative">
                  <input
                    aria-label="Staff portal password"
                    type={showPw ? "text" : "password"}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder={
                      editingId ? "New password (min. 8 chars)" : "Set portal password (min. 8 chars)"
                    }
                    minLength={form.password ? 8 : undefined}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm text-gray-900 dark:text-white pr-10"
                  />
                  <button
                    aria-label={showPw ? "Hide password" : "Show password"}
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-slate-400 hover:text-gray-600 dark:hover:text-slate-200"
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 py-2.5 border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-300 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formLoading}
                  className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {formLoading ? (
                    "Saving…"
                  ) : (
                    <>
                      <Check size={16} /> {editingId ? "Save Changes" : "Add Staff Member"}
                    </>
                  )}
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
            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-2">Deactivate Staff Member?</h3>
            <p className="text-sm text-gray-600 dark:text-slate-400 mb-6">
              This staff member will be marked inactive and removed from future roster selections. Their
              records are preserved.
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
                Deactivate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
