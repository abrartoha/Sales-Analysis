/**
 * Weekly rosters, one per branch.
 *
 *   GET    /api/roster?branch=                  recent rosters
 *   GET    /api/roster/current?monday=&branch=  the roster for a week, with pay and availability
 *   POST   /api/roster                          start a roster, empty or copied from the week before
 *   GET    /api/roster/:id
 *   PUT    /api/roster/:id                      the note to staff
 *   POST   /api/roster/:id/shifts
 *   PUT    /api/roster/:id/shifts/:shiftId
 *   DELETE /api/roster/:id/shifts/:shiftId
 *   POST   /api/roster/:id/publish              make it visible in the staff portal
 *   POST   /api/roster/:id/unpublish            take it back to a draft
 *   POST   /api/roster/:id/send                 publish and email each person their shifts
 */
import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { dateString, idParams, timeString, uuid, validate } from "../middleware/validate.js";
import { sendRosterEmails } from "../services/rosterMailer.js";
import {
  availabilityForWeek,
  copyShifts,
  mapRoster,
  mapShift,
  paySummary,
  shiftsOf,
  staffIndex,
  withPay,
} from "../services/rosterService.js";
import { addDays, eachDay, startOfWeek, today } from "../utils/dates.js";
import { isPublicHoliday } from "../utils/holidays.js";
import { badRequest, conflict, notFound, serviceUnavailable } from "../utils/httpError.js";
import { isEmailConfigured } from "../utils/mailer.js";

const router = Router();
router.use(requireAuth);

const branchCode = z.string().trim().min(1).max(100);
const note = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const weekQuery = z.object({ monday: dateString.optional(), branch: branchCode.optional() });
const listQuery = z.object({ branch: branchCode.optional() });

const newRoster = z.object({
  weekStartDate: dateString,
  branch: branchCode.optional(),
  copyFrom: z.enum(["previous-week"]).optional(),
});

const rosterPatch = z.object({ note: note(400).optional() });

const shiftTimes = {
  startTime: timeString,
  endTime: timeString,
  breakMinutes: z.number().int().min(0).max(240).default(0),
  note: note(200),
};
const newShift = z.object({ staffId: uuid, date: dateString, ...shiftTimes });
const shiftPatch = z.object({
  startTime: timeString.optional(),
  endTime: timeString.optional(),
  breakMinutes: z.number().int().min(0).max(240).optional(),
  note: note(200).optional(),
});
const shiftParams = z.object({ id: uuid, shiftId: uuid });

const minutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

function assertWorkable({ startTime, endTime, breakMinutes }) {
  const length = minutes(endTime) - minutes(startTime);
  if (length <= 0) throw badRequest("The shift must end after it starts.");
  if (breakMinutes >= length) throw badRequest("The break cannot be as long as the shift.");
}

async function resolveBranch(requested) {
  const { rows } = await query("SELECT code FROM branches WHERE active ORDER BY name");
  const codes = rows.map((row) => row.code);
  if (requested === undefined) {
    if (!codes.length) throw badRequest("Add a branch before building a roster.");
    return codes[0];
  }
  if (!codes.includes(requested)) throw badRequest("branch is not one of your active branches.");
  return requested;
}

async function loadRoster(id) {
  const { rows } = await query("SELECT * FROM rosters WHERE id = $1", [id]);
  if (!rows.length) throw notFound("Roster not found.");
  return rows[0];
}

/** A roster with its shifts priced, and the week's wage bill. */
async function describe(row) {
  const [shifts, staff] = await Promise.all([shiftsOf(row.id), staffIndex()]);
  return {
    roster: { ...mapRoster(row), shifts: withPay(shifts, staff) },
    paySummary: paySummary(shifts, staff),
  };
}

/** Any edit to a roster's shifts counts as a change to the roster. */
const touch = (db, rosterId) => db.query("UPDATE rosters SET updated_at = NOW() WHERE id = $1", [rosterId]);

/** Things the manager should know about a shift that are not reasons to refuse it. */
async function shiftWarnings(staffId, date) {
  const { rows } = await query(
    `SELECT status FROM availability_submissions
     WHERE staff_id = $1 AND type = 'unavailable' AND status IN ('approved', 'pending')
       AND date_from <= $2 AND date_to >= $2
     ORDER BY status LIMIT 1`,
    [staffId, date],
  );
  if (!rows.length) return [];
  return [
    rows[0].status === "approved"
      ? "This person has approved leave on that day."
      : "This person has asked for leave on that day.",
  ];
}

/** A person cannot be in two places at once, even across branches. */
async function assertNoClash(db, { staffId, date, startTime, endTime, exceptShiftId = null }) {
  const { rows } = await db.query(
    `SELECT r.branch FROM roster_shifts rs JOIN rosters r ON r.id = rs.roster_id
     WHERE rs.staff_id = $1 AND rs.date = $2 AND rs.start_time < $4 AND rs.end_time > $3
       AND ($5::uuid IS NULL OR rs.id <> $5)
     LIMIT 1`,
    [staffId, date, startTime, endTime, exceptShiftId],
  );
  if (rows.length) {
    throw conflict(`This overlaps a shift they already have that day (${rows[0].branch}).`);
  }
}

/* ───────────────────────────── ROSTERS ───────────────────────────── */

router.get("/", validate({ query: listQuery }), async (req, res) => {
  const { branch } = req.valid.query;
  const { rows } = await query(
    `SELECT r.*, COUNT(rs.id)::int AS shift_count, COUNT(DISTINCT rs.staff_id)::int AS staff_count
     FROM rosters r LEFT JOIN roster_shifts rs ON rs.roster_id = r.id
     WHERE $1::text IS NULL OR r.branch = $1
     GROUP BY r.id
     ORDER BY r.week_start_date DESC, r.branch
     LIMIT 30`,
    [branch ?? null],
  );
  res.json(
    rows.map((row) => ({ ...mapRoster(row), shiftCount: row.shift_count, staffCount: row.staff_count })),
  );
});

router.get("/current", validate({ query: weekQuery }), async (req, res) => {
  const monday = startOfWeek(req.valid.query.monday ?? today());
  const branch = await resolveBranch(req.valid.query.branch);

  const [current, previous, availability] = await Promise.all([
    query("SELECT * FROM rosters WHERE week_start_date = $1 AND branch = $2", [monday, branch]),
    query(
      `SELECT EXISTS (
         SELECT 1 FROM rosters r JOIN roster_shifts rs ON rs.roster_id = r.id
         WHERE r.week_start_date = $1 AND r.branch = $2
       ) AS has_shifts`,
      [addDays(monday, -7), branch],
    ),
    availabilityForWeek(monday),
  ]);

  const holidays = {};
  for (const date of eachDay(monday, addDays(monday, 6))) {
    const holiday = isPublicHoliday(date);
    if (holiday.isHoliday) holidays[date] = holiday.name;
  }
  const week = { weekStartDate: monday, weekEndDate: addDays(monday, 6), branch, availability, holidays };
  if (!current.rows.length) {
    res.json({ exists: false, ...week, canCopyPreviousWeek: previous.rows[0].has_shifts });
    return;
  }
  res.json({ exists: true, ...week, ...(await describe(current.rows[0])) });
});

router.post("/", validate({ body: newRoster }), async (req, res) => {
  const body = req.valid.body;
  const monday = startOfWeek(body.weekStartDate);
  const branch = await resolveBranch(body.branch);

  const created = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO rosters (week_start_date, week_end_date, branch, status) VALUES ($1, $2, $3, 'draft')
       ON CONFLICT (week_start_date, branch) DO NOTHING RETURNING *`,
      [monday, addDays(monday, 6), branch],
    );
    if (!rows.length) throw conflict("A roster for this branch and week already exists.");

    if (body.copyFrom === "previous-week") {
      const source = await client.query("SELECT * FROM rosters WHERE week_start_date = $1 AND branch = $2", [
        addDays(monday, -7),
        branch,
      ]);
      if (!source.rows.length) throw badRequest("There is no roster for the week before to copy.");
      await copyShifts(client, source.rows[0], rows[0]);
    }
    return rows[0];
  });

  res.status(201).json(await describe(created));
});

router.get("/:id", validate({ params: idParams }), async (req, res) => {
  res.json(await describe(await loadRoster(req.valid.params.id)));
});

router.put("/:id", validate({ params: idParams, body: rosterPatch }), async (req, res) => {
  const { id } = req.valid.params;
  const { note: text } = req.valid.body;
  if (text === undefined) {
    res.json(await describe(await loadRoster(id)));
    return;
  }
  // The note is part of what staff are sent, so changing it counts as a change to the roster.
  const { rows } = await query(
    "UPDATE rosters SET note = $2 WHERE id = $1 AND note IS DISTINCT FROM $2 RETURNING *",
    [id, text],
  );
  res.json(await describe(rows[0] ?? (await loadRoster(id))));
});

/* ───────────────────────────── SHIFTS ───────────────────────────── */

router.post("/:id/shifts", validate({ params: idParams, body: newShift }), async (req, res) => {
  const { id } = req.valid.params;
  const body = req.valid.body;
  assertWorkable(body);

  const roster = await loadRoster(id);
  if (body.date < roster.week_start_date || body.date > roster.week_end_date) {
    throw badRequest(
      `date must fall in the roster's week (${roster.week_start_date} to ${roster.week_end_date}).`,
    );
  }
  const member = await query("SELECT id, name FROM staff WHERE id = $1 AND active", [body.staffId]);
  if (!member.rows.length) throw notFound("Staff member not found.");

  const holiday = isPublicHoliday(body.date);
  const shift = await withTransaction(async (client) => {
    // Serialise changes to this person's day so two requests cannot both pass the checks.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`shift:${body.staffId}:${body.date}`]);

    const sameDay = await client.query(
      "SELECT 1 FROM roster_shifts WHERE roster_id = $1 AND staff_id = $2 AND date = $3",
      [id, body.staffId, body.date],
    );
    if (sameDay.rows.length) throw conflict("This staff member already has a shift on this day.");
    await assertNoClash(client, body);

    const { rows } = await client.query(
      `INSERT INTO roster_shifts (roster_id, staff_id, staff_name, date, start_time, end_time, break_minutes,
                                  is_public_holiday, holiday_name, note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
      [
        id,
        body.staffId,
        member.rows[0].name,
        body.date,
        body.startTime,
        body.endTime,
        body.breakMinutes,
        holiday.isHoliday,
        holiday.name ?? null,
        body.note,
      ],
    );
    await touch(client, id);
    return rows[0];
  });

  const [description, warnings] = await Promise.all([
    describe(await loadRoster(id)),
    shiftWarnings(body.staffId, body.date),
  ]);
  res.status(201).json({
    shift: description.roster.shifts.find((entry) => entry.id === shift.id),
    warnings,
    ...description,
  });
});

router.put("/:id/shifts/:shiftId", validate({ params: shiftParams, body: shiftPatch }), async (req, res) => {
  const { id, shiftId } = req.valid.params;
  const body = req.valid.body;

  await withTransaction(async (client) => {
    const { rows } = await client.query(
      "SELECT * FROM roster_shifts WHERE id = $1 AND roster_id = $2 FOR UPDATE",
      [shiftId, id],
    );
    if (!rows.length) throw notFound("Shift not found.");
    const current = mapShift(rows[0]);
    const next = {
      staffId: current.staffId,
      date: current.date,
      startTime: body.startTime ?? current.startTime,
      endTime: body.endTime ?? current.endTime,
      breakMinutes: body.breakMinutes ?? current.breakMinutes,
      note: body.note === undefined ? current.note : body.note,
    };
    assertWorkable(next);
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`shift:${next.staffId}:${next.date}`]);
    await assertNoClash(client, { ...next, exceptShiftId: shiftId });

    await client.query(
      "UPDATE roster_shifts SET start_time = $2, end_time = $3, break_minutes = $4, note = $5 WHERE id = $1",
      [shiftId, next.startTime, next.endTime, next.breakMinutes, next.note],
    );
    await touch(client, id);
  });

  const description = await describe(await loadRoster(id));
  res.json({ shift: description.roster.shifts.find((entry) => entry.id === shiftId), ...description });
});

router.delete("/:id/shifts/:shiftId", validate({ params: shiftParams }), async (req, res) => {
  const { id, shiftId } = req.valid.params;
  const result = await query("DELETE FROM roster_shifts WHERE id = $1 AND roster_id = $2", [shiftId, id]);
  if (!result.rowCount) throw notFound("Shift not found.");
  await touch({ query }, id);
  res.json({ message: "Shift removed.", ...(await describe(await loadRoster(id))) });
});

/* ───────────────────────────── PUBLISHING ───────────────────────────── */

router.post("/:id/publish", validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params;
  const roster = await loadRoster(id);
  if (roster.status !== "draft") throw conflict("This roster has already been published.");

  const shifts = await query("SELECT 1 FROM roster_shifts WHERE roster_id = $1 LIMIT 1", [id]);
  if (!shifts.rows.length) throw badRequest("Add at least one shift before publishing.");

  const { rows } = await query(
    "UPDATE rosters SET status = 'published', published_at = NOW() WHERE id = $1 RETURNING *",
    [id],
  );
  res.json({
    message: "Roster published. Staff can now see it in their portal.",
    ...(await describe(rows[0])),
  });
});

router.post("/:id/unpublish", validate({ params: idParams }), async (req, res) => {
  const { rows } = await query(
    `UPDATE rosters SET status = 'draft', published_at = NULL, sent_at = NULL
     WHERE id = $1 AND status <> 'draft' RETURNING *`,
    [req.valid.params.id],
  );
  if (!rows.length) {
    await loadRoster(req.valid.params.id);
    throw conflict("This roster is already a draft.");
  }
  res.json({
    message: "Roster returned to draft. Staff can no longer see it.",
    ...(await describe(rows[0])),
  });
});

router.post("/:id/send", validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params;
  const roster = await loadRoster(id);
  const [shifts, staff] = await Promise.all([shiftsOf(id), staffIndex()]);
  if (!shifts.length) throw badRequest("Roster has no shifts to send.");
  if (!isEmailConfigured()) {
    throw serviceUnavailable(
      "Email is not set up, so the roster cannot be emailed. Publish it instead and staff will see it in their portal.",
    );
  }

  const results = await sendRosterEmails(mapRoster(roster), shifts, staff);
  if (!results.sent.length) {
    throw serviceUnavailable("None of the roster emails could be delivered. Nothing has changed.");
  }

  const { rows } = await query(
    `UPDATE rosters SET status = 'sent', sent_at = NOW(), published_at = COALESCE(published_at, NOW())
     WHERE id = $1 RETURNING *`,
    [id],
  );
  res.json({
    message: `Roster sent to ${results.sent.length} staff member${results.sent.length === 1 ? "" : "s"}.`,
    ...results,
    ...(await describe(rows[0])),
  });
});

export default router;
