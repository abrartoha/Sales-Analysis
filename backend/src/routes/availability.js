/**
 * Staff availability, as the manager sees it.
 *
 *   Public (one-time link from an email; the token is the credential):
 *   GET    /api/availability/form?token=         the week being asked about
 *   POST   /api/availability/submit              answer it
 *
 *   Signed-in managers:
 *   GET    /api/availability/requests?week=      who has answered for a week, and what they said
 *   POST   /api/availability/request             ask staff for their availability for a week
 *   DELETE /api/availability/requests/:id        withdraw a request
 *   GET    /api/availability/submissions         leave and extra-shift offers from staff
 *   PATCH  /api/availability/submissions/:id     approve or decline one
 */
import { Router } from "express";
import { z } from "zod";
import { config } from "../config/env.js";
import { query, withTransaction } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { publicFormLimiter } from "../middleware/rateLimiters.js";
import { dateString, idParams, uuid, validate } from "../middleware/validate.js";
import {
  LINK_TTL_DAYS,
  WEEK_DAYS,
  createLinkToken,
  hashLinkToken,
  mapRequest,
  mapSubmission,
  weekAnswer,
} from "../services/availabilityService.js";
import { addDays, formatDate, startOfWeek, today } from "../utils/dates.js";
import { HttpError, badRequest, conflict, notFound } from "../utils/httpError.js";
import { logger } from "../utils/logger.js";
import { buildBaseEmail, escHtml, isEmailConfigured, sendBulkEmail } from "../utils/mailer.js";

const router = Router();

const linkToken = z.string().regex(/^[0-9a-f]{64}$/, "Invalid or missing token.");
const formQuery = z.object({ token: linkToken });
const submitBody = z.object({ token: linkToken, availability: weekAnswer });

const gone = (message) => new HttpError(410, message);

/**
 * Find the open request a link token belongs to. Every way a link can be
 * unusable gets its own message, because the person holding it needs to know
 * whether to ask for a new one.
 */
async function requestForToken(db, token, { lock = false } = {}) {
  const { rows } = await db.query(
    `SELECT *, (token_expiry <= NOW()) AS link_expired FROM availability_requests
     WHERE token_hash = $1${lock ? " FOR UPDATE" : ""}`,
    [hashLinkToken(token)],
  );
  const request = rows[0];
  if (!request || request.status === "cancelled") throw notFound("This availability link is not valid.");
  if (request.status === "submitted") throw gone("This availability form has already been submitted.");
  if (request.status !== "pending" || request.link_expired || request.requested_week <= today()) {
    throw gone("This availability link has expired. You can still answer from the staff portal.");
  }
  return request;
}

/* ───────────────────────────── PUBLIC FORM ───────────────────────────── */

router.get("/form", publicFormLimiter, validate({ query: formQuery }), async (req, res) => {
  const request = await requestForToken({ query }, req.valid.query.token);
  res.json({
    staffName: request.staff_name,
    requestedWeek: request.requested_week,
    weekEndDate: request.week_end_date,
    status: request.status,
    days: WEEK_DAYS,
    existingAvailability: request.availability ?? null,
  });
});

router.post("/submit", publicFormLimiter, validate({ body: submitBody }), async (req, res) => {
  const { token, availability } = req.valid.body;
  await withTransaction(async (client) => {
    const request = await requestForToken(client, token, { lock: true });
    await client.query(
      "UPDATE availability_requests SET availability = $2, status = 'submitted', submitted_at = NOW() WHERE id = $1",
      [request.id, JSON.stringify(availability)],
    );
  });
  res.json({ message: "Availability submitted successfully. Your manager will be in touch." });
});

/* ───────────────────────────── MANAGERS ───────────────────────────── */

router.use(requireAuth);

const weekQuery = z.object({ week: dateString.optional() });

router.get("/requests", validate({ query: weekQuery }), async (req, res) => {
  let week = req.valid.query.week ? startOfWeek(req.valid.query.week) : null;
  const weeks = await query(
    `SELECT requested_week AS week,
            COUNT(DISTINCT staff_id) FILTER (WHERE status = 'submitted')::int AS responded,
            COUNT(DISTINCT staff_id)::int AS asked
     FROM availability_requests WHERE status <> 'cancelled'
     GROUP BY requested_week ORDER BY requested_week DESC LIMIT 12`,
  );
  // With no week named, show the next one to be rostered: the soonest week still open
  // for answers, else the last one asked about, else simply next week.
  const reference = today();
  week ??=
    weeks.rows.findLast((entry) => entry.week > reference)?.week ??
    weeks.rows[0]?.week ??
    addDays(startOfWeek(reference), 7);

  // One line per person: their latest request for the week.
  const { rows } = await query(
    `SELECT * FROM (
       SELECT DISTINCT ON (r.staff_id) r.*, s.role AS staff_role, s.branch AS staff_branch
       FROM availability_requests r JOIN staff s ON s.id = r.staff_id
       WHERE r.requested_week = $1 AND r.status <> 'cancelled'
       ORDER BY r.staff_id, r.created_at DESC
     ) latest
     ORDER BY staff_name`,
    [week],
  );
  res.json({
    week,
    weekEndDate: addDays(week, 6),
    days: WEEK_DAYS,
    weeks: weeks.rows,
    requests: rows.map((row) => ({ ...mapRequest(row), role: row.staff_role, branch: row.staff_branch })),
    // Answers are accepted until the week begins.
    open: week > today(),
    summary: {
      asked: rows.length,
      responded: rows.filter((row) => row.status === "submitted").length,
      waiting: rows.filter((row) => row.status !== "submitted").length,
    },
  });
});

const requestBody = z.object({
  weekStartDate: dateString,
  staffIds: z.array(uuid).min(1).max(500).optional(),
  branch: z.string().trim().max(100).optional(),
  message: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((value) => value || null),
});

function requestEmail({ name, link, portalUrl, week, weekEnd, message }) {
  const bodyHtml = `
    <p style="font-size:14px; color:#475569;">Your manager is building the roster for the week of <strong>${escHtml(week)}</strong> to <strong>${escHtml(weekEnd)}</strong>.</p>
    <p style="font-size:14px; color:#475569; margin-top:8px;">Please tell us which days you can work that week.</p>
    ${message ? `<p style="font-size:13px; color:#64748b; margin-top:8px;"><strong>Note from manager:</strong> ${escHtml(message)}</p>` : ""}
    <div style="text-align:center; margin-top:24px;"><a href="${escHtml(link)}" class="btn">Submit my availability</a></div>
    <p style="margin-top:16px; font-size:11px; color:#94a3b8; text-align:center;">This link is personal to you and works once, for ${LINK_TTL_DAYS} days. You can also answer from the <a href="${escHtml(portalUrl)}">staff portal</a>.</p>`;
  return buildBaseEmail({
    recipientName: name,
    bodyHtml,
    footerNote: `${config.business.name} Staff Portal`,
  });
}

router.post("/request", validate({ body: requestBody }), async (req, res) => {
  const body = req.valid.body;
  const week = startOfWeek(body.weekStartDate);
  if (week <= today())
    throw badRequest("Availability can only be requested for a week that has not started.");
  const weekEnd = addDays(week, 6);

  const { rows: staff } = await query(
    `SELECT id, name, email FROM staff
     WHERE active AND ($1::uuid[] IS NULL OR id = ANY($1)) AND ($2::text IS NULL OR branch = $2)
     ORDER BY name`,
    [body.staffIds ?? null, body.branch ?? null],
  );
  if (!staff.length) throw notFound("No matching staff members found.");

  // Each person gets their own token; only its hash is stored.
  const invitations = staff.map((member) => ({ member, ...createLinkToken() }));
  const { rows: created } = await query(
    `INSERT INTO availability_requests (staff_id, staff_name, staff_email, requested_week, week_end_date, token_hash,
                                        token_expiry, status)
     SELECT t.staff_id, t.staff_name, t.staff_email, $4, $5, t.token_hash,
            LEAST(NOW() + make_interval(days => $6), ($4::date)::timestamp AT TIME ZONE $7), 'pending'
     FROM UNNEST($1::uuid[], $2::text[], $3::text[], $8::text[]) AS t(staff_id, staff_name, staff_email, token_hash)
     ON CONFLICT (staff_id, requested_week) WHERE status IN ('pending', 'submitted') DO NOTHING
     RETURNING staff_id`,
    [
      invitations.map((entry) => entry.member.id),
      invitations.map((entry) => entry.member.name),
      invitations.map((entry) => entry.member.email),
      week,
      weekEnd,
      LINK_TTL_DAYS,
      config.business.timezone,
      invitations.map((entry) => entry.tokenHash),
    ],
  );
  // People who were already asked for this week are left alone.
  const createdIds = new Set(created.map((row) => row.staff_id));
  const fresh = invitations.filter((entry) => createdIds.has(entry.member.id));
  const alreadyAsked = invitations.length - fresh.length;
  if (!fresh.length) throw conflict("Everyone selected has already been asked for that week.");

  const email = { sent: [], failed: [], skipped: !isEmailConfigured() };
  if (!email.skipped) {
    const links = new Map(
      fresh.map((entry) => [
        entry.member.id,
        `${config.primaryClientOrigin}/availability-form?token=${entry.token}`,
      ]),
    );
    try {
      const results = await sendBulkEmail(
        fresh.map((entry) => entry.member),
        `Please submit your availability – week of ${formatDate(week)}`,
        (recipient) =>
          requestEmail({
            name: recipient.name,
            link: links.get(recipient.id),
            portalUrl: `${config.primaryClientOrigin}/staff_login`,
            week: formatDate(week),
            weekEnd: formatDate(weekEnd),
            message: body.message,
          }),
      );
      email.sent = results.sent;
      email.failed = results.failed;
    } catch (err) {
      // The requests exist either way; staff can still answer from the portal.
      logger.warn({ err: err.message }, "Availability request emails could not be sent");
      email.failed = fresh.map((entry) => ({ email: entry.member.email, reason: "Delivery failed" }));
    }
  }

  const people = (count) => `${count} staff member${count === 1 ? "" : "s"}`;
  res.status(201).json({
    message:
      `Availability requested from ${people(fresh.length)}.` +
      (alreadyAsked ? ` ${people(alreadyAsked)} had already been asked.` : "") +
      (email.skipped ? " Email is not set up, so they will see the request in the staff portal." : ""),
    week,
    requestsCreated: fresh.length,
    alreadyAsked,
    email,
  });
});

router.delete("/requests/:id", validate({ params: idParams }), async (req, res) => {
  const result = await query(
    "UPDATE availability_requests SET status = 'cancelled' WHERE id = $1 AND status <> 'cancelled'",
    [req.valid.params.id],
  );
  if (!result.rowCount) throw notFound("Request not found.");
  res.json({ message: "Availability request withdrawn." });
});

const submissionQuery = z.object({
  status: z.enum(["pending", "approved", "rejected", "cancelled"]).optional(),
  staffId: uuid.optional(),
});

router.get("/submissions", validate({ query: submissionQuery }), async (req, res) => {
  const { status, staffId } = req.valid.query;
  const { rows } = await query(
    `SELECT * FROM availability_submissions
     WHERE ($1::text IS NULL OR status = $1) AND ($2::uuid IS NULL OR staff_id = $2)
     ORDER BY (status = 'pending') DESC, submitted_at DESC LIMIT 500`,
    [status ?? null, staffId ?? null],
  );
  res.json(rows.map(mapSubmission));
});

const reviewBody = z.object({
  status: z.enum(["approved", "rejected"], "status must be approved or rejected"),
});

router.patch("/submissions/:id", validate({ params: idParams, body: reviewBody }), async (req, res) => {
  const { id } = req.valid.params;
  const { rows } = await query(
    `UPDATE availability_submissions SET status = $2, reviewed_at = NOW()
     WHERE id = $1 AND status <> 'cancelled' RETURNING *`,
    [id, req.valid.body.status],
  );
  if (!rows.length) {
    const existing = await query("SELECT 1 FROM availability_submissions WHERE id = $1", [id]);
    if (!existing.rows.length) throw notFound("Submission not found.");
    throw conflict("The staff member withdrew this request, so it can no longer be reviewed.");
  }
  res.json(mapSubmission(rows[0]));
});

export default router;
