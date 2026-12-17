import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Megaphone, Pencil, Plus, Trash2, Users } from "lucide-react";
import { apiDelete, apiPost, apiPut } from "../api/client";
import { CHART_COLORS, axisTick, gridProps, tooltipProps } from "../components/charts";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorNote,
  Modal,
  PageHeader,
  SegmentedControl,
  SelectField,
  Spinner,
  StatCard,
  Table,
  Td,
  TextAreaField,
  TextField,
  Th,
  rowClass,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useApiData } from "../hooks/useApiData";
import {
  formatCompactCurrency,
  formatCurrency,
  formatNumber,
  formatRange,
  localToday,
} from "../utils/format";

const PHASE_BADGE = {
  active: <Badge tone="green">Running</Badge>,
  scheduled: <Badge tone="blue">Scheduled</Badge>,
  paused: <Badge tone="yellow">Paused</Badge>,
  draft: <Badge>Draft</Badge>,
  completed: <Badge tone="purple">Completed</Badge>,
};

const STATUS_LABELS = { draft: "Draft", active: "Active", paused: "Paused", completed: "Completed" };

export default function Marketing() {
  const { canEdit } = useAuth();
  const toast = useToast();
  const [phase, setPhase] = useState("all");
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);

  const { data, error, refetch } = useApiData("/api/campaigns", null);
  const { data: meta } = useApiData("/api/campaigns/meta", { platforms: [], statuses: [] });

  const campaigns = useMemo(() => data?.campaigns ?? [], [data]);
  const visible = campaigns.filter((campaign) => phase === "all" || campaign.phase === phase);
  const count = (key) => campaigns.filter((campaign) => campaign.phase === key).length;

  // Compare what each campaign cost with what its promo code brought in.
  const chartData = campaigns
    .filter((campaign) => campaign.spent > 0 && campaign.promoCode)
    .slice(0, 8)
    .reverse()
    .map((campaign) => ({ name: campaign.promoCode, spent: campaign.spent, revenue: campaign.revenue }));

  async function remove() {
    setBusy(true);
    try {
      await apiDelete(`/api/campaigns/${removing.id}`);
      toast.success(`${removing.name} deleted.`);
      setRemoving(null);
      refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketing"
        subtitle="Campaigns and what they actually brought in. Results are measured from promo code redemptions."
      >
        <Link
          to="/customers"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700"
        >
          <Users size={16} /> Email members
        </Link>
        {canEdit && (
          <Button icon={Plus} onClick={() => setEditing({})}>
            New campaign
          </Button>
        )}
      </PageHeader>

      <ErrorNote message={error} onRetry={refetch} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Running now"
          value={data?.summary.active ?? 0}
          hint={`${count("scheduled")} scheduled`}
        />
        <StatCard
          label="Spent"
          value={formatCurrency(data?.summary.totalSpent)}
          hint={`of ${formatCurrency(data?.summary.totalBudget)} budgeted`}
        />
        <StatCard
          label="Revenue from promo codes"
          value={formatCurrency(data?.summary.totalRevenue)}
          hint={`${formatNumber(data?.summary.totalConversions)} orders`}
        />
        <StatCard
          label="Return on ad spend"
          value={data?.summary.overallRoi ? `${data.summary.overallRoi}×` : "—"}
          hint="Revenue per dollar spent"
        />
      </div>

      {chartData.length > 0 && (
        <Card title="Spend against revenue" subtitle="The most recent campaigns with a promo code">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={axisTick} />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={formatCompactCurrency}
                  tick={axisTick}
                  width={52}
                />
                <Tooltip {...tooltipProps} formatter={(value) => formatCurrency(value)} />
                <Legend />
                <Bar dataKey="spent" fill={CHART_COLORS.costs} radius={[4, 4, 0, 0]} name="Spent" />
                <Bar
                  dataKey="revenue"
                  fill={CHART_COLORS.profit}
                  radius={[4, 4, 0, 0]}
                  name="Revenue from code"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <SegmentedControl
        label="Campaign status"
        value={phase}
        onChange={setPhase}
        options={[
          { value: "all", label: "All", count: campaigns.length },
          { value: "active", label: "Running", count: count("active") },
          { value: "scheduled", label: "Scheduled", count: count("scheduled") },
          { value: "completed", label: "Completed", count: count("completed") },
          { value: "draft", label: "Drafts", count: count("draft") },
        ]}
      />

      <Card padded={false}>
        {!data ? (
          <Spinner label="Loading campaigns" />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={Megaphone}
            title="No campaigns here"
            message={
              campaigns.length
                ? "Pick another status."
                : "Create a campaign with a promo code to measure what it brings in."
            }
          />
        ) : (
          <Table label="Campaigns">
            <thead>
              <tr>
                <Th>Campaign</Th>
                <Th>Status</Th>
                <Th>Promo code</Th>
                <Th align="right">Spent</Th>
                <Th align="right">Reach</Th>
                <Th align="right">Orders</Th>
                <Th align="right">Revenue</Th>
                <Th align="right">Return</Th>
                {canEdit && <Th align="right">Actions</Th>}
              </tr>
            </thead>
            <tbody>
              {visible.map((campaign) => (
                <tr key={campaign.id} className={rowClass}>
                  <Td>
                    <span className="font-medium text-gray-900 dark:text-white">{campaign.name}</span>
                    <span className="block text-xs text-gray-500 dark:text-slate-400">
                      {campaign.platform} ·{" "}
                      {formatRange({ from: campaign.startDate, to: campaign.endDate ?? campaign.startDate })}
                      {!campaign.endDate && " onwards"}
                    </span>
                  </Td>
                  <Td>{PHASE_BADGE[campaign.phase]}</Td>
                  <Td>
                    {campaign.promoCode ? (
                      <>
                        <span className="font-mono text-xs font-semibold text-gray-900 dark:text-white">
                          {campaign.promoCode}
                        </span>
                        {campaign.discountPercent > 0 && (
                          <span className="block text-xs text-gray-500 dark:text-slate-400">
                            {campaign.discountPercent}% off
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-xs text-gray-500 dark:text-slate-400">None — not measurable</span>
                    )}
                  </Td>
                  <Td align="right">
                    {formatCurrency(campaign.spent)}
                    <span className="block text-xs text-gray-500 dark:text-slate-400">
                      of {formatCurrency(campaign.budget)}
                    </span>
                  </Td>
                  <Td align="right">
                    {formatNumber(campaign.impressions)}
                    <span className="block text-xs text-gray-500 dark:text-slate-400">
                      {campaign.clickThroughPct}% clicked
                    </span>
                  </Td>
                  <Td align="right">{formatNumber(campaign.conversions)}</Td>
                  <Td align="right" className="font-semibold text-gray-900 dark:text-white">
                    {formatCurrency(campaign.revenue)}
                    {campaign.discountGiven > 0 && (
                      <span className="block text-xs font-normal text-gray-500 dark:text-slate-400">
                        {formatCurrency(campaign.discountGiven)} discounted
                      </span>
                    )}
                  </Td>
                  <Td align="right">
                    {campaign.roi === null || !campaign.promoCode ? (
                      <span className="text-gray-500 dark:text-slate-400">—</span>
                    ) : (
                      <span
                        className={`font-semibold ${campaign.roi >= 1 ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
                      >
                        {campaign.roi}×
                      </span>
                    )}
                  </Td>
                  {canEdit && (
                    <Td align="right" className="whitespace-nowrap">
                      <button
                        type="button"
                        aria-label={`Edit ${campaign.name}`}
                        onClick={() => setEditing(campaign)}
                        className="p-1.5 rounded text-gray-500 dark:text-slate-400 hover:text-blue-600 hover:bg-gray-100 dark:hover:bg-slate-700"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${campaign.name}`}
                        onClick={() => setRemoving(campaign)}
                        className="p-1.5 rounded text-gray-500 dark:text-slate-400 hover:text-red-600 hover:bg-gray-100 dark:hover:bg-slate-700"
                      >
                        <Trash2 size={15} />
                      </button>
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {editing && (
        <CampaignForm
          campaign={editing}
          meta={meta}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            toast.success(`${saved.name} saved.`);
            setEditing(null);
            refetch();
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(removing)}
        title="Delete this campaign?"
        message={
          removing
            ? `${removing.name} will be removed. Orders that used its promo code keep the code and their discount.`
            : ""
        }
        confirmLabel="Delete"
        danger
        busy={busy}
        onConfirm={remove}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}

function CampaignForm({ campaign, meta, onClose, onSaved }) {
  const isNew = !campaign.id;
  const [form, setForm] = useState({
    name: campaign.name ?? "",
    platform: campaign.platform ?? "Instagram",
    objective: campaign.objective ?? "",
    status: campaign.status ?? "draft",
    startDate: campaign.startDate ?? localToday(),
    endDate: campaign.endDate ?? "",
    budget: String(campaign.budget ?? ""),
    spent: String(campaign.spent ?? ""),
    impressions: String(campaign.impressions ?? ""),
    clicks: String(campaign.clicks ?? ""),
    promoCode: campaign.promoCode ?? "",
    discountPercent: String(campaign.discountPercent ?? ""),
    notes: campaign.notes ?? "",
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
      platform: form.platform,
      objective: form.objective.trim() || null,
      status: form.status,
      startDate: form.startDate,
      endDate: form.endDate || null,
      budget: Number(form.budget) || 0,
      spent: Number(form.spent) || 0,
      impressions: Math.round(Number(form.impressions)) || 0,
      clicks: Math.round(Number(form.clicks)) || 0,
      promoCode: form.promoCode.trim() || null,
      discountPercent: Number(form.discountPercent) || 0,
      notes: form.notes.trim() || null,
    };
    try {
      onSaved(
        isNew ? await apiPost("/api/campaigns", body) : await apiPut(`/api/campaigns/${campaign.id}`, body),
      );
    } catch (err) {
      setError(err.details?.map((detail) => detail.message).join(" ") || err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title={isNew ? "New campaign" : `Edit ${campaign.name}`} onClose={onClose} size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorNote message={error} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <TextField label="Name" value={form.name} onChange={set("name")} required maxLength={200} />
          <SelectField label="Platform" value={form.platform} onChange={set("platform")}>
            {meta.platforms.map((platform) => (
              <option key={platform}>{platform}</option>
            ))}
          </SelectField>
          <TextField label="Starts" type="date" value={form.startDate} onChange={set("startDate")} required />
          <TextField
            label="Ends"
            type="date"
            value={form.endDate}
            onChange={set("endDate")}
            min={form.startDate}
            hint="Leave blank for an open-ended campaign"
          />
          <SelectField
            label="Status"
            value={form.status}
            onChange={set("status")}
            hint="Promo codes only work while a campaign is active and within its dates."
          >
            {meta.statuses.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status] ?? status}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Budget"
            type="number"
            min="0"
            step="0.01"
            value={form.budget}
            onChange={set("budget")}
          />
          <TextField
            label="Promo code"
            value={form.promoCode}
            onChange={(event) =>
              setForm((current) => ({ ...current, promoCode: event.target.value.toUpperCase() }))
            }
            maxLength={40}
            hint="Letters, digits and hyphens. Redemptions are counted automatically."
          />
          <TextField
            label="Discount %"
            type="number"
            min="0"
            max="100"
            step="0.5"
            value={form.discountPercent}
            onChange={set("discountPercent")}
          />
        </div>
        <TextField label="Objective" value={form.objective} onChange={set("objective")} maxLength={300} />

        <fieldset className="border border-gray-200 dark:border-slate-700 rounded-lg p-4">
          <legend className="text-xs font-medium text-gray-600 dark:text-slate-400 px-1">
            From the ad platform's dashboard
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <TextField
              label="Spent so far"
              type="number"
              min="0"
              step="0.01"
              value={form.spent}
              onChange={set("spent")}
            />
            <TextField
              label="Impressions"
              type="number"
              min="0"
              step="1"
              value={form.impressions}
              onChange={set("impressions")}
            />
            <TextField
              label="Clicks"
              type="number"
              min="0"
              step="1"
              value={form.clicks}
              onChange={set("clicks")}
            />
          </div>
        </fieldset>
        <TextAreaField label="Notes" value={form.notes} onChange={set("notes")} maxLength={2000} rows={2} />

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {isNew ? "Create campaign" : "Save changes"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
