import { Router } from "express";
import { randomBytes } from "crypto";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../middleware/auth.js";
import { query } from "../data/db.js";
import { sendBulkEmail, buildBaseEmail, escHtml, isEmailConfigured } from "../utils/mailer.js";

const router = Router();

const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 30,
  message: { error: "Too many requests. Please try again later." },
  standardHeaders: true, legacyHeaders: false,
});

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const TOKEN_TTL_DAYS = 7;

function fmtDate(d) { return d instanceof Date ? d.toISOString().slice(0, 10) : d; }

// Public: GET /api/availability/form?token=xxx
router.get("/form", publicLimiter, async (req, res) => {
  const { token } = req.query;
  if (!token || typeof token !== "string" || token.length !== 64)
    return res.status(400).json({ error: "Invalid or missing token." });

  try {
    const { rows } = await query("SELECT * FROM availability_requests WHERE token = $1", [token]);
    if (!rows.length) return res.status(404).json({ error: "Token not found or expired." });
    const record = rows[0];

    if (record.status === "submitted") return res.status(410).json({ error: "This availability form has already been submitted." });
    if (new Date(record.token_expiry) < new Date()) {
      await query("UPDATE availability_requests SET status = 'expired' WHERE id = $1", [record.id]);
      return res.status(410).json({ error: "This availability link has expired. Ask your manager to resend." });
    }

    res.json({
      staffName: record.staff_name,
      requestedWeek: fmtDate(record.requested_week),
      weekEndDate: fmtDate(record.week_end_date),
      status: record.status,
      days: DAYS,
      existingAvailability: record.availability || null,
    });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// Public: POST /api/availability/submit
router.post("/submit", publicLimiter, async (req, res) => {
  const { token, availability } = req.body;
  if (!token || typeof token !== "string" || token.length !== 64)
    return res.status(400).json({ error: "Invalid or missing token." });

  try {
    const { rows } = await query("SELECT * FROM availability_requests WHERE token = $1", [token]);
    if (!rows.length) return res.status(404).json({ error: "Token not found." });
    const record = rows[0];

    if (record.status === "submitted") return res.status(410).json({ error: "Already submitted." });
    if (record.status === "expired" || new Date(record.token_expiry) < new Date())
      return res.status(410).json({ error: "This availability link has expired." });

    if (!availability || typeof availability !== "object")
      return res.status(400).json({ error: "availability object is required." });

    const sanitised = {};
    for (const day of DAYS) {
      const d = availability[day];
      sanitised[day] = {
        available: Boolean(d?.available),
        preferredStart: d?.available && d?.preferredStart ? String(d.preferredStart).slice(0, 5) : null,
        preferredEnd: d?.available && d?.preferredEnd ? String(d.preferredEnd).slice(0, 5) : null,
        notes: d?.notes ? String(d.notes).slice(0, 200) : null,
      };
    }

    await query(
      "UPDATE availability_requests SET availability = $2, status = 'submitted', submitted_at = NOW() WHERE id = $1",
      [record.id, JSON.stringify(sanitised)]
    );
    res.json({ message: "Availability submitted successfully. Your manager will be in touch." });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// ─── All routes below require auth ───────────────────────────────────
router.use(requireAuth);

router.get("/", async (_req, res) => {
  try {
    const { rows } = await query("SELECT * FROM availability_requests ORDER BY created_at DESC");
    res.json(rows.map((r) => ({
      id: r.id, staffId: r.staff_id, staffName: r.staff_name, staffEmail: r.staff_email,
      requestedWeek: fmtDate(r.requested_week), weekEndDate: fmtDate(r.week_end_date),
      status: r.status, submittedAt: r.submitted_at, createdAt: r.created_at,
    })));
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

router.get("/submissions", async (_req, res) => {
  try {
    const { rows } = await query("SELECT * FROM availability_submissions ORDER BY submitted_at DESC");
    res.json(rows.map((s) => ({
      id: s.id, staffId: s.staff_id, staffName: s.staff_name, type: s.type,
      dateFrom: fmtDate(s.date_from), dateTo: fmtDate(s.date_to),
      reason: s.reason, notes: s.notes, status: s.status,
      submittedAt: s.submitted_at, reviewedAt: s.reviewed_at,
      createdAt: s.created_at, updatedAt: s.updated_at,
    })));
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

router.patch("/submissions/:id", async (req, res) => {
  const { status } = req.body;
  if (!["approved", "rejected"].includes(status))
    return res.status(400).json({ error: "status must be 'approved' or 'rejected'." });

  try {
    const { rows } = await query(
      "UPDATE availability_submissions SET status = $2, reviewed_at = NOW() WHERE id = $1 RETURNING *",
      [req.params.id, status]
    );
    if (!rows.length) return res.status(404).json({ error: "Submission not found." });
    const s = rows[0];
    res.json({
      id: s.id, staffId: s.staff_id, staffName: s.staff_name, type: s.type,
      dateFrom: fmtDate(s.date_from), dateTo: fmtDate(s.date_to),
      reason: s.reason, notes: s.notes, status: s.status,
      submittedAt: s.submitted_at, reviewedAt: s.reviewed_at,
    });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

router.get("/:requestId", async (req, res) => {
  try {
    const { rows } = await query("SELECT * FROM availability_requests WHERE id = $1", [req.params.requestId]);
    if (!rows.length) return res.status(404).json({ error: "Request not found." });
    const r = rows[0];
    res.json({
      id: r.id, staffId: r.staff_id, staffName: r.staff_name, staffEmail: r.staff_email,
      requestedWeek: fmtDate(r.requested_week), weekEndDate: fmtDate(r.week_end_date),
      status: r.status, submittedAt: r.submitted_at, availability: r.availability,
      createdAt: r.created_at,
    });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

router.delete("/:requestId", async (req, res) => {
  try {
    const result = await query("UPDATE availability_requests SET status = 'cancelled' WHERE id = $1", [req.params.requestId]);
    if (!result.rowCount) return res.status(404).json({ error: "Request not found." });
    res.json({ message: "Availability request cancelled." });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

router.post("/request", async (req, res) => {
  const { staffIds, weekStartDate, message } = req.body;
  if (!Array.isArray(staffIds) || !staffIds.length) return res.status(400).json({ error: "staffIds must be a non-empty array." });
  if (!weekStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(weekStartDate)) return res.status(400).json({ error: "weekStartDate is required (YYYY-MM-DD)." });

  const weekStart = new Date(weekStartDate + "T12:00:00");
  const weekEnd = new Date(weekStart); weekEnd.setDate(weekEnd.getDate() + 6);
  const weekEndDate = weekEnd.toISOString().slice(0, 10);

  const tokenExpiry = new Date(); tokenExpiry.setDate(tokenExpiry.getDate() + TOKEN_TTL_DAYS);

  try {
    const { rows: staffRows } = await query("SELECT * FROM staff WHERE active = TRUE AND id = ANY($1)", [staffIds]);
    if (!staffRows.length) return res.status(404).json({ error: "No valid staff members found." });

    const existing = await query(
      "SELECT staff_id, staff_name FROM availability_requests WHERE requested_week = $1 AND staff_id = ANY($2) AND status != 'cancelled'",
      [weekStartDate, staffIds]
    );
    if (existing.rows.length) return res.status(409).json({
      error: `Availability already requested for ${existing.rows.length} staff member(s) for this week.`,
      existing: existing.rows.map((r) => ({ staffId: r.staff_id, staffName: r.staff_name })),
    });

    const records = [];
    for (const member of staffRows) {
      const token = randomBytes(32).toString("hex");
      const { rows } = await query(`
        INSERT INTO availability_requests (staff_id, staff_name, staff_email, requested_week, week_end_date, token, token_expiry, status)
        VALUES ($1,$2,$3,$4,$5,$6,$7,'pending') RETURNING *`,
        [member.id, member.name, member.email, weekStartDate, weekEndDate, token, tokenExpiry.toISOString()]
      );
      records.push(rows[0]);
    }

    const clientOrigin = process.env.CLIENT_ORIGIN || "http://localhost:5173";
    const emailResults = { sent: [], failed: [], skipped: false };

    if (isEmailConfigured()) {
      const subject = `Please submit your availability – Week of ${weekStartDate}`;
      const recipients = records.map((r) => ({ email: r.staff_email, name: r.staff_name, id: r.staff_id }));
      try {
        const portalUrl = `${clientOrigin}/staff_login`;
        const results = await sendBulkEmail(recipients, subject, (recipient) => {
          const bodyHtml = `
            <p style="font-size:14px; color:#475569;">Your manager is building the roster for the week of <strong>${escHtml(weekStartDate)}</strong> to <strong>${escHtml(weekEndDate)}</strong>.</p>
            <p style="font-size:14px; color:#475569; margin-top:8px;">Please log in to the staff portal and submit your availability for this week.</p>
            ${message ? `<p style="font-size:13px; color:#64748b; margin-top:8px;"><strong>Note from manager:</strong> ${escHtml(message)}</p>` : ""}
            <div style="text-align:center; margin-top:24px;"><a href="${portalUrl}" class="btn">Open Staff Portal</a></div>
            <p style="margin-top:16px; font-size:11px; color:#94a3b8; text-align:center;">Log in with your email address and the password your manager set up for you.</p>`;
          return buildBaseEmail({ recipientName: recipient.name, bodyHtml, footerNote: "InsightBrew Staff Portal" });
        });
        emailResults.sent = results.sent; emailResults.failed = results.failed;
      } catch (err) { emailResults.failed = recipients.map((r) => ({ email: r.email, reason: err.message })); }
    } else { emailResults.skipped = true; }

    res.status(201).json({
      message: `Availability requests created for ${records.length} staff member(s).`,
      requestsCreated: records.length, email: emailResults,
    });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

export default router;
