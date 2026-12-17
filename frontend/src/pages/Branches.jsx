import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { MapPin, Pencil, Phone, Plus, Store, Users } from "lucide-react";
import { apiPost, apiPut } from "../api/client";
import { SERIES_COLORS, axisTick, gridProps, tooltipProps } from "../components/charts";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorNote,
  Modal,
  PageHeader,
  PeriodSelect,
  Spinner,
  StatCard,
  TextField,
  Trend,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useApiData } from "../hooks/useApiData";
import {
  formatCompactCurrency,
  formatCurrency,
  formatDate,
  formatNumber,
  formatRange,
} from "../utils/format";

const EMPTY_FORM = {
  code: "",
  name: "",
  address: "",
  suburb: "",
  postcode: "",
  phone: "",
  openedOn: "",
  seats: "",
};

export default function Branches() {
  const { canEdit } = useAuth();
  const toast = useToast();
  const [period, setPeriod] = useState("this_month");
  const [editing, setEditing] = useState(null);
  const { data, error, refetch } = useApiData(`/api/branches?period=${period}`, null);

  const branches = data?.branches ?? [];
  const revenue = branches.reduce((sum, branch) => sum + branch.revenue, 0);
  const orders = branches.reduce((sum, branch) => sum + branch.orders, 0);
  const leader = branches[0];
  const fastest = [...branches]
    .filter((branch) => branch.growthPct !== null)
    .sort((a, b) => b.growthPct - a.growthPct)[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Branches"
        subtitle={data ? `Performance for ${formatRange(data.range)}` : "Loading…"}
      >
        <PeriodSelect value={period} onChange={setPeriod} />
        {canEdit && (
          <Button icon={Plus} onClick={() => setEditing(EMPTY_FORM)}>
            Add branch
          </Button>
        )}
      </PageHeader>

      <ErrorNote message={error} onRetry={refetch} />

      {!data ? (
        <Spinner label="Loading branches" />
      ) : branches.length === 0 ? (
        <Card>
          <EmptyState
            icon={Store}
            title="No branches yet"
            message="Add a branch to start recording its sales, staff and rosters."
          />
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Branches" value={branches.length} />
            <StatCard label="Combined revenue" value={formatCurrency(revenue)} />
            <StatCard label="Top branch" value={leader.code} hint={`${leader.sharePct}% of sales`} />
            <StatCard
              label="Fastest growing"
              value={fastest?.code ?? "—"}
              hint={
                fastest
                  ? `${fastest.growthPct > 0 ? "+" : ""}${fastest.growthPct}% on the period before`
                  : undefined
              }
            />
          </div>

          <Card title="Revenue by branch" subtitle={`${formatNumber(orders)} orders in total`}>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={branches}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="code" axisLine={false} tickLine={false} tick={axisTick} />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={formatCompactCurrency}
                    tick={axisTick}
                    width={52}
                  />
                  <Tooltip {...tooltipProps} formatter={(value) => formatCurrency(value)} />
                  <Bar dataKey="revenue" radius={[6, 6, 0, 0]} name="Revenue">
                    {branches.map((branch, index) => (
                      <Cell key={branch.id} fill={SERIES_COLORS[index % SERIES_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {branches.map((branch) => (
              <Card key={branch.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold text-gray-900 dark:text-white truncate">
                      {branch.name}
                    </h2>
                    <p className="text-sm text-gray-600 dark:text-slate-400 flex items-center mt-1">
                      <MapPin size={14} className="mr-1 shrink-0" />
                      <span className="truncate">
                        {[branch.address, branch.suburb, branch.state, branch.postcode]
                          .filter(Boolean)
                          .join(", ") || "No address"}
                      </span>
                    </p>
                    {branch.phone && (
                      <p className="text-sm text-gray-600 dark:text-slate-400 flex items-center mt-0.5">
                        <Phone size={14} className="mr-1 shrink-0" />
                        {branch.phone}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Badge tone="green">Open</Badge>
                    {canEdit && (
                      <button
                        type="button"
                        aria-label={`Edit ${branch.name}`}
                        onClick={() => setEditing(branch)}
                        className="p-1.5 rounded text-gray-500 dark:text-slate-400 hover:text-blue-600 hover:bg-gray-100 dark:hover:bg-slate-700"
                      >
                        <Pencil size={15} />
                      </button>
                    )}
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-4 mt-5">
                  <Metric
                    label="Revenue"
                    value={formatCurrency(branch.revenue)}
                    extra={<Trend value={branch.growthPct} />}
                  />
                  <Metric label="Orders" value={formatNumber(branch.orders)} />
                  <Metric label="Average order" value={formatCurrency(branch.avgOrderValue)} />
                  <Metric label="Share of sales" value={`${branch.sharePct}%`} />
                </dl>

                <p className="flex items-center gap-4 text-xs text-gray-600 dark:text-slate-400 mt-5 pt-4 border-t border-gray-100 dark:border-slate-700">
                  <span className="flex items-center">
                    <Users size={13} className="mr-1" /> {branch.staff} staff
                  </span>
                  {branch.seats !== null && <span>{branch.seats} seats</span>}
                  {branch.openedOn && (
                    <span>Opened {formatDate(branch.openedOn, { month: "short", year: "numeric" })}</span>
                  )}
                </p>
              </Card>
            ))}
          </div>
        </>
      )}

      {editing && (
        <BranchForm
          branch={editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            toast.success(`${saved.name} saved.`);
            setEditing(null);
            refetch();
          }}
        />
      )}
    </div>
  );
}

function Metric({ label, value, extra }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-gray-600 dark:text-slate-400">{label}</dt>
      <dd className="text-base font-bold text-gray-900 dark:text-white tabular-nums flex items-baseline gap-2">
        {value} {extra}
      </dd>
    </div>
  );
}

function BranchForm({ branch, onClose, onSaved }) {
  const isNew = !branch.id;
  const [form, setForm] = useState({
    code: branch.code,
    name: branch.name,
    address: branch.address ?? "",
    suburb: branch.suburb ?? "",
    postcode: branch.postcode ?? "",
    phone: branch.phone ?? "",
    openedOn: branch.openedOn ?? "",
    seats: branch.seats === null || branch.seats === undefined ? "" : String(branch.seats),
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const body = {
      name: form.name.trim(),
      address: form.address.trim() || null,
      suburb: form.suburb.trim() || null,
      postcode: form.postcode.trim() || null,
      phone: form.phone.trim() || null,
      openedOn: form.openedOn || null,
      seats: form.seats === "" ? null : Number(form.seats),
    };
    try {
      onSaved(
        isNew
          ? await apiPost("/api/branches", { ...body, code: form.code.trim() })
          : await apiPut(`/api/branches/${branch.id}`, body),
      );
    } catch (err) {
      setError(err.details?.map((detail) => detail.message).join(" ") || err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title={isNew ? "Add a branch" : `Edit ${branch.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorNote message={error} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <TextField
            label="Short code"
            value={form.code}
            onChange={set("code")}
            required
            maxLength={100}
            disabled={!isNew}
            hint={
              isNew
                ? "Shown on rosters and staff records, for example CBD. It cannot be changed later."
                : "Fixed once the branch exists."
            }
          />
          <TextField label="Name" value={form.name} onChange={set("name")} required maxLength={120} />
          <TextField label="Street address" value={form.address} onChange={set("address")} maxLength={200} />
          <TextField label="Suburb" value={form.suburb} onChange={set("suburb")} maxLength={80} />
          <TextField
            label="Postcode"
            value={form.postcode}
            onChange={set("postcode")}
            maxLength={10}
            inputMode="numeric"
          />
          <TextField label="Phone" value={form.phone} onChange={set("phone")} maxLength={30} type="tel" />
          <TextField label="Opened on" type="date" value={form.openedOn} onChange={set("openedOn")} />
          <TextField
            label="Seats"
            type="number"
            min="0"
            max="1000"
            value={form.seats}
            onChange={set("seats")}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {isNew ? "Add branch" : "Save changes"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
