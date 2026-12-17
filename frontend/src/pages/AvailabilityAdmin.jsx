import { useMemo, useState } from "react";
import { CalendarCheck, CalendarDays, Check, ChevronLeft, ChevronRight, Mail, Minus, X } from "lucide-react";
import { apiDelete, apiPatch, apiPost } from "../api/client";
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
import { addDays, startOfWeek } from "../utils/dates";
import {
  classNames,
  formatDate,
  formatDateTime,
  formatRange,
  formatShortDate,
  localToday,
} from "../utils/format";

const REASONS = {
  "annual-leave": "Annual leave",
  "sick-leave": "Sick leave",
  personal: "Personal",
  other: "Other",
};
const STATUS_TONES = { pending: "yellow", approved: "green", rejected: "red", cancelled: "gray" };
const STATUS_LABELS = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Declined",
  cancelled: "Withdrawn",
};

export default function AvailabilityAdmin() {
  const [tab, setTab] = useState("submissions");
  const submissions = useApiData("/api/availability/submissions", []);
  const pending = submissions.data.filter((entry) => entry.status === "pending").length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Availability"
        subtitle="Leave requests and offers to work, and each week's availability from the team."
      >
        <SegmentedControl
          label="View"
          value={tab}
          onChange={setTab}
          options={[
            { value: "submissions", label: "Leave and offers", count: pending || undefined },
            { value: "weekly", label: "Weekly availability" },
          ]}
        />
      </PageHeader>
      {tab === "submissions" ? <Submissions {...submissions} /> : <WeeklyAvailability />}
    </div>
  );
}

/* ───────────────────────────── Leave requests and offers ───────────────────────────── */

function Submissions({ data, loading, error, refetch }) {
  const { canEdit } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState("pending");
  const [type, setType] = useState("all");
  const [staffId, setStaffId] = useState("all");
  const [reviewing, setReviewing] = useState(null);

  const people = useMemo(
    () =>
      [...new Map(data.map((entry) => [entry.staffId, entry.staffName]))].sort((a, b) =>
        a[1].localeCompare(b[1]),
      ),
    [data],
  );
  const counts = useMemo(() => {
    const result = { all: data.length };
    for (const entry of data) result[entry.status] = (result[entry.status] ?? 0) + 1;
    return result;
  }, [data]);
  const filtered = data.filter(
    (entry) =>
      (status === "all" || entry.status === status) &&
      (type === "all" || entry.type === type) &&
      (staffId === "all" || entry.staffId === staffId),
  );

  async function review(entry, decision) {
    setReviewing(entry.id);
    try {
      await apiPatch(`/api/availability/submissions/${entry.id}`, { status: decision });
      toast.success(`${entry.staffName}'s request ${decision === "approved" ? "approved" : "declined"}.`);
      refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setReviewing(null);
    }
  }

  if (error) return <ErrorNote message={error} onRetry={refetch} />;
  if (loading && !data.length) return <Spinner label="Loading submissions" />;

  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center gap-3 p-4 border-b border-gray-200 dark:border-slate-700">
        <SegmentedControl
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            { value: "pending", label: "Pending", count: counts.pending ?? 0 },
            { value: "approved", label: "Approved", count: counts.approved ?? 0 },
            { value: "rejected", label: "Declined", count: counts.rejected ?? 0 },
            { value: "all", label: "All", count: counts.all },
          ]}
        />
        <div className="flex flex-wrap gap-2 ml-auto">
          <select
            value={type}
            onChange={(event) => setType(event.target.value)}
            aria-label="Type"
            className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm text-gray-700 dark:text-white"
          >
            <option value="all">Leave and offers</option>
            <option value="unavailable">Leave only</option>
            <option value="available">Offers to work only</option>
          </select>
          <select
            value={staffId}
            onChange={(event) => setStaffId(event.target.value)}
            aria-label="Staff member"
            className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-sm text-gray-700 dark:text-white"
          >
            <option value="all">Everyone</option>
            {people.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title={data.length ? "Nothing matches these filters" : "No submissions yet"}
          message={
            status === "pending" && data.length
              ? "Every request has been reviewed."
              : "Staff ask for leave and offer extra shifts from the staff portal."
          }
        />
      ) : (
        <Table label="Leave requests and offers">
          <thead>
            <tr>
              <Th>Staff member</Th>
              <Th>Request</Th>
              <Th>Dates</Th>
              <Th>Details</Th>
              <Th>Submitted</Th>
              <Th>Status</Th>
              {canEdit && <Th align="right">Decision</Th>}
            </tr>
          </thead>
          <tbody>
            {filtered.map((entry) => (
              <tr key={entry.id} className={rowClass}>
                <Td className="font-medium text-gray-900 dark:text-white">{entry.staffName}</Td>
                <Td>
                  {entry.type === "unavailable" ? (
                    <Badge tone="red">Leave</Badge>
                  ) : (
                    <Badge tone="green">Can work extra</Badge>
                  )}
                </Td>
                <Td className="whitespace-nowrap">
                  {formatRange({ from: entry.dateFrom, to: entry.dateTo })}
                </Td>
                <Td>
                  {entry.type === "unavailable" && <span>{REASONS[entry.reason] ?? "No reason given"}</span>}
                  {entry.notes && (
                    <p
                      className="text-xs text-gray-600 dark:text-slate-400 max-w-xs truncate"
                      title={entry.notes}
                    >
                      {entry.notes}
                    </p>
                  )}
                </Td>
                <Td className="text-xs whitespace-nowrap">{formatDateTime(entry.submittedAt)}</Td>
                <Td>
                  <Badge tone={STATUS_TONES[entry.status]}>
                    {STATUS_LABELS[entry.status] ?? entry.status}
                  </Badge>
                </Td>
                {canEdit && (
                  <Td align="right">
                    {entry.status === "cancelled" ? (
                      <span className="text-gray-300 dark:text-slate-600">—</span>
                    ) : (
                      <div className="flex justify-end gap-2">
                        {entry.status !== "approved" && (
                          <Button
                            size="sm"
                            variant={entry.status === "pending" ? "primary" : "secondary"}
                            loading={reviewing === entry.id}
                            onClick={() => review(entry, "approved")}
                          >
                            Approve
                          </Button>
                        )}
                        {entry.status !== "rejected" && (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={reviewing === entry.id}
                            onClick={() => review(entry, "rejected")}
                          >
                            Decline
                          </Button>
                        )}
                      </div>
                    )}
                  </Td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}

/* ───────────────────────────── Weekly availability ───────────────────────────── */

function WeeklyAvailability() {
  const { canEdit } = useAuth();
  const toast = useToast();
  const nextMonday = addDays(startOfWeek(localToday()), 7);
  const [week, setWeek] = useState(null); // null: let the server pick the latest week asked about
  const [asking, setAsking] = useState(false);
  const [withdrawing, setWithdrawing] = useState(null);
  const [busy, setBusy] = useState(false);

  const { data, error, refetch } = useApiData(
    `/api/availability/requests${week ? `?week=${week}` : ""}`,
    null,
  );
  const { data: meta } = useApiData("/api/staff/roles", { branches: [] });

  async function withdraw() {
    setBusy(true);
    try {
      await apiDelete(`/api/availability/requests/${withdrawing.id}`);
      toast.success(`Request to ${withdrawing.staffName} withdrawn.`);
      setWithdrawing(null);
      refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorNote message={error} onRetry={refetch} />;
  if (!data) return <Spinner label="Loading availability" />;

  const shown = data.week;
  const { summary, requests, days } = data;

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 px-2 py-2">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            icon={ChevronLeft}
            onClick={() => setWeek(addDays(shown, -7))}
            aria-label="Previous week"
          />
          <div className="text-center min-w-48">
            <p className="font-semibold text-gray-900 dark:text-white">Week of {formatShortDate(shown)}</p>
            <p className="text-xs text-gray-600 dark:text-slate-400">
              {formatShortDate(shown)} – {formatDate(data.weekEndDate)}
            </p>
          </div>
          <Button
            variant="ghost"
            icon={ChevronRight}
            onClick={() => setWeek(addDays(shown, 7))}
            aria-label="Next week"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 px-2">
          {summary.asked > 0 && (
            <p className="text-sm text-gray-600 dark:text-slate-300">
              <span className="font-semibold text-gray-900 dark:text-white">
                {summary.responded} of {summary.asked}
              </span>{" "}
              have answered
            </p>
          )}
          {canEdit && (
            <Button icon={Mail} onClick={() => setAsking(true)}>
              Request availability
            </Button>
          )}
        </div>
      </div>

      <Card padded={false} className="overflow-x-auto">
        {requests.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="Nobody has been asked about this week"
            message="Ask the team which days they can work, then build the roster around their answers."
          />
        ) : (
          <table className="w-full text-sm min-w-[860px]">
            <thead>
              <tr className="text-xs text-gray-600 dark:text-slate-400">
                <th className="text-left py-3 px-4 font-medium">Team</th>
                {days.map((day, index) => (
                  <th key={day} className="py-3 px-2 text-center font-medium">
                    <div>{day.slice(0, 3)}</div>
                    <div className="font-normal">{formatShortDate(addDays(shown, index))}</div>
                  </th>
                ))}
                <th className="py-3 px-4 text-right font-medium">Answered</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr key={request.id} className="border-t border-gray-100 dark:border-slate-700/60">
                  <td className="py-2 px-4">
                    <p className="font-medium text-gray-900 dark:text-white text-xs">{request.staffName}</p>
                    <p className="text-xs text-gray-500 dark:text-slate-400 capitalize">
                      {request.role?.replace("-", " ")} · {request.branch}
                    </p>
                  </td>
                  {days.map((day) => (
                    <td key={day} className="p-1 text-center">
                      <DayAnswer
                        answer={request.availability?.[day]}
                        answered={request.status === "submitted"}
                      />
                    </td>
                  ))}
                  <td className="py-2 px-4 text-right whitespace-nowrap">
                    {request.status === "submitted" ? (
                      <span className="text-xs text-gray-600 dark:text-slate-400">
                        {formatDateTime(request.submittedAt)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-2">
                        <Badge tone={data.open ? "yellow" : "gray"}>
                          {data.open ? "Waiting" : "No answer"}
                        </Badge>
                        {canEdit && data.open && (
                          <button
                            type="button"
                            onClick={() => setWithdrawing(request)}
                            className="text-xs text-gray-500 dark:text-slate-400 hover:text-red-600"
                            aria-label={`Withdraw the request to ${request.staffName}`}
                          >
                            Withdraw
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {data.weeks.length > 1 && (
        <p className="text-xs text-gray-600 dark:text-slate-400">
          Other weeks asked about:{" "}
          {data.weeks
            .filter((entry) => entry.week !== shown)
            .slice(0, 6)
            .map((entry, index) => (
              <span key={entry.week}>
                {index > 0 && ", "}
                <button
                  type="button"
                  className="text-blue-600 dark:text-blue-400 hover:underline"
                  onClick={() => setWeek(entry.week)}
                >
                  {formatShortDate(entry.week)}
                </button>{" "}
                ({entry.responded}/{entry.asked})
              </span>
            ))}
        </p>
      )}

      <RequestDialog
        open={asking}
        defaultWeek={shown > localToday() ? shown : nextMonday}
        branches={meta.branches}
        onClose={() => setAsking(false)}
        onSent={(result) => {
          setAsking(false);
          setWeek(result.week);
          refetch();
        }}
      />

      <ConfirmDialog
        open={Boolean(withdrawing)}
        title="Withdraw this request?"
        message={`${withdrawing?.staffName} will no longer be asked for their availability for this week.`}
        confirmLabel="Withdraw"
        danger
        busy={busy}
        onCancel={() => setWithdrawing(null)}
        onConfirm={withdraw}
      />
    </>
  );
}

function DayAnswer({ answer, answered }) {
  if (!answered || !answer) {
    return (
      <span className="inline-flex items-center justify-center w-full h-10 rounded-lg bg-gray-50 dark:bg-slate-700/40 text-gray-300 dark:text-slate-600">
        <Minus size={14} aria-label="No answer" />
      </span>
    );
  }
  return (
    <span
      title={answer.notes ?? undefined}
      className={classNames(
        "inline-flex flex-col items-center justify-center w-full min-h-10 rounded-lg px-1 py-1 text-[11px] leading-tight",
        answer.available
          ? "bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300"
          : "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300",
      )}
    >
      {answer.available ? (
        <Check size={13} aria-label="Available" />
      ) : (
        <X size={13} aria-label="Not available" />
      )}
      {answer.available && answer.preferredStart && answer.preferredEnd && (
        <span className="tabular-nums">
          {answer.preferredStart}–{answer.preferredEnd}
        </span>
      )}
      {answer.notes && <span className="max-w-full truncate italic opacity-80">{answer.notes}</span>}
    </span>
  );
}

function RequestDialog({ open, defaultWeek, branches, onClose, onSent }) {
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [sending, setSending] = useState(false);
  const values = form ?? { week: defaultWeek, branch: "", message: "" };
  const { data: email } = useApiData(open ? "/api/email/status" : null, { configured: false });

  async function submit(event) {
    event.preventDefault();
    setSending(true);
    try {
      const result = await apiPost("/api/availability/request", {
        weekStartDate: values.week,
        ...(values.branch ? { branch: values.branch } : {}),
        message: values.message,
      });
      toast.success(result.message);
      setForm(null);
      onSent(result);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal open={open} size="sm" title="Request availability" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-gray-600 dark:text-slate-300">
          Each person is asked which days they can work that week. They answer from the staff portal
          {email.configured
            ? ", or from a personal link in the email they are sent."
            : ". Email is not set up, so no email is sent."}
        </p>
        <TextField
          label="Week"
          type="date"
          required
          min={addDays(startOfWeek(localToday()), 7)}
          value={values.week}
          onChange={(event) => setForm({ ...values, week: event.target.value })}
          hint={`Monday ${formatShortDate(startOfWeek(values.week || defaultWeek))} to Sunday ${formatShortDate(
            addDays(startOfWeek(values.week || defaultWeek), 6),
          )}`}
        />
        <SelectField
          label="Who to ask"
          value={values.branch}
          onChange={(event) => setForm({ ...values, branch: event.target.value })}
        >
          <option value="">Everyone</option>
          {branches.map((code) => (
            <option key={code} value={code}>
              {code} only
            </option>
          ))}
        </SelectField>
        <TextAreaField
          label="Message"
          rows={2}
          maxLength={500}
          value={values.message}
          onChange={(event) => setForm({ ...values, message: event.target.value })}
          placeholder="e.g. Please answer by Friday 5 pm."
        />
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" icon={Mail} loading={sending}>
            Send request
          </Button>
        </div>
      </form>
    </Modal>
  );
}
