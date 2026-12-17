import { useEffect, useMemo, useState } from "react";
import { Minus, Plus, Receipt, RotateCcw, Search, Trash2 } from "lucide-react";
import { apiGet, apiPost } from "../api/client";
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorNote,
  Modal,
  PageHeader,
  Pagination,
  PeriodSelect,
  SelectField,
  Spinner,
  Table,
  Td,
  TextField,
  Th,
  inputClass,
  rowClass,
} from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useApiData } from "../hooks/useApiData";
import { formatCurrency, formatDateTime, formatNumber } from "../utils/format";

const PAGE_SIZE = 25;
const selectClass =
  "rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-gray-700 dark:text-white";

/** Wait until the user stops typing before a value is used in a request. */
function useDebounced(value, delayMs = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export default function Orders() {
  const { canEdit } = useAuth();
  const [period, setPeriod] = useState("today");
  const [branchId, setBranchId] = useState("");
  const [channel, setChannel] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [openOrderId, setOpenOrderId] = useState(null);
  const [creating, setCreating] = useState(false);

  const debouncedSearch = useDebounced(search);
  const { data: meta } = useApiData("/api/orders/meta", { channels: [], paymentMethods: [] });
  const { data: branchList } = useApiData("/api/branches", { branches: [] });

  const url = useMemo(() => {
    const params = new URLSearchParams({ period, page: String(page), pageSize: String(PAGE_SIZE) });
    if (branchId) params.set("branchId", branchId);
    if (channel) params.set("channel", channel);
    if (status) params.set("status", status);
    if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
    return `/api/orders?${params}`;
  }, [period, branchId, channel, status, debouncedSearch, page]);
  const { data, loading, error, refetch } = useApiData(url, null);

  // Any change of filter starts again from the first page.
  const filter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };
  const channelLabel = (key) => meta.channels.find((entry) => entry.key === key)?.label ?? key;
  const paymentLabel = (key) => meta.paymentMethods.find((entry) => entry.key === key)?.label ?? key;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orders"
        subtitle="Every sale across your branches, from the tills, delivery platforms and manual entry"
      >
        {canEdit && (
          <Button icon={Plus} onClick={() => setCreating(true)}>
            Record a sale
          </Button>
        )}
      </PageHeader>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center bg-white dark:bg-slate-800 rounded-lg px-3 py-2 border border-gray-200 dark:border-slate-700 w-full sm:w-72">
          <Search size={16} className="text-gray-500 dark:text-slate-400 mr-2 shrink-0" />
          <input
            type="search"
            value={search}
            onChange={(event) => filter(setSearch)(event.target.value)}
            placeholder="Order number, customer or promo code"
            aria-label="Search orders"
            className="bg-transparent border-none outline-none text-sm flex-1 min-w-0 text-gray-800 dark:text-white"
          />
        </label>
        <PeriodSelect value={period} onChange={filter(setPeriod)} />
        <select
          value={branchId}
          onChange={(event) => filter(setBranchId)(event.target.value)}
          aria-label="Branch"
          className={selectClass}
        >
          <option value="">All branches</option>
          {branchList.branches.map((branch) => (
            <option key={branch.id} value={branch.id}>
              {branch.name}
            </option>
          ))}
        </select>
        <select
          value={channel}
          onChange={(event) => filter(setChannel)(event.target.value)}
          aria-label="Channel"
          className={selectClass}
        >
          <option value="">All channels</option>
          {meta.channels.map((entry) => (
            <option key={entry.key} value={entry.key}>
              {entry.label}
            </option>
          ))}
        </select>
        <select
          value={status}
          onChange={(event) => filter(setStatus)(event.target.value)}
          aria-label="Status"
          className={selectClass}
        >
          <option value="">Any status</option>
          <option value="completed">Completed</option>
          <option value="refunded">Refunded</option>
        </select>
      </div>

      <ErrorNote message={error} onRetry={refetch} />

      <Card padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-gray-200 dark:border-slate-700 text-sm">
          <p className="text-gray-600 dark:text-slate-300">
            <span className="font-semibold text-gray-900 dark:text-white">{formatNumber(data?.total)}</span>{" "}
            orders ·{" "}
            <span className="font-semibold text-gray-900 dark:text-white">
              {formatCurrency(data?.revenue)}
            </span>{" "}
            completed sales
          </p>
          {loading && <span className="text-xs text-gray-500 dark:text-slate-400">Updating…</span>}
        </div>

        {!data ? (
          <Spinner label="Loading orders" />
        ) : data.orders.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="No orders match"
            message="Try a longer period or clear the filters."
          />
        ) : (
          <Table label="Orders">
            <thead>
              <tr>
                <Th>Order</Th>
                <Th>Time</Th>
                <Th>Branch</Th>
                <Th>Channel</Th>
                <Th>Customer</Th>
                <Th align="right">Items</Th>
                <Th align="right">Total</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {data.orders.map((order) => (
                <tr
                  key={order.id}
                  className={`${rowClass} cursor-pointer`}
                  onClick={() => setOpenOrderId(order.id)}
                >
                  <Td>
                    <button
                      type="button"
                      className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      onClick={() => setOpenOrderId(order.id)}
                    >
                      {order.orderNumber}
                    </button>
                    {order.promoCode && (
                      <Badge tone="purple" className="ml-2">
                        {order.promoCode}
                      </Badge>
                    )}
                  </Td>
                  <Td className="whitespace-nowrap">{formatDateTime(order.orderedAt)}</Td>
                  <Td>{order.branch}</Td>
                  <Td>
                    {channelLabel(order.channel)}
                    <span className="block text-xs text-gray-500 dark:text-slate-400">
                      {paymentLabel(order.paymentMethod)}
                    </span>
                  </Td>
                  <Td>
                    {order.customerName ?? <span className="text-gray-500 dark:text-slate-400">Walk-in</span>}
                  </Td>
                  <Td align="right">{order.itemCount}</Td>
                  <Td align="right" className="font-semibold text-gray-900 dark:text-white">
                    {formatCurrency(order.total)}
                  </Td>
                  <Td>
                    {order.status === "refunded" ? (
                      <Badge tone="red">Refunded</Badge>
                    ) : (
                      <Badge tone="green">Completed</Badge>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {data && data.totalPages > 1 && (
          <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-700">
            <Pagination page={data.page} totalPages={data.totalPages} onChange={setPage} />
          </div>
        )}
      </Card>

      <OrderDetail
        orderId={openOrderId}
        canEdit={canEdit}
        channelLabel={channelLabel}
        paymentLabel={paymentLabel}
        onClose={() => setOpenOrderId(null)}
        onChanged={refetch}
      />
      {creating && (
        <NewOrderModal
          meta={meta}
          branches={branchList.branches}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            setPeriod("today");
            setPage(1);
            refetch();
          }}
        />
      )}
    </div>
  );
}

function OrderDetail({ orderId, canEdit, channelLabel, paymentLabel, onClose, onChanged }) {
  const toast = useToast();
  const { data: order, error, refetch } = useApiData(orderId ? `/api/orders/${orderId}` : null, null);
  const [confirming, setConfirming] = useState(false);
  const [refunding, setRefunding] = useState(false);
  const current = order?.id === orderId ? order : null;

  async function refund() {
    setRefunding(true);
    try {
      await apiPost(`/api/orders/${orderId}/refund`);
      toast.success(`Order ${current.orderNumber} refunded.`);
      setConfirming(false);
      refetch();
      onChanged();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRefunding(false);
    }
  }

  return (
    <>
      <Modal
        open={Boolean(orderId) && !confirming}
        title={current ? `Order ${current.orderNumber}` : "Order"}
        onClose={onClose}
        footer={
          current?.status === "completed" && canEdit ? (
            <Button variant="danger" icon={RotateCcw} onClick={() => setConfirming(true)}>
              Refund order
            </Button>
          ) : null
        }
      >
        <ErrorNote message={error} />
        {!current && !error && <Spinner label="Loading order" />}
        {current && (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3">
              <Detail
                label="Placed"
                value={formatDateTime(current.orderedAt, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              />
              <Detail
                label="Status"
                value={
                  current.status === "refunded" ? (
                    <Badge tone="red">Refunded</Badge>
                  ) : (
                    <Badge tone="green">Completed</Badge>
                  )
                }
              />
              <Detail label="Branch" value={current.branch} />
              <Detail
                label="Channel"
                value={`${channelLabel(current.channel)} · ${paymentLabel(current.paymentMethod)}`}
              />
              <Detail label="Customer" value={current.customerName ?? "Walk-in"} />
              <Detail
                label="Recorded by"
                value={
                  { pos: "Point of sale", manual: "Entered by hand", import: "CSV import" }[current.source] ??
                  current.source
                }
              />
            </dl>

            <table className="w-full">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-gray-600 dark:text-slate-400 border-b border-gray-200 dark:border-slate-700">
                  <th className="text-left font-medium py-2">Item</th>
                  <th className="text-right font-medium py-2">Qty</th>
                  <th className="text-right font-medium py-2">Price</th>
                  <th className="text-right font-medium py-2">Total</th>
                </tr>
              </thead>
              <tbody>
                {current.items.map((item) => (
                  <tr key={item.name} className="border-b border-gray-100 dark:border-slate-700">
                    <td className="py-2 text-gray-900 dark:text-white">{item.name}</td>
                    <td className="py-2 text-right tabular-nums">{item.quantity}</td>
                    <td className="py-2 text-right tabular-nums">{formatCurrency(item.unitPrice)}</td>
                    <td className="py-2 text-right tabular-nums">{formatCurrency(item.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <dl className="space-y-1 ml-auto max-w-xs">
              <TotalLine label="Subtotal" value={current.subtotal} />
              {current.discountTotal > 0 && (
                <TotalLine
                  label={`Discount${current.promoCode ? ` (${current.promoCode})` : ""}`}
                  value={-current.discountTotal}
                />
              )}
              {current.surchargeTotal > 0 && (
                <TotalLine label="Weekend / public holiday surcharge" value={current.surchargeTotal} />
              )}
              <TotalLine label="Total" value={current.total} strong />
              <TotalLine label="Includes GST of" value={current.gstTotal} muted />
            </dl>
            {current.notes && <p className="text-gray-600 dark:text-slate-300 italic">“{current.notes}”</p>}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirming}
        title="Refund this order?"
        message={
          current
            ? `${formatCurrency(current.total)} will be taken out of today's sales and the ledger, and removed from the customer's history. This cannot be undone.`
            : ""
        }
        confirmLabel="Refund"
        danger
        busy={refunding}
        onConfirm={refund}
        onCancel={() => setConfirming(false)}
      />
    </>
  );
}

function Detail({ label, value }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-gray-600 dark:text-slate-400">{label}</dt>
      <dd className="text-gray-900 dark:text-white mt-0.5">{value}</dd>
    </div>
  );
}

function TotalLine({ label, value, strong = false, muted = false }) {
  return (
    <div
      className={`flex justify-between gap-6 ${strong ? "font-bold text-gray-900 dark:text-white text-base pt-1 border-t border-gray-200 dark:border-slate-700" : muted ? "text-xs text-gray-500 dark:text-slate-400" : "text-gray-600 dark:text-slate-300"}`}
    >
      <dt>{label}</dt>
      <dd className="tabular-nums">{formatCurrency(value)}</dd>
    </div>
  );
}

/**
 * Record a sale by hand. Only the products and quantities are sent: the
 * server prices the order, applies any surcharge or promo code and works out
 * the GST, so the figures shown here are an estimate until it is saved.
 */
function NewOrderModal({ meta, branches, onClose, onCreated }) {
  const toast = useToast();
  const { data: catalogue } = useApiData("/api/products", { products: [] });
  const [branchId, setBranchId] = useState(branches[0]?.id ?? "");
  const [channel, setChannel] = useState("in-store");
  const [paymentMethod, setPaymentMethod] = useState("card");
  const [promoCode, setPromoCode] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState({});
  const [productSearch, setProductSearch] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [customer, setCustomer] = useState(null);
  const [matches, setMatches] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const debouncedCustomer = useDebounced(customerSearch);
  useEffect(() => {
    if (customer || debouncedCustomer.trim().length < 2) {
      setMatches([]);
      return undefined;
    }
    let cancelled = false;
    apiGet(`/api/customers?search=${encodeURIComponent(debouncedCustomer.trim())}`)
      .then((rows) => !cancelled && setMatches(rows.slice(0, 6)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [debouncedCustomer, customer]);

  const visible = catalogue.products.filter((product) =>
    product.name.toLowerCase().includes(productSearch.toLowerCase()),
  );
  const chosen = catalogue.products.filter((product) => lines[product.id]);
  const subtotal = chosen.reduce((sum, product) => sum + product.price * lines[product.id], 0);

  const setQuantity = (productId, quantity) =>
    setLines((current) => {
      const next = { ...current };
      if (quantity <= 0) delete next[productId];
      else next[productId] = Math.min(quantity, 500);
      return next;
    });

  async function handleSubmit(event) {
    event.preventDefault();
    if (!chosen.length) {
      setError("Add at least one item.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const order = await apiPost("/api/orders", {
        branchId,
        channel,
        paymentMethod,
        customerId: customer?.id ?? null,
        promoCode: promoCode.trim() || null,
        notes: notes.trim() || null,
        items: chosen.map((product) => ({ productId: product.id, quantity: lines[product.id] })),
      });
      toast.success(`Sale recorded: ${order.orderNumber}, ${formatCurrency(order.total)}.`);
      onCreated();
    } catch (err) {
      setError(err.details?.[0]?.message ?? err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title="Record a sale" onClose={onClose} size="lg">
      <form onSubmit={handleSubmit} className="space-y-5">
        <ErrorNote message={error} />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <SelectField
            label="Branch"
            value={branchId}
            onChange={(event) => setBranchId(event.target.value)}
            required
          >
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </SelectField>
          <SelectField label="Channel" value={channel} onChange={(event) => setChannel(event.target.value)}>
            {meta.channels.map((entry) => (
              <option key={entry.key} value={entry.key}>
                {entry.label}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Payment"
            value={paymentMethod}
            onChange={(event) => setPaymentMethod(event.target.value)}
          >
            {meta.paymentMethods.map((entry) => (
              <option key={entry.key} value={entry.key}>
                {entry.label}
              </option>
            ))}
          </SelectField>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <p className="text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">Menu</p>
            <input
              type="search"
              value={productSearch}
              onChange={(event) => setProductSearch(event.target.value)}
              placeholder="Find a product"
              aria-label="Find a product"
              className={inputClass}
            />
            <ul className="mt-2 max-h-64 overflow-y-auto border border-gray-200 dark:border-slate-700 rounded-lg divide-y divide-gray-100 dark:divide-slate-700">
              {visible.map((product) => (
                <li key={product.id}>
                  <button
                    type="button"
                    onClick={() => setQuantity(product.id, (lines[product.id] ?? 0) + 1)}
                    className="w-full flex items-center justify-between gap-3 px-3 py-2 text-sm text-left hover:bg-gray-50 dark:hover:bg-slate-700"
                  >
                    <span className="min-w-0">
                      <span className="block text-gray-900 dark:text-white truncate">{product.name}</span>
                      <span className="block text-xs text-gray-500 dark:text-slate-400">
                        {product.category}
                      </span>
                    </span>
                    <span className="tabular-nums text-gray-700 dark:text-slate-300">
                      {formatCurrency(product.price)}
                    </span>
                  </button>
                </li>
              ))}
              {!visible.length && (
                <li className="px-3 py-4 text-sm text-gray-500 dark:text-slate-400 text-center">
                  No products match.
                </li>
              )}
            </ul>
          </div>

          <div>
            <p className="text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">This order</p>
            {chosen.length === 0 ? (
              <p className="text-sm text-gray-500 dark:text-slate-400 border border-dashed border-gray-300 dark:border-slate-600 rounded-lg p-6 text-center">
                Pick items from the menu.
              </p>
            ) : (
              <ul className="border border-gray-200 dark:border-slate-700 rounded-lg divide-y divide-gray-100 dark:divide-slate-700">
                {chosen.map((product) => (
                  <li key={product.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <span className="flex-1 min-w-0 truncate text-gray-900 dark:text-white">
                      {product.name}
                    </span>
                    <button
                      type="button"
                      aria-label={`One fewer ${product.name}`}
                      onClick={() => setQuantity(product.id, lines[product.id] - 1)}
                      className="p-1 rounded hover:bg-gray-100 dark:hover:bg-slate-700"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-6 text-center tabular-nums">{lines[product.id]}</span>
                    <button
                      type="button"
                      aria-label={`One more ${product.name}`}
                      onClick={() => setQuantity(product.id, lines[product.id] + 1)}
                      className="p-1 rounded hover:bg-gray-100 dark:hover:bg-slate-700"
                    >
                      <Plus size={14} />
                    </button>
                    <span className="w-16 text-right tabular-nums">
                      {formatCurrency(product.price * lines[product.id])}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${product.name}`}
                      onClick={() => setQuantity(product.id, 0)}
                      className="p-1 rounded text-gray-500 dark:text-slate-400 hover:text-red-500"
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="flex justify-between text-sm font-semibold text-gray-900 dark:text-white mt-3">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatCurrency(subtotal)}</span>
            </p>
            <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">
              Promo discounts and weekend or public holiday surcharges are applied when the sale is saved.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="relative">
            <TextField
              label="Loyalty member (optional)"
              value={customer ? customer.name : customerSearch}
              onChange={(event) => {
                setCustomer(null);
                setCustomerSearch(event.target.value);
              }}
              placeholder="Search by name or email"
              autoComplete="off"
            />
            {matches.length > 0 && (
              <ul className="absolute z-10 left-0 right-0 mt-1 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                {matches.map((match) => (
                  <li key={match.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomer(match);
                        setMatches([]);
                      }}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-slate-700"
                    >
                      <span className="text-gray-900 dark:text-white">{match.name}</span>
                      <span className="block text-xs text-gray-500 dark:text-slate-400">{match.email}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <TextField
            label="Promo code (optional)"
            value={promoCode}
            onChange={(event) => setPromoCode(event.target.value.toUpperCase())}
            maxLength={40}
            autoComplete="off"
          />
        </div>
        <TextField
          label="Note (optional)"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={300}
        />

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving} disabled={!chosen.length || !branchId}>
            Save sale
          </Button>
        </div>
      </form>
    </Modal>
  );
}
