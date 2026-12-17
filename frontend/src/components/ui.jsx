/**
 * Shared interface building blocks: cards, buttons, form fields, dialogs and
 * the small states (loading, empty, error) every page needs.
 */
import { useEffect, useId, useRef } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Loader2,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { classNames, formatChange } from "../utils/format";
import { PERIOD_OPTIONS } from "./periods";

/* ───────────────────────────── Layout ───────────────────────────── */

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{title}</h1>
        {subtitle && <p className="text-sm text-gray-600 dark:text-slate-400 mt-0.5">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Card({ title, subtitle, action, children, className, padded = true }) {
  return (
    <section
      className={classNames(
        "bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700",
        padded && "p-5 sm:p-6",
        className,
      )}
    >
      {(title || action) && (
        <div
          className={classNames(
            "flex items-start justify-between gap-3 mb-4",
            !padded && "px-5 sm:px-6 pt-5",
          )}
        >
          <div className="min-w-0">
            {title && <h2 className="text-lg font-bold text-gray-900 dark:text-white">{title}</h2>}
            {subtitle && <p className="text-xs text-gray-600 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/* ───────────────────────────── Buttons and badges ───────────────────────────── */

const BUTTON_VARIANTS = {
  primary: "bg-blue-600 text-white hover:bg-blue-700 disabled:bg-blue-400",
  secondary:
    "bg-white dark:bg-slate-800 text-gray-700 dark:text-slate-200 border border-gray-300 dark:border-slate-600 hover:bg-gray-50 dark:hover:bg-slate-700",
  danger: "bg-red-600 text-white hover:bg-red-700 disabled:bg-red-400",
  ghost: "text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-700",
};

export function Button({
  variant = "primary",
  size = "md",
  icon: Icon,
  loading = false,
  className,
  children,
  ...props
}) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || loading}
      className={classNames(
        "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1",
        "disabled:cursor-not-allowed disabled:opacity-70",
        size === "sm" ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm",
        BUTTON_VARIANTS[variant],
        className,
      )}
    >
      {loading ? <Loader2 size={16} className="animate-spin" /> : Icon ? <Icon size={16} /> : null}
      {children}
    </button>
  );
}

const BADGE_TONES = {
  gray: "bg-gray-100 text-gray-700 dark:bg-slate-700 dark:text-slate-300",
  green: "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300",
  yellow: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300",
  red: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  blue: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300",
  purple: "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300",
};

export function Badge({ tone = "gray", children, className }) {
  return (
    <span
      className={classNames(
        "inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap",
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* ───────────────────────────── Figures ───────────────────────────── */

/**
 * A headline number with its change against the comparison period.
 * `goodWhen` says which direction is good news: costs falling is green.
 */
export function StatCard({
  label,
  value,
  change,
  changeSuffix = "%",
  comparison,
  hint,
  icon: Icon,
  goodWhen = "up",
}) {
  const hasChange = change !== null && change !== undefined && !Number.isNaN(change);
  const good = hasChange && (goodWhen === "up" ? change >= 0 : change <= 0);
  return (
    <div className="bg-white dark:bg-slate-800 p-4 rounded-xl shadow-sm border border-gray-200 dark:border-slate-700">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <p className="text-xs text-gray-600 dark:text-slate-400 uppercase font-medium tracking-wide">
          {label}
        </p>
        {Icon && (
          <span className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400">
            <Icon size={14} />
          </span>
        )}
      </div>
      <p className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white tabular-nums">{value}</p>
      {hasChange ? (
        <p
          className={classNames(
            "text-xs mt-1 font-semibold flex items-center gap-1",
            good ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400",
          )}
        >
          {change >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
          {formatChange(change, changeSuffix)}
          {comparison && <span className="font-normal text-gray-500 dark:text-slate-400">{comparison}</span>}
        </p>
      ) : (
        hint && <p className="text-xs mt-1 text-gray-500 dark:text-slate-400">{hint}</p>
      )}
    </div>
  );
}

/** A small coloured arrow and percentage for use inside tables. */
export function Trend({ value }) {
  if (value === null || value === undefined)
    return <span className="text-xs text-gray-500 dark:text-slate-400">new</span>;
  const tone =
    value > 0
      ? "text-green-700 dark:text-green-400"
      : value < 0
        ? "text-red-600 dark:text-red-400"
        : "text-gray-600 dark:text-slate-400";
  return (
    <span className={classNames("text-xs font-semibold tabular-nums", tone)}>{formatChange(value)}</span>
  );
}

/* ───────────────────────────── States ───────────────────────────── */

export function Spinner({ label = "Loading" }) {
  return (
    <div
      className="flex items-center justify-center gap-2 py-12 text-sm text-gray-600 dark:text-slate-400"
      role="status"
    >
      <Loader2 size={18} className="animate-spin" />
      {label}…
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, message, children }) {
  return (
    <div className="text-center py-12 px-4">
      <Icon size={32} className="mx-auto text-gray-300 dark:text-slate-600 mb-3" />
      <p className="text-sm font-semibold text-gray-700 dark:text-slate-200">{title}</p>
      {message && (
        <p className="text-sm text-gray-600 dark:text-slate-400 mt-1 max-w-md mx-auto">{message}</p>
      )}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

export function ErrorNote({ message, onRetry }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 p-3 rounded-lg text-sm bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300"
    >
      <AlertCircle size={16} className="mt-0.5 shrink-0" />
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="font-semibold underline underline-offset-2 shrink-0"
        >
          Try again
        </button>
      )}
    </div>
  );
}

/* ───────────────────────────── Form fields ───────────────────────────── */

export const inputClass =
  "w-full rounded-lg border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm " +
  "text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent " +
  "disabled:bg-gray-100 dark:disabled:bg-slate-800 disabled:text-gray-500";

/** A labelled form control. The child receives the generated id. */
export function Field({ label, hint, error, required, children }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-gray-700 dark:text-slate-300 mb-1">
        {label}
        {required && <span className="text-red-600 dark:text-red-400"> *</span>}
      </label>
      {children(id)}
      {error ? (
        <p className="text-xs text-red-600 dark:text-red-400 mt-1">{error}</p>
      ) : (
        hint && <p className="text-xs text-gray-500 dark:text-slate-400 mt-1">{hint}</p>
      )}
    </div>
  );
}

export function TextField({ label, hint, error, required, className, ...props }) {
  return (
    <Field label={label} hint={hint} error={error} required={required}>
      {(id) => <input id={id} required={required} {...props} className={classNames(inputClass, className)} />}
    </Field>
  );
}

export function SelectField({ label, hint, error, required, children, className, ...props }) {
  return (
    <Field label={label} hint={hint} error={error} required={required}>
      {(id) => (
        <select id={id} required={required} {...props} className={classNames(inputClass, className)}>
          {children}
        </select>
      )}
    </Field>
  );
}

export function TextAreaField({ label, hint, error, required, className, rows = 3, ...props }) {
  return (
    <Field label={label} hint={hint} error={error} required={required}>
      {(id) => (
        <textarea
          id={id}
          rows={rows}
          required={required}
          {...props}
          className={classNames(inputClass, className)}
        />
      )}
    </Field>
  );
}

/** A row of mutually exclusive options, for filters. */
export function SegmentedControl({ value, onChange, options, label }) {
  return (
    <div
      className="inline-flex bg-gray-100 dark:bg-slate-700 rounded-lg p-1 overflow-x-auto max-w-full"
      role="group"
      aria-label={label}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={classNames(
            "px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap",
            value === option.value
              ? "bg-white dark:bg-slate-600 text-gray-900 dark:text-white shadow-sm"
              : "text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white",
          )}
        >
          {option.label}
          {option.count !== undefined && (
            <span className="ml-1.5 font-normal text-gray-600 dark:text-slate-300">{option.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/** Reporting period picker. Periods are resolved by the server in the cafe's own time zone. */
export function PeriodSelect({ value, onChange, options = PERIOD_OPTIONS, label = "Period" }) {
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label={label}
      className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-gray-700 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

export function Pagination({ page, totalPages, onChange }) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-end gap-2 text-sm text-gray-600 dark:text-slate-300">
      <Button
        variant="secondary"
        size="sm"
        icon={ChevronLeft}
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      >
        Previous
      </Button>
      <span className="tabular-nums">
        Page {page} of {totalPages}
      </span>
      <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Next <ChevronRight size={16} />
      </Button>
    </div>
  );
}

/* ───────────────────────────── Tables ───────────────────────────── */

/** A named, focusable region, so a wide table can be scrolled sideways from the keyboard. */
export const scrollRegionClass =
  "overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500";

export function Table({ children, label = "Table" }) {
  return (
    <div className={scrollRegionClass} role="region" aria-label={label} tabIndex={0}>
      <table className="w-full text-sm">{children}</table>
    </div>
  );
}

export function Th({ children, align = "left", className }) {
  return (
    <th
      scope="col"
      className={classNames(
        "py-3 px-4 font-medium text-xs uppercase tracking-wide text-gray-600 dark:text-slate-300 bg-gray-50 dark:bg-slate-700/60 whitespace-nowrap",
        align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({ children, align = "left", className, ...props }) {
  return (
    <td
      {...props}
      className={classNames(
        "py-3 px-4 text-gray-700 dark:text-slate-300",
        align === "right" ? "text-right tabular-nums" : align === "center" ? "text-center" : "text-left",
        className,
      )}
    >
      {children}
    </td>
  );
}

export const rowClass =
  "border-t border-gray-100 dark:border-slate-700 hover:bg-gray-50 dark:hover:bg-slate-700/40";

/* ───────────────────────────── Dialogs ───────────────────────────── */

const MODAL_SIZES = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl" };

/**
 * A modal dialog. Closes on Escape and on a click outside, moves focus into
 * itself when it opens and returns it to where it was when it closes.
 */
export function Modal({ open, title, onClose, children, footer, size = "md" }) {
  const panelRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    const focusable = panelRef.current?.querySelector("input, select, textarea, button:not([data-close])");
    (focusable ?? panelRef.current)?.focus();

    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 overflow-y-auto">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={classNames(
          "relative w-full bg-white dark:bg-slate-800 rounded-xl shadow-2xl border border-gray-200 dark:border-slate-700 my-8",
          MODAL_SIZES[size],
        )}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-gray-200 dark:border-slate-700">
          <h2 id={titleId} className="text-lg font-bold text-gray-900 dark:text-white">
            {title}
          </h2>
          <button
            type="button"
            data-close
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-700"
          >
            <X size={18} />
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && (
          <div className="flex flex-wrap justify-end gap-2 px-5 py-4 border-t border-gray-200 dark:border-slate-700">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onCancel}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm text-gray-600 dark:text-slate-300">{message}</p>
    </Modal>
  );
}
