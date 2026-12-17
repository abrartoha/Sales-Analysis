/**
 * What a staff member can see and do for themselves.
 *
 *   GET    /api/staff-portal/me
 *   GET    /api/staff-portal/roster                       published rosters they are on
 *   GET    /api/staff-portal/availability-requests        weeks their manager has asked about
 *   PUT    /api/staff-portal/availability-requests/:id    answer (or change the answer for) a week
 *   GET    /api/staff-portal/availability                 their leave requests and extra-shift offers
 *   POST   /api/staff-portal/availability
 *   DELETE /api/staff-portal/availability/:id             withdraw one that is still pending
 *
 * Every query here is scoped to the signed-in staff member's own id, taken
 * from their access token and never from the request.
 */
import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../db/pool.js";
import { requireStaffAuth } from "../middleware/auth.js";
import { dateString, idParams, validate } from "../middleware/validate.js";
import {
  LEAVE_REASONS,
  WEEK_DAYS,
  mapRequest,
  mapSubmission,
  weekAnswer,
} from "../services/availabilityService.js";
import { addDays, diffDays, today } from "../utils/dates.js";
import { badRequest, conflict, notFound } from "../utils/httpError.js";

const router = Router();
router.use(requireStaffAuth);

/** How far ahead, and for how long, leave can be requested in one go. */
const MAX_DAYS_AHEAD = 366;
const MAX_SPAN_DAYS = 60;

async function currentStaff(req) {
  const { rows } = await query("SELECT * FROM staff WHERE id = $1 AND active", [req.staff.id]);
  if (!rows.length) throw notFound("Staff member not found.");
  return rows[0];
}

router.get("/me", async (req, res) => {
  const staff = await currentStaff(req);
  res.json({
    id: staff.id,
    name: staff.name,
    email: staff.email,
    phone: staff.phone,
    role: staff.role,
    employmentType: staff.employment_type,
    branch: staff.branch,
    tfnHint: staff.tfn_last_four ? `***-***-***-${staff.tfn_last_four}` : null,
    createdAt: staff.created_at,
  });
});

/* ───────────────────────────── ROSTER ───────────────────────────── */

router.get("/roster", async (req, res) => {
  const reference = today();
  // Drafts are the manager's working copy; staff see a roster once it is published.
  const { rows } = await query(
    `SELECT rs.id, rs.roster_id, rs.date, rs.start_time, rs.end_time, rs.break_minutes, rs.is_public_holiday,
            rs.holiday_name, rs.note, r.week_start_date, r.week_end_date, r.branch, r.status,
            COALESCE(r.sent_at, r.published_at) AS shared_at, r.note AS roster_note
     FROM roster_shifts rs JOIN rosters r ON r.id = rs.roster_id
     WHERE rs.staff_id = $1 AND r.status IN ('published', 'sent') AND r.week_end_date >= $2
     ORDER BY rs.date, rs.start_time`,
    [req.staff.id, addDays(reference, -84)],
  );

  const weeks = new Map();
  for (const row of rows) {
    if (!weeks.has(row.roster_id)) {
      weeks.set(row.roster_id, {
        rosterId: row.roster_id,
        weekStartDate: row.week_start_date,
        weekEndDate: row.week_end_date,
        branch: row.branch,
        sentAt: row.shared_at,
        note: row.roster_note || null,
        shifts: [],
      });
    }
    weeks.get(row.roster_id).shifts.push({
      id: row.id,
      date: row.date,
      startTime: row.start_time.slice(0, 5),
      endTime: row.end_time.slice(0, 5),
      breakMinutes: row.break_minutes,
      isPublicHoliday: row.is_public_holiday,
      holidayName: row.holiday_name,
      note: row.note,
    });
  }

  const all = [...weeks.values()];
  res.json({
    upcoming: all
      .filter((week) => week.weekEndDate >= reference)
      .sort((a, b) => a.weekStartDate.localeCompare(b.weekStartDate)),
    past: all
      .filter((week) => week.weekEndDate < reference)
      .sort((a, b) => b.weekStartDate.localeCompare(a.weekStartDate)),
  });
});

/* ───────────────────────────── WEEKLY REQUESTS ───────────────────────────── */

router.get("/availability-requests", async (req, res) => {
  const reference = today();
  const { rows } = await query(
    `SELECT DISTINCT ON (requested_week) * FROM availability_requests
     WHERE staff_id = $1 AND status IN ('pending', 'submitted') AND week_end_date >= $2
     ORDER BY requested_week, created_at DESC`,
    [req.staff.id, reference],
  );
  res.json({
    days: WEEK_DAYS,
    requests: rows.map((row) => ({
      ...mapRequest(row),
      // Answers can be given or changed until the week begins.
      open: row.requested_week > reference,
    })),
  });
});

router.put(
  "/availability-requests/:id",
  validate({ params: idParams, body: z.object({ availability: weekAnswer }) }),
  async (req, res) => {
    const { rows } = await query(
      `UPDATE availability_requests
       SET availability = $3, status = 'submitted', submitted_at = NOW()
       WHERE id = $1 AND staff_id = $2 AND status IN ('pending', 'submitted') AND requested_week > $4
       RETURNING *`,
      [req.valid.params.id, req.staff.id, JSON.stringify(req.valid.body.availability), today()],
    );
    if (!rows.length) {
      const existing = await query("SELECT 1 FROM availability_requests WHERE id = $1 AND staff_id = $2", [
        req.valid.params.id,
        req.staff.id,
      ]);
      if (!existing.rows.length) throw notFound("Request not found.");
      throw conflict("This week has started or the request was withdrawn, so it can no longer be answered.");
    }
    res.json({ ...mapRequest(rows[0]), open: true });
  },
);

/* ───────────────────────────── LEAVE AND EXTRA SHIFTS ───────────────────────────── */

const submissionBody = z
  .object({
    type: z.enum(["available", "unavailable"], "type must be available or unavailable"),
    dateFrom: dateString,
    dateTo: dateString,
    reason: z.preprocess(
      (value) => (value === "" ? null : value),
      z.enum(LEAVE_REASONS, `reason must be one of: ${LEAVE_REASONS.join(", ")}`).nullish(),
    ),
    notes: z
      .string()
      .trim()
      .max(400)
      .nullish()
      .transform((value) => value || null),
  })
  .refine((body) => body.dateFrom <= body.dateTo, {
    message: "dateTo must be on or after dateFrom",
    path: ["dateTo"],
  });

router.get("/availability", async (req, res) => {
  const { rows } = await query(
    "SELECT * FROM availability_submissions WHERE staff_id = $1 ORDER BY submitted_at DESC LIMIT 200",
    [req.staff.id],
  );
  res.json(rows.map(mapSubmission));
});

router.post("/availability", validate({ body: submissionBody }), async (req, res) => {
  const body = req.valid.body;
  const reference = today();
  if (body.dateTo < reference) throw badRequest("Those dates have already passed.");
  if (diffDays(reference, body.dateTo) > MAX_DAYS_AHEAD) {
    throw badRequest("Dates more than a year ahead cannot be submitted yet.");
  }
  if (diffDays(body.dateFrom, body.dateTo) >= MAX_SPAN_DAYS) {
    throw badRequest(`A single submission can cover at most ${MAX_SPAN_DAYS} days.`);
  }
  const staff = await currentStaff(req);

  const submission = await withTransaction(async (client) => {
    // One person's submissions are checked and written one at a time.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`availability:${staff.id}`]);
    const overlap = await client.query(
      `SELECT date_from, date_to FROM availability_submissions
       WHERE staff_id = $1 AND status = 'pending' AND date_from <= $3 AND date_to >= $2 LIMIT 1`,
      [staff.id, body.dateFrom, body.dateTo],
    );
    if (overlap.rows.length) {
      const { date_from: from, date_to: to } = overlap.rows[0];
      throw conflict(`You already have a pending submission overlapping ${from} – ${to}. Cancel it first.`);
    }
    const { rows } = await client.query(
      `INSERT INTO availability_submissions (staff_id, staff_name, type, date_from, date_to, reason, notes, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending') RETURNING *`,
      [
        staff.id,
        staff.name,
        body.type,
        body.dateFrom,
        body.dateTo,
        // A reason only applies to time off.
        body.type === "unavailable" ? (body.reason ?? null) : null,
        body.notes,
      ],
    );
    return rows[0];
  });
  res.status(201).json(mapSubmission(submission));
});

router.delete("/availability/:id", validate({ params: idParams }), async (req, res) => {
  // Scoped to the caller, so someone else's submission is simply not found.
  const { rows } = await query(
    `UPDATE availability_submissions SET status = 'cancelled'
     WHERE id = $1 AND staff_id = $2 AND status = 'pending' RETURNING id`,
    [req.valid.params.id, req.staff.id],
  );
  if (!rows.length) {
    const existing = await query("SELECT 1 FROM availability_submissions WHERE id = $1 AND staff_id = $2", [
      req.valid.params.id,
      req.staff.id,
    ]);
    if (!existing.rows.length) throw notFound("Submission not found.");
    throw conflict("Only pending submissions can be cancelled.");
  }
  res.json({ message: "Submission cancelled." });
});

export default router;
