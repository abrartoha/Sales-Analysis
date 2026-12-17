import { useMemo, useState } from "react";
import { CheckCircle2, Download, FileText, Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { apiDelete, apiPost, apiPut } from "../api/client";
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
import { exportToCSV, formatCurrency, formatDate, localToday } from "../utils/format";

const STATUS_BADGE = {
  paid: <Badge tone="green">Paid</Badge>,
  pending: <Badge tone="yellow">Awaiting payment</Badge>,
  overdue: <Badge tone="red">Overdue</Badge>,
  void: <Badge>Void</Badge>,
};

const iconButton =
  "p-1.5 rounded text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-700";

const PAGE_SIZE = 25;

export default function Invoices() {
  const { canEdit } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);

  const { data, error, refetch } = useApiData("/api/invoices", null);
  const { data: categories } = useApiData("/api/invoices/categories", []);

  const invoices = useMemo(() => data?.invoices ?? [], [data]);
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return invoices
      .filter((invoice) => status === "all" || invoice.status === status)
      .filter(
        (invoice) =>
          !term ||
          `${invoice.supplier} ${invoice.invoiceNumber} ${invoice.description}`.toLowerCase().includes(term),
      );
  }, [invoices, status, search]);
  const count = (key) => invoices.filter((invoice) => invoice.status === key).length;
  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const shownPage = Math.min(page, totalPages);
  const pageRows = visible.slice((shownPage - 1) * PAGE_SIZE, shownPage * PAGE_SIZE);

  async function run(action, message) {
    setBusy(true);
    try {
      await action();
      toast.success(message);
      setConfirm(null);
      refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  const CONFIRMATIONS = {
    pay: (invoice) => ({
      title: "Mark as paid?",
      message: `${formatCurrency(invoice.amount)} to ${invoice.supplier} will be recorded as paid today. The cost is already in your profit and loss, from the day the invoice was raised.`,
      label: "Mark as paid",
      action: () =>
        run(() => apiPost(`/api/invoices/${invoice.id}/pay`, {}), `${invoice.invoiceNumber} marked as paid.`),
    }),
    reopen: (invoice) => ({
      title: "Reopen this invoice?",
      message: "It goes back to awaiting payment. Its cost stays in your profit and loss.",
      label: "Reopen",
      action: () =>
        run(() => apiPost(`/api/invoices/${invoice.id}/reopen`), `${invoice.invoiceNumber} reopened.`),
    }),
    remove: (invoice) => ({
      title: "Delete this invoice?",
      message: `${invoice.invoiceNumber} from ${invoice.supplier} will be removed, and its cost taken out of your profit and loss.`,
      label: "Delete",
      danger: true,
      action: () => run(() => apiDelete(`/api/invoices/${invoice.id}`), `${invoice.invoiceNumber} deleted.`),
    }),
  };
  const pending = confirm && CONFIRMATIONS[confirm.kind](confirm.invoice);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Supplier Invoices"
        subtitle="Bills from suppliers. Each one counts as a cost from the day it is raised, paid or not."
      >
        <Button
          variant="secondary"
          icon={Download}
          disabled={!visible.length}
          onClick={() =>
            exportToCSV(
              visible.map((invoice) => ({
                "Invoice number": invoice.invoiceNumber,
                Supplier: invoice.supplier,
                Description: invoice.description,
                Category: invoice.categoryLabel,
                Amount: invoice.amount,
                "GST included": invoice.gstAmount,
                "Issue date": invoice.issueDate,
                "Due date": invoice.dueDate,
                Status: invoice.status,
                "Paid on": invoice.paidOn ?? "",
              })),
              `supplier-invoices_${localToday()}`,
            )
          }
        >
          Export CSV
        </Button>
        {canEdit && (
          <Button icon={Plus} onClick={() => setEditing({})}>
            Add invoice
          </Button>
        )}
      </PageHeader>

      <ErrorNote message={error} onRetry={refetch} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Awaiting payment"
          value={formatCurrency(data?.summary.pendingAmount)}
          hint={`${data?.summary.pendingCount ?? 0} invoices`}
        />
        <StatCard
          label="Overdue"
          value={formatCurrency(data?.summary.overdueAmount)}
          hint={`${data?.summary.overdueCount ?? 0} invoices`}
        />
        <StatCard label="Due in the next 7 days" value={formatCurrency(data?.summary.dueNext7Days)} />
        <StatCard label="Paid this month" value={formatCurrency(data?.summary.paidThisMonth)} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            { value: "all", label: "All", count: invoices.length },
            { value: "pending", label: "Awaiting payment", count: count("pending") },
            { value: "overdue", label: "Overdue", count: count("overdue") },
            { value: "paid", label: "Paid", count: count("paid") },
          ]}
        />
        <label className="flex items-center bg-white dark:bg-slate-800 rounded-lg px-3 py-2 border border-gray-200 dark:border-slate-700 w-full sm:w-72">
          <Search size={16} className="text-gray-500 dark:text-slate-400 mr-2 shrink-0" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Supplier or invoice number"
            aria-label="Search invoices"
            className="bg-transparent border-none outline-none text-sm flex-1 min-w-0 text-gray-800 dark:text-white"
          />
        </label>
      </div>

      <Card padded={false}>
        {!data ? (
          <Spinner label="Loading invoices" />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No invoices match"
            message={
              invoices.length
                ? "Change the filter or clear the search."
                : "Add a supplier invoice to track what you owe."
            }
          />
        ) : (
          <Table label="Supplier invoices">
            <thead>
              <tr>
                <Th>Invoice</Th>
                <Th>Supplier</Th>
                <Th>Category</Th>
                <Th>Issued</Th>
                <Th>Due</Th>
                <Th align="right">Amount</Th>
                <Th>Status</Th>
                {canEdit && <Th align="right">Actions</Th>}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((invoice) => (
                <tr key={invoice.id} className={rowClass}>
                  <Td className="font-mono text-xs font-semibold text-gray-900 dark:text-white">
                    {invoice.invoiceNumber}
                  </Td>
                  <Td>
                    <span className="text-gray-900 dark:text-white">{invoice.supplier}</span>
                    {invoice.description && (
                      <span className="block text-xs text-gray-500 dark:text-slate-400 truncate max-w-xs">
                        {invoice.description}
                      </span>
                    )}
                    {invoice.notes && (
                      <span className="block text-xs text-amber-700 dark:text-amber-400 max-w-xs">
                        {invoice.notes}
                      </span>
                    )}
                  </Td>
                  <Td>{invoice.categoryLabel}</Td>
                  <Td className="whitespace-nowrap">{formatDate(invoice.issueDate)}</Td>
                  <Td className="whitespace-nowrap">{formatDate(invoice.dueDate)}</Td>
                  <Td align="right" className="font-semibold text-gray-900 dark:text-white">
                    {formatCurrency(invoice.amount)}
                    {invoice.gstAmount > 0 && (
                      <span className="block text-xs font-normal text-gray-500 dark:text-slate-400">
                        incl. {formatCurrency(invoice.gstAmount)} GST
                      </span>
                    )}
                  </Td>
                  <Td>
                    {STATUS_BADGE[invoice.status]}
                    {invoice.paidOn && (
                      <span className="block text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                        {formatDate(invoice.paidOn)}
                      </span>
                    )}
                  </Td>
                  {canEdit && (
                    <Td align="right" className="whitespace-nowrap">
                      {invoice.status === "paid" ? (
                        <button
                          type="button"
                          title="Reopen"
                          aria-label={`Reopen ${invoice.invoiceNumber}`}
                          onClick={() => setConfirm({ kind: "reopen", invoice })}
                          className={`${iconButton} hover:text-amber-600`}
                        >
                          <RotateCcw size={15} />
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            title="Mark as paid"
                            aria-label={`Mark ${invoice.invoiceNumber} as paid`}
                            onClick={() => setConfirm({ kind: "pay", invoice })}
                            className={`${iconButton} hover:text-green-600`}
                          >
                            <CheckCircle2 size={15} />
                          </button>
                          <button
                            type="button"
                            title="Edit"
                            aria-label={`Edit ${invoice.invoiceNumber}`}
                            onClick={() => setEditing(invoice)}
                            className={`${iconButton} hover:text-blue-600`}
                          >
                            <Pencil size={15} />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        title="Delete"
                        aria-label={`Delete ${invoice.invoiceNumber}`}
                        onClick={() => setConfirm({ kind: "remove", invoice })}
                        className={`${iconButton} hover:text-red-600`}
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
        {totalPages > 1 && (
          <div className="px-5 py-3 border-t border-gray-100 dark:border-slate-700">
            <Pagination page={shownPage} totalPages={totalPages} onChange={setPage} />
          </div>
        )}
      </Card>

      {editing && (
        <InvoiceForm
          invoice={editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            toast.success(`Invoice ${saved.invoiceNumber} saved.`);
            setEditing(null);
            refetch();
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.title}
        message={pending?.message}
        confirmLabel={pending?.label}
        danger={pending?.danger}
        busy={busy}
        onConfirm={pending?.action}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}

function InvoiceForm({ invoice, categories, onClose, onSaved }) {
  const isNew = !invoice.id;
  const [form, setForm] = useState({
    supplier: invoice.supplier ?? "",
    invoiceNumber: invoice.invoiceNumber ?? "",
    description: invoice.description ?? "",
    category: invoice.category ?? "cogs",
    subcategory: invoice.subcategory ?? "food-ingredients",
    amount: invoice.amount ? String(invoice.amount) : "",
    gstIncluded: invoice.gstIncluded ?? true,
    issueDate: invoice.issueDate ?? localToday(),
    dueDate: invoice.dueDate ?? "",
    notes: invoice.notes ?? "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (key) => (event) =>
    setForm((current) => ({
      ...current,
      [key]: event.target.type === "checkbox" ? event.target.checked : event.target.value,
    }));

  const subcategories = categories.find((category) => category.key === form.category)?.subcategories ?? [];

  function changeCategory(event) {
    const next = categories.find((category) => category.key === event.target.value);
    setForm((current) => ({
      ...current,
      category: event.target.value,
      subcategory: next?.subcategories[0]?.key ?? "",
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const body = {
      supplier: form.supplier.trim(),
      invoiceNumber: form.invoiceNumber.trim() || null,
      description: form.description.trim() || null,
      category: form.category,
      subcategory: form.subcategory,
      amount: Number(form.amount),
      gstIncluded: form.gstIncluded,
      issueDate: form.issueDate || undefined,
      dueDate: form.dueDate || undefined,
      notes: form.notes.trim() || null,
    };
    try {
      onSaved(
        isNew ? await apiPost("/api/invoices", body) : await apiPut(`/api/invoices/${invoice.id}`, body),
      );
    } catch (err) {
      setError(err.details?.map((detail) => detail.message).join(" ") || err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open title={isNew ? "Add a supplier invoice" : `Edit ${invoice.invoiceNumber}`} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorNote message={error} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <TextField
            label="Supplier"
            value={form.supplier}
            onChange={set("supplier")}
            required
            maxLength={200}
          />
          <TextField
            label="Invoice number"
            value={form.invoiceNumber}
            onChange={set("invoiceNumber")}
            maxLength={40}
            hint="Leave blank to have one assigned"
          />
          <SelectField label="Expense category" value={form.category} onChange={changeCategory}>
            {categories.map((category) => (
              <option key={category.key} value={category.key}>
                {category.label}
              </option>
            ))}
          </SelectField>
          <SelectField label="Type" value={form.subcategory} onChange={set("subcategory")}>
            {subcategories.map((subcategory) => (
              <option key={subcategory.key} value={subcategory.key}>
                {subcategory.label}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Amount"
            type="number"
            min="0.01"
            step="0.01"
            value={form.amount}
            onChange={set("amount")}
            required
          />
          <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-slate-300 sm:mt-6">
            <input
              type="checkbox"
              checked={form.gstIncluded}
              onChange={set("gstIncluded")}
              className="rounded border-gray-300"
            />
            Amount includes GST
          </label>
          <TextField label="Issue date" type="date" value={form.issueDate} onChange={set("issueDate")} />
          <TextField
            label="Due date"
            type="date"
            value={form.dueDate}
            onChange={set("dueDate")}
            min={form.issueDate}
            hint="Defaults to 14 days after the issue date"
          />
        </div>
        <TextField
          label="Description"
          value={form.description}
          onChange={set("description")}
          maxLength={500}
        />
        <TextAreaField label="Notes" value={form.notes} onChange={set("notes")} maxLength={1000} rows={2} />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {isNew ? "Add invoice" : "Save changes"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
