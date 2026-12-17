import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Coffee, Download, Pencil, Plus, Search, Trash2 } from "lucide-react";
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
  PeriodSelect,
  SegmentedControl,
  SelectField,
  Spinner,
  StatCard,
  Table,
  Td,
  TextAreaField,
  TextField,
  Th,
  Trend,
  rowClass,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useApiData } from "../hooks/useApiData";
import {
  exportToCSV,
  formatCompactCurrency,
  formatCurrency,
  formatNumber,
  formatRange,
} from "../utils/format";

const SORTS = [
  { value: "revenue", label: "Revenue" },
  { value: "sold", label: "Units sold" },
  { value: "profit", label: "Gross profit" },
  { value: "marginPct", label: "Margin" },
  { value: "price", label: "Price" },
];

const EMPTY_FORM = { name: "", category: "Coffee", price: "", cost: "", gstFree: false, description: "" };

export default function Products() {
  const { canEdit } = useAuth();
  const toast = useToast();
  const [period, setPeriod] = useState("last_30_days");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [sortBy, setSortBy] = useState("revenue");
  const [editing, setEditing] = useState(null);
  const [retiring, setRetiring] = useState(null);
  const [busy, setBusy] = useState(false);

  const { data, loading, error, refetch } = useApiData(`/api/products?period=${period}`, null);
  const { data: categories } = useApiData("/api/products/categories", []);
  const products = useMemo(() => data?.products ?? [], [data]);

  const filtered = useMemo(
    () =>
      products
        .filter((product) => category === "All" || product.category === category)
        .filter((product) => `${product.name} ${product.sku}`.toLowerCase().includes(search.toLowerCase()))
        .sort((a, b) => b[sortBy] - a[sortBy]),
    [products, category, search, sortBy],
  );

  const totals = useMemo(() => {
    const revenue = products.reduce((sum, product) => sum + product.revenue, 0);
    const profit = products.reduce((sum, product) => sum + product.profit, 0);
    const best = [...products].sort((a, b) => b.revenue - a.revenue)[0];
    const priced = products.filter((product) => product.price > 0);
    const averageMargin = priced.length
      ? priced.reduce((sum, product) => sum + product.marginPct, 0) / priced.length
      : 0;
    return { revenue, profit, best, averageMargin: Math.round(averageMargin * 10) / 10 };
  }, [products]);

  const chartData = filtered
    .slice(0, 10)
    .map((product) => ({ name: product.name, revenue: product.revenue, profit: product.profit }));

  async function retire() {
    setBusy(true);
    try {
      await apiDelete(`/api/products/${retiring.id}`);
      toast.success(`${retiring.name} retired from the menu.`);
      setRetiring(null);
      refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  function download() {
    exportToCSV(
      filtered.map((product) => ({
        SKU: product.sku,
        Product: product.name,
        Category: product.category,
        Price: product.price,
        Cost: product.cost,
        "Margin %": product.marginPct,
        "GST free": product.gstFree ? "Yes" : "No",
        "Units sold": product.sold,
        Revenue: product.revenue,
        "Gross profit": product.profit,
      })),
      `products_${data.range.from}_to_${data.range.to}`,
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        subtitle={data ? `Menu and performance for ${formatRange(data.range)}` : "Loading…"}
      >
        <PeriodSelect value={period} onChange={setPeriod} />
        <Button variant="secondary" icon={Download} onClick={download} disabled={!filtered.length}>
          Export CSV
        </Button>
        {canEdit && (
          <Button icon={Plus} onClick={() => setEditing(EMPTY_FORM)}>
            Add product
          </Button>
        )}
      </PageHeader>

      <ErrorNote message={error} onRetry={refetch} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Products on the menu" value={formatNumber(products.length)} />
        <StatCard label="Revenue" value={formatCurrency(totals.revenue)} />
        <StatCard
          label="Average margin"
          value={`${totals.averageMargin}%`}
          hint="Before wages and overheads"
        />
        <StatCard
          label="Best seller"
          value={totals.best?.name ?? "—"}
          hint={totals.best ? formatCurrency(totals.best.revenue) : undefined}
        />
      </div>

      <div className="flex flex-col sm:flex-row flex-wrap gap-3">
        <label className="flex items-center bg-white dark:bg-slate-800 rounded-lg px-3 py-2 border border-gray-200 dark:border-slate-700 w-full sm:w-64">
          <Search size={16} className="text-gray-500 dark:text-slate-400 mr-2 shrink-0" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search products"
            aria-label="Search products"
            className="bg-transparent border-none outline-none text-sm flex-1 min-w-0 text-gray-800 dark:text-white"
          />
        </label>
        <SegmentedControl
          label="Category"
          value={category}
          onChange={setCategory}
          options={["All", ...categories].map((name) => ({ value: name, label: name }))}
        />
        <select
          value={sortBy}
          onChange={(event) => setSortBy(event.target.value)}
          aria-label="Sort by"
          className="bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-white"
        >
          {SORTS.map((sort) => (
            <option key={sort.value} value={sort.value}>
              Sort by {sort.label.toLowerCase()}
            </option>
          ))}
        </select>
      </div>

      {chartData.length > 0 && (
        <Card title="Revenue and gross profit" subtitle="Top ten of the products shown below">
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical" margin={{ left: 8 }}>
                <CartesianGrid {...gridProps} horizontal={false} vertical />
                <XAxis
                  type="number"
                  tickFormatter={formatCompactCurrency}
                  axisLine={false}
                  tickLine={false}
                  tick={axisTick}
                />
                <YAxis
                  dataKey="name"
                  type="category"
                  axisLine={false}
                  tickLine={false}
                  width={150}
                  tick={{ ...axisTick, fontSize: 11 }}
                />
                <Tooltip {...tooltipProps} formatter={(value) => formatCurrency(value)} />
                <Legend />
                <Bar dataKey="revenue" fill={CHART_COLORS.revenue} radius={[0, 4, 4, 0]} name="Revenue" />
                <Bar dataKey="profit" fill={CHART_COLORS.profit} radius={[0, 4, 4, 0]} name="Gross profit" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      <Card padded={false}>
        {!data ? (
          <Spinner label="Loading products" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Coffee}
            title="No products match"
            message={
              products.length
                ? "Clear the search or pick another category."
                : "Add your first product to start recording sales."
            }
          />
        ) : (
          <Table label="Products">
            <thead>
              <tr>
                <Th>Product</Th>
                <Th>Category</Th>
                <Th align="right">Price</Th>
                <Th align="right">Cost</Th>
                <Th align="right">Margin</Th>
                <Th align="right">Sold</Th>
                <Th align="right">Revenue</Th>
                <Th align="right">Gross profit</Th>
                <Th align="right">Change</Th>
                {canEdit && <Th align="right">Actions</Th>}
              </tr>
            </thead>
            <tbody className={loading ? "opacity-60" : ""}>
              {filtered.map((product) => (
                <tr key={product.id} className={rowClass}>
                  <Td>
                    <span className="font-medium text-gray-900 dark:text-white">{product.name}</span>
                    <span className="block text-xs text-gray-500 dark:text-slate-400 font-mono">
                      {product.sku}
                    </span>
                  </Td>
                  <Td>
                    <Badge>{product.category}</Badge>
                    {product.gstFree && (
                      <Badge tone="blue" className="ml-1">
                        GST-free
                      </Badge>
                    )}
                  </Td>
                  <Td align="right">{formatCurrency(product.price)}</Td>
                  <Td align="right">{formatCurrency(product.cost)}</Td>
                  <Td align="right">
                    <span
                      className={
                        product.marginPct >= 65
                          ? "text-green-700 dark:text-green-400 font-medium"
                          : product.marginPct >= 50
                            ? "text-amber-700 dark:text-amber-400 font-medium"
                            : "text-red-600 dark:text-red-400 font-medium"
                      }
                    >
                      {product.marginPct}%
                    </span>
                  </Td>
                  <Td align="right">{formatNumber(product.sold)}</Td>
                  <Td align="right" className="font-medium text-gray-900 dark:text-white">
                    {formatCurrency(product.revenue)}
                  </Td>
                  <Td align="right">{formatCurrency(product.profit)}</Td>
                  <Td align="right">
                    <Trend value={product.unitsChangePct} />
                  </Td>
                  {canEdit && (
                    <Td align="right" className="whitespace-nowrap">
                      <button
                        type="button"
                        aria-label={`Edit ${product.name}`}
                        onClick={() => setEditing(product)}
                        className="p-1.5 rounded text-gray-500 dark:text-slate-400 hover:text-blue-600 hover:bg-gray-100 dark:hover:bg-slate-700"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Retire ${product.name}`}
                        onClick={() => setRetiring(product)}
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
        <ProductForm
          product={editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            toast.success(`${saved.name} saved.`);
            setEditing(null);
            refetch();
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(retiring)}
        title="Retire this product?"
        message={
          retiring
            ? `${retiring.name} will come off the menu. Its sales history is kept, and past orders still show it.`
            : ""
        }
        confirmLabel="Retire"
        danger
        busy={busy}
        onConfirm={retire}
        onCancel={() => setRetiring(null)}
      />
    </div>
  );
}

function ProductForm({ product, categories, onClose, onSaved }) {
  const isNew = !product.id;
  const [form, setForm] = useState({
    name: product.name,
    category: product.category,
    price: String(product.price ?? ""),
    cost: String(product.cost ?? ""),
    gstFree: Boolean(product.gstFree),
    description: product.description ?? "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (key) => (event) =>
    setForm((current) => ({
      ...current,
      [key]: event.target.type === "checkbox" ? event.target.checked : event.target.value,
    }));

  // Margin on the GST-exclusive price, the way the catalogue reports it.
  const price = Number(form.price) || 0;
  const cost = Number(form.cost) || 0;
  const netPrice = form.gstFree ? price : price / 1.1;
  const margin = netPrice > 0 ? Math.round(((netPrice - cost) / netPrice) * 1000) / 10 : null;

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const body = {
      name: form.name.trim(),
      category: form.category,
      price,
      cost,
      gstFree: form.gstFree,
      description: form.description.trim() || null,
    };
    try {
      onSaved(
        isNew ? await apiPost("/api/products", body) : await apiPut(`/api/products/${product.id}`, body),
      );
    } catch (err) {
      setError(err.details?.map((detail) => detail.message).join(" ") || err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title={isNew ? "Add a product" : `Edit ${product.name}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorNote message={error} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <TextField label="Name" value={form.name} onChange={set("name")} required maxLength={200} />
          <SelectField label="Category" value={form.category} onChange={set("category")}>
            {categories.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </SelectField>
          <TextField
            label="Shelf price"
            type="number"
            min="0"
            step="0.01"
            value={form.price}
            onChange={set("price")}
            required
            hint="What the customer pays, GST included"
          />
          <TextField
            label="Cost per unit"
            type="number"
            min="0"
            step="0.01"
            value={form.cost}
            onChange={set("cost")}
            hint="Ingredients and packaging"
          />
        </div>
        <label className="flex items-start gap-2 text-sm text-gray-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={form.gstFree}
            onChange={set("gstFree")}
            className="mt-0.5 rounded border-gray-300"
          />
          <span>
            GST-free
            <span className="block text-xs text-gray-500 dark:text-slate-400">
              For example unflavoured coffee beans sold to take home. Check with your accountant if unsure.
            </span>
          </span>
        </label>
        <TextAreaField
          label="Description"
          value={form.description}
          onChange={set("description")}
          maxLength={1000}
          rows={2}
        />
        {margin !== null && (
          <p className="text-sm text-gray-600 dark:text-slate-300">
            Gross margin at these figures:{" "}
            <span
              className={`font-semibold ${margin >= 65 ? "text-green-700 dark:text-green-400" : margin >= 50 ? "text-amber-700 dark:text-amber-400" : "text-red-600 dark:text-red-400"}`}
            >
              {margin}%
            </span>
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {isNew ? "Add product" : "Save changes"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
