import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  DollarSign,
  Eye,
  EyeOff,
  Plus,
  Send,
  Star,
  Trash2,
} from "lucide-react";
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
  SegmentedControl,
  SelectField,
  Spinner,
  StatCard,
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
import { addDays, startOfWeek, weekDays } from "../utils/dates";
import {
  classNames,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatShortDate,
  localToday,
} from "../utils/format";

const BREAK_OPTIONS = [0, 10, 15, 20, 30, 45, 60];
const NEW_SHIFT = { staffId: "", startTime: "07:00", endTime: "15:00", breakMinutes: 30, note: "" };

/** How a note from staff about a day is shown in the grid. */
const AVAILABILITY_STYLES = {
  leave: "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300",
  "leave-requested": "bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  unavailable: "bg-gray-100 text-gray-600 dark:bg-slate-700 dark:text-slate-300",
  preferred: "bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  "extra-shifts": "bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300",
};
/** Rostering someone on one of these days deserves a second look. */
const CONFLICTS = new Set(["leave", "leave-requested", "unavailable"]);

const dayColumn = (index) =>
  index === 5
    ? "bg-blue-50/60 dark:bg-blue-900/10"
    : index === 6
      ? "bg-purple-50/60 dark:bg-purple-900/10"
      : "";

function weekLabel(monday, thisMonday) {
  if (monday === thisMonday) return "This week";
  if (monday === addDays(thisMonday, 7)) return "Next week";
  if (monday === addDays(thisMonday, -7)) return "Last week";
  return `Week of ${formatShortDate(monday)}`;
}

export default function Roster() {
  const { canEdit } = useAuth();
  const toast = useToast();
  const thisMonday = startOfWeek(localToday());
  const [monday, setMonday] = useState(thisMonday);
  const [chosenBranch, setChosenBranch] = useState(null);
  const [shiftForm, setShiftForm] = useState(null); // null | { mode, date, shiftId?, ...fields }
  const [confirming, setConfirming] = useState(null); // null | "publish" | "send" | "unpublish"
  const [busy, setBusy] = useState(false);
  const [noteDraft, setNoteDraft] = useState(null);

  const { data: meta } = useApiData("/api/staff/roles", { branches: [] });
  const { data: staff } = useApiData("/api/staff", []);
  const { data: email } = useApiData("/api/email/status", { configured: false });
  const branch = chosenBranch ?? meta.branches[0] ?? null;

  const {
    data: week,
    error,
    refetch,
  } = useApiData(
    branch ? `/api/roster/current?monday=${monday}&branch=${encodeURIComponent(branch)}` : null,
    null,
  );

  // While another week or branch loads, the previous one stays on screen; do not act on it.
  const current = week && week.weekStartDate === monday && week.branch === branch ? week : null;
  const roster = current?.exists ? current.roster : null;
  const paySummary = current?.paySummary ?? null;
  const dates = useMemo(() => weekDays(monday), [monday]);
  const availability = current?.availability ?? {};
  const holidays = current?.holidays ?? {};

  const shifts = useMemo(() => roster?.shifts ?? [], [roster]);
  const shiftAt = useMemo(
    () => new Map(shifts.map((shift) => [`${shift.staffId}|${shift.date}`, shift])),
    [shifts],
  );

  // The branch's own team, then anyone else who has a shift on this roster (cover from another branch, former staff).
  const rows = useMemo(() => {
    const team = staff.filter((member) => member.branch === branch);
    const listed = new Set(team.map((member) => member.id));
    const others = new Map();
    for (const shift of shifts) {
      if (listed.has(shift.staffId) || others.has(shift.staffId)) continue;
      const member = staff.find((entry) => entry.id === shift.staffId);
      others.set(
        shift.staffId,
        member ?? { id: shift.staffId, name: shift.staffName, role: "former staff", former: true },
      );
    }
    return [...team, ...others.values()];
  }, [staff, shifts, branch]);

  const changedSinceSent =
    roster?.status === "sent" && roster.sentAt && roster.updatedAt && roster.updatedAt > roster.sentAt;

  /** Run a change, report the outcome and reload the week. */
  async function run(action, { success, onDone } = {}) {
    setBusy(true);
    try {
      const result = await action();
      if (success) toast.success(typeof success === "function" ? success(result) : success);
      onDone?.(result);
      refetch();
      return result;
    } catch (err) {
      toast.error(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  const createRoster = (copyFrom) =>
    run(() => apiPost("/api/roster", { weekStartDate: monday, branch, ...(copyFrom ? { copyFrom } : {}) }), {
      success: (result) =>
        copyFrom
          ? `Copied ${result.roster.shifts.length} shift${result.roster.shifts.length === 1 ? "" : "s"} from last week.`
          : "Roster started.",
    });

  const confirmAction = {
    publish: {
      title: "Publish this roster?",
      message: "Everyone rostered will be able to see their shifts in the staff portal straight away.",
      label: "Publish",
      perform: () => apiPost(`/api/roster/${roster.id}/publish`, {}),
    },
    send: {
      title: roster?.status === "sent" ? "Email the roster again?" : "Email the roster to staff?",
      message:
        "Each person rostered this week receives an email listing their own shifts. The roster is published if it is not already.",
      label: "Send emails",
      perform: () => apiPost(`/api/roster/${roster.id}/send`, {}),
    },
    unpublish: {
      title: "Take this roster back to draft?",
      message: "Staff will no longer see it in their portal until you publish it again.",
      label: "Back to draft",
      perform: () => apiPost(`/api/roster/${roster.id}/unpublish`, {}),
    },
  }[confirming];

  async function saveNote() {
    if (noteDraft === null || !roster || noteDraft === (roster.note ?? "")) {
      setNoteDraft(null);
      return;
    }
    await run(() => apiPut(`/api/roster/${roster.id}`, { note: noteDraft }), { success: "Note saved." });
    setNoteDraft(null);
  }

  function openNewShift(member, date) {
    setShiftForm({ mode: "add", date, ...NEW_SHIFT, staffId: member?.id ?? "" });
  }

  function openShift(shift) {
    setShiftForm({
      mode: "edit",
      date: shift.date,
      shiftId: shift.id,
      staffId: shift.staffId,
      staffName: shift.staffName,
      startTime: shift.startTime,
      endTime: shift.endTime,
      breakMinutes: shift.breakMinutes ?? 0,
      note: shift.note ?? "",
    });
  }

  async function saveShift(event) {
    event.preventDefault();
    const { mode, shiftId, date, staffId, startTime, endTime, breakMinutes, note } = shiftForm;
    const result = await run(
      () =>
        mode === "edit"
          ? apiPut(`/api/roster/${roster.id}/shifts/${shiftId}`, { startTime, endTime, breakMinutes, note })
          : apiPost(`/api/roster/${roster.id}/shifts`, {
              staffId,
              date,
              startTime,
              endTime,
              breakMinutes,
              note,
            }),
      { success: mode === "edit" ? "Shift updated." : "Shift added." },
    );
    if (!result) return;
    for (const warning of result.warnings ?? []) toast.error(warning);
    setShiftForm(null);
  }

  async function removeShift() {
    const result = await run(() => apiDelete(`/api/roster/${roster.id}/shifts/${shiftForm.shiftId}`), {
      success: "Shift removed.",
    });
    if (result) setShiftForm(null);
  }

  const formNote = shiftForm?.staffId ? availability[shiftForm.staffId]?.[shiftForm.date] : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roster"
        subtitle="Plan each branch's week, see what it costs, and share it with the team."
      >
        {meta.branches.length > 1 && (
          <SegmentedControl
            label="Branch"
            value={branch}
            onChange={setChosenBranch}
            options={meta.branches.map((code) => ({ value: code, label: code }))}
          />
        )}
      </PageHeader>

      <div className="flex items-center justify-between bg-white dark:bg-slate-800 rounded-xl border border-gray-200 dark:border-slate-700 px-2 py-2">
        <Button
          variant="ghost"
          icon={ChevronLeft}
          onClick={() => setMonday(addDays(monday, -7))}
          aria-label="Previous week"
        />
        <div className="text-center">
          <p className="font-semibold text-gray-900 dark:text-white">{weekLabel(monday, thisMonday)}</p>
          <p className="text-xs text-gray-600 dark:text-slate-400">
            {formatShortDate(monday)} – {formatDate(dates[6])}
            {monday !== thisMonday && (
              <button
                type="button"
                onClick={() => setMonday(thisMonday)}
                className="ml-2 text-blue-600 dark:text-blue-400 hover:underline"
              >
                Back to this week
              </button>
            )}
          </p>
        </div>
        <Button
          variant="ghost"
          icon={ChevronRight}
          onClick={() => setMonday(addDays(monday, 7))}
          aria-label="Next week"
        />
      </div>

      {error ? (
        <ErrorNote message={error} onRetry={refetch} />
      ) : !branch ? (
        <EmptyState
          icon={CalendarDays}
          title="No branches yet"
          message="Add a branch before building a roster."
        />
      ) : !current ? (
        <Spinner label="Loading roster" />
      ) : !roster ? (
        <Card>
          <EmptyState
            icon={CalendarDays}
            title={`No roster for ${branch} this week`}
            message={
              current.canCopyPreviousWeek
                ? "Start from last week's shifts and adjust, or begin with an empty week."
                : "Start an empty roster and add shifts day by day."
            }
          >
            {canEdit && (
              <div className="flex flex-wrap justify-center gap-2">
                {current.canCopyPreviousWeek && (
                  <Button icon={Copy} loading={busy} onClick={() => createRoster("previous-week")}>
                    Copy last week
                  </Button>
                )}
                <Button
                  variant={current.canCopyPreviousWeek ? "secondary" : "primary"}
                  icon={Plus}
                  disabled={busy}
                  onClick={() => createRoster()}
                >
                  Start empty roster
                </Button>
              </div>
            )}
          </EmptyState>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <StatCard label="Shifts" value={paySummary.totalShifts} icon={CalendarDays} />
            <StatCard label="Hours" value={`${paySummary.totalHours}h`} icon={Clock} />
            <StatCard
              label="Ordinary pay"
              value={formatCurrency(paySummary.totalOrdinaryPay)}
              icon={DollarSign}
            />
            <StatCard label="Penalty pay" value={formatCurrency(paySummary.totalPenaltyPay)} icon={Star} />
            <StatCard
              label="Gross wages"
              value={formatCurrency(paySummary.totalGross)}
              icon={DollarSign}
              hint="Before super"
            />
          </div>

          <StatusBanner
            roster={roster}
            changedSinceSent={changedSinceSent}
            canEdit={canEdit}
            emailConfigured={email.configured}
            hasShifts={shifts.length > 0}
            onAction={setConfirming}
          />

          <Card padded={false} className="overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[920px]">
              <thead>
                <tr className="text-xs text-gray-600 dark:text-slate-400">
                  <th className="text-left py-3 px-4 font-medium w-44">Team</th>
                  {dates.map((date, index) => (
                    <th
                      key={date}
                      className={classNames("py-3 px-2 text-center font-medium", dayColumn(index))}
                    >
                      <div>{formatDate(date, { weekday: "short" })}</div>
                      <div className="font-normal">{formatShortDate(date)}</div>
                      {holidays[date] && (
                        <div
                          className="font-medium text-red-600 dark:text-red-400 truncate"
                          title={holidays[date]}
                        >
                          {holidays[date]}
                        </div>
                      )}
                    </th>
                  ))}
                  <th className="py-3 px-3 text-right font-medium">Hours</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((member) => {
                  const line = paySummary.byStaff.find((entry) => entry.staffId === member.id);
                  return (
                    <tr key={member.id} className="border-t border-gray-100 dark:border-slate-700/60">
                      <td className="py-2 px-4 align-top">
                        <p className="font-medium text-gray-900 dark:text-white text-xs">{member.name}</p>
                        <p className="text-xs text-gray-500 dark:text-slate-400 capitalize">
                          {member.role.replace("-", " ")}
                          {!member.former && member.branch !== branch && ` · ${member.branch}`}
                        </p>
                        {member.baseHourlyRate !== undefined && (
                          <p className="text-xs text-gray-500 dark:text-slate-400">
                            {formatCurrency(member.baseHourlyRate)}/hr · {member.employmentType}
                          </p>
                        )}
                      </td>
                      {dates.map((date, index) => (
                        <td
                          key={date}
                          className={classNames("p-1 align-top min-w-[108px]", dayColumn(index))}
                        >
                          <DayCell
                            shift={shiftAt.get(`${member.id}|${date}`)}
                            note={availability[member.id]?.[date]}
                            canEdit={canEdit && !member.former}
                            label={`${member.name}, ${formatDate(date, { weekday: "long", day: "numeric", month: "long" })}`}
                            onAdd={() => openNewShift(member, date)}
                            onOpen={openShift}
                          />
                        </td>
                      ))}
                      <td className="py-2 px-3 text-right align-top font-semibold text-gray-900 dark:text-white tabular-nums">
                        {line ? (
                          `${line.hours}h`
                        ) : (
                          <span className="font-normal text-gray-300 dark:text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-sm text-gray-500 dark:text-slate-400">
                      Nobody is assigned to {branch} yet. Add staff on the Staff page.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Card>

          <Card
            title="Note to staff"
            subtitle="Shown with the roster in the portal and included in the email."
          >
            <textarea
              rows={2}
              maxLength={400}
              disabled={!canEdit}
              value={noteDraft ?? roster.note ?? ""}
              onChange={(event) => setNoteDraft(event.target.value)}
              onBlur={saveNote}
              placeholder="e.g. Please arrive ten minutes early on Monday for the team briefing."
              className={classNames(inputClass, "resize-none")}
              aria-label="Note to staff"
            />
          </Card>

          {paySummary.byStaff.length > 0 && (
            <Card
              title="Wages by person"
              subtitle="Award rates with weekend and public holiday penalties."
              padded={false}
            >
              <Table label="Pay by team member">
                <thead>
                  <tr>
                    <Th>Name</Th>
                    <Th>Employment</Th>
                    <Th align="right">Shifts</Th>
                    <Th align="right">Hours</Th>
                    <Th align="right">Base rate</Th>
                    <Th align="right">Gross pay</Th>
                  </tr>
                </thead>
                <tbody>
                  {paySummary.byStaff.map((line) => (
                    <tr key={line.staffId} className={rowClass}>
                      <Td className="font-medium text-gray-900 dark:text-white">{line.name}</Td>
                      <Td className="capitalize">{line.employmentType}</Td>
                      <Td align="right">{line.shifts}</Td>
                      <Td align="right">{line.hours}h</Td>
                      <Td align="right">{formatCurrency(line.baseHourlyRate)}/hr</Td>
                      <Td align="right" className="font-semibold text-gray-900 dark:text-white">
                        {formatCurrency(line.grossPay)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          )}
        </>
      )}

      <Modal
        open={Boolean(shiftForm)}
        size="sm"
        title={shiftForm?.mode === "edit" ? "Edit shift" : "Add shift"}
        onClose={() => setShiftForm(null)}
      >
        {shiftForm && (
          <form onSubmit={saveShift} className="space-y-4">
            <p className="text-sm text-gray-600 dark:text-slate-400 -mt-1">
              {formatDate(shiftForm.date, { weekday: "long", day: "numeric", month: "long" })} · {branch}
            </p>
            {shiftForm.mode === "edit" ? (
              <TextField label="Staff member" value={shiftForm.staffName} disabled readOnly />
            ) : (
              <SelectField
                label="Staff member"
                required
                value={shiftForm.staffId}
                onChange={(event) => setShiftForm({ ...shiftForm, staffId: event.target.value })}
              >
                <option value="">Select staff…</option>
                {[...staff]
                  .sort(
                    (a, b) =>
                      Number(b.branch === branch) - Number(a.branch === branch) ||
                      a.name.localeCompare(b.name),
                  )
                  .map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name} ({member.role.replace("-", " ")}
                      {member.branch !== branch ? `, ${member.branch}` : ""})
                    </option>
                  ))}
              </SelectField>
            )}
            {formNote && (
              <p
                className={classNames(
                  "flex items-center gap-2 text-xs rounded-lg px-3 py-2",
                  AVAILABILITY_STYLES[formNote.kind],
                )}
              >
                {CONFLICTS.has(formNote.kind) && <AlertTriangle size={14} className="shrink-0" />}
                {formNote.label} on this day.
              </p>
            )}
            <div className="grid grid-cols-2 gap-4">
              <TextField
                label="Start"
                type="time"
                required
                value={shiftForm.startTime}
                onChange={(event) => setShiftForm({ ...shiftForm, startTime: event.target.value })}
              />
              <TextField
                label="Finish"
                type="time"
                required
                value={shiftForm.endTime}
                onChange={(event) => setShiftForm({ ...shiftForm, endTime: event.target.value })}
              />
            </div>
            <SelectField
              label="Unpaid break"
              value={shiftForm.breakMinutes}
              onChange={(event) => setShiftForm({ ...shiftForm, breakMinutes: Number(event.target.value) })}
            >
              {[...new Set([...BREAK_OPTIONS, shiftForm.breakMinutes])]
                .sort((a, b) => a - b)
                .map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {minutes === 0 ? "No break" : `${minutes} minutes`}
                  </option>
                ))}
            </SelectField>
            <TextField
              label="Note"
              maxLength={200}
              value={shiftForm.note}
              onChange={(event) => setShiftForm({ ...shiftForm, note: event.target.value })}
              placeholder="e.g. Opening, covering for leave"
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              {shiftForm.mode === "edit" ? (
                <Button
                  variant="ghost"
                  icon={Trash2}
                  className="text-red-600 dark:text-red-400"
                  disabled={busy}
                  onClick={removeShift}
                >
                  Remove
                </Button>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setShiftForm(null)}>
                  Cancel
                </Button>
                <Button type="submit" loading={busy}>
                  {shiftForm.mode === "edit" ? "Save changes" : "Add shift"}
                </Button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirming)}
        title={confirmAction?.title}
        message={confirmAction?.message}
        confirmLabel={confirmAction?.label}
        busy={busy}
        onCancel={() => setConfirming(null)}
        onConfirm={async () => {
          await run(confirmAction.perform, { success: (result) => result.message });
          setConfirming(null);
        }}
      />
    </div>
  );
}

/** Where the roster stands, and the actions that move it on. */
function StatusBanner({ roster, changedSinceSent, canEdit, emailConfigured, hasShifts, onAction }) {
  const draft = roster.status === "draft";
  const emailButton = (label, variant = "secondary") => (
    <Button
      size="sm"
      variant={variant}
      icon={Send}
      disabled={!emailConfigured || !hasShifts}
      title={emailConfigured ? undefined : "Add EMAIL_USER and EMAIL_PASS to backend/.env to send email."}
      onClick={() => onAction("send")}
    >
      {label}
    </Button>
  );

  return (
    <div
      className={classNames(
        "flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border",
        draft || changedSinceSent
          ? "bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-700"
          : "bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-700",
      )}
    >
      <div className="flex-1 min-w-0">
        <p className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
          {draft ? (
            <>
              <Badge tone="yellow">Draft</Badge> Only managers can see this roster
            </>
          ) : roster.status === "sent" ? (
            <>
              <Badge tone="green">Published</Badge> Emailed to staff {formatDateTime(roster.sentAt)}
            </>
          ) : (
            <>
              <Badge tone="green">Published</Badge> Staff can see it in their portal
            </>
          )}
        </p>
        <p className="text-xs text-gray-600 dark:text-slate-400 mt-1">
          {draft
            ? "Publish it when it is ready. Emailing it is optional."
            : changedSinceSent
              ? "It has changed since it was emailed. The portal already shows the changes."
              : "Changes you make from here show in the portal straight away."}
          {!emailConfigured && " Email is not set up on this server."}
        </p>
      </div>
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          {draft ? (
            <>
              <Button size="sm" icon={Eye} disabled={!hasShifts} onClick={() => onAction("publish")}>
                Publish
              </Button>
              {emailButton("Publish and email")}
            </>
          ) : (
            <>
              {emailButton(
                roster.status === "sent" ? "Email again" : "Email to staff",
                changedSinceSent ? "primary" : "secondary",
              )}
              <Button size="sm" variant="ghost" icon={EyeOff} onClick={() => onAction("unpublish")}>
                Back to draft
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** One person's day: their shift, or room to add one, with anything they have said about that day. */
function DayCell({ shift, note, canEdit, label, onAdd, onOpen }) {
  const hint = note && (
    <span
      className={classNames(
        "block text-[10px] leading-tight rounded px-1 py-0.5 mt-1 truncate",
        AVAILABILITY_STYLES[note.kind],
      )}
      title={note.label}
    >
      {note.label}
    </span>
  );

  if (shift) {
    const conflict = note && CONFLICTS.has(note.kind);
    return (
      <button
        type="button"
        disabled={!canEdit}
        onClick={() => onOpen(shift)}
        className={classNames(
          "w-full text-left rounded-lg border p-1.5 bg-white dark:bg-slate-800 shadow-sm transition-colors",
          conflict ? "border-amber-400 dark:border-amber-500" : "border-gray-200 dark:border-slate-600",
          canEdit && "hover:border-blue-400 dark:hover:border-blue-400",
        )}
      >
        {/* Who and when come first for a screen reader; the cell's own text follows. */}
        <span className="sr-only">{label}, </span>
        <span className="flex items-center justify-between gap-1">
          <span className="text-xs font-semibold text-gray-900 dark:text-white tabular-nums">
            {shift.startTime}–{shift.endTime}
          </span>
          {conflict && (
            <>
              <AlertTriangle size={12} className="text-amber-500 shrink-0" aria-hidden="true" />
              <span className="sr-only">Availability conflict.</span>
            </>
          )}
        </span>
        <span className="flex items-center gap-1.5 mt-0.5 text-xs text-gray-600 dark:text-slate-400">
          {shift.pay ? `${shift.pay.hoursWorked}h` : ""}
          {shift.pay && shift.pay.multiplier !== 1 && (
            <span
              className="px-1.5 rounded-full bg-purple-100 text-purple-700 dark:bg-purple-900/50 dark:text-purple-300 font-medium"
              title={shift.pay.penaltyLabel}
            >
              {shift.pay.multiplier}×
            </span>
          )}
        </span>
        {shift.isPublicHoliday && (
          <span className="block text-[10px] text-red-600 dark:text-red-400 font-medium truncate">
            {shift.holidayName}
          </span>
        )}
        {shift.note && (
          <span className="block text-[10px] text-gray-500 dark:text-slate-400 italic truncate">
            {shift.note}
          </span>
        )}
        {conflict && hint}
        {canEdit && <span className="sr-only">. Edit shift</span>}
      </button>
    );
  }

  if (!canEdit) return hint || null;
  return (
    <button
      type="button"
      onClick={onAdd}
      className="w-full min-h-12 border-2 border-dashed border-gray-200 dark:border-slate-700 rounded-lg text-gray-500 dark:text-slate-400 hover:border-blue-400 hover:text-blue-500 transition-colors flex flex-col items-center justify-center px-1 py-1"
    >
      <Plus size={14} aria-hidden="true" />
      <span className="sr-only">Add shift: {label}. </span>
      {hint}
    </button>
  );
}
