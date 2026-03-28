/**
 * Staff Availability Routes
 *
 * Protected (auth required):
 *   GET    /api/availability              — list all availability requests
 *   POST   /api/availability/request      — create request + email staff
 *   GET    /api/availability/:requestId   — get all responses for a request
 *   DELETE /api/availability/:requestId   — cancel/delete a request
 *
 * Public (token-validated, NO auth required):
 *   GET    /api/availability/form?token=  — get form data for a token
 *   POST   /api/availability/submit       — submit availability form
 *
 * Security:
 *   - Tokens are 32-byte cryptographically random hex strings
 *   - Each token is single-use and expires in 7 days
 *   - Public endpoints are rate-limited separately
 *   - No PII beyond name/email is exposed via public endpoints
 */

import { Router } from "express";
import { randomBytes, randomUUID } from "crypto";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../middleware/auth.js";
import { getAll, getById, insert, update, findOne } from "../data/fileStore.js";
import {
  sendBulkEmail,
  buildBaseEmail,
  escHtml,
  isEmailConfigured,
} from "../utils/mailer.js";

const router = Router();

// Rate limit for public form endpoints (prevent token brute-force)
const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: "Too many requests. Please try again later." },
  standardHeaders: true,
  legacyHeaders: false,
});

const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const TOKEN_TTL_DAYS = 7;

// ─── Public: GET /api/availability/form?token=xxx ─────────────────────────────
router.get("/form", publicLimiter, (req, res) => {
  const { token } = req.query;
  if (!token || typeof token !== "string" || token.length !== 64) {
    return res.status(400).json({ error: "Invalid or missing token." });
  }

  // Find the availability record by token
  const record = findOne("availabilityRequests", (r) => r.token === token);
  if (!record)
    return res.status(404).json({ error: "Token not found or expired." });

  if (record.status === "submitted") {
    return res
      .status(410)
      .json({ error: "This availability form has already been submitted." });
  }
  if (new Date(record.tokenExpiry) < new Date()) {
    // Mark as expired
    update("availabilityRequests", record.id, { status: "expired" });
    return res.status(410).json({
      error: "This availability link has expired. Ask your manager to resend.",
    });
  }

  // Return only what the staff member needs to fill in the form
  res.json({
    staffName: record.staffName,
    requestedWeek: record.requestedWeek,
    weekEndDate: record.weekEndDate,
    status: record.status,
    days: DAYS,
    existingAvailability: record.availability || null,
  });
});

// ─── Public: POST /api/availability/submit ────────────────────────────────────
router.post("/submit", publicLimiter, (req, res) => {
  const { token, availability } = req.body;

  if (!token || typeof token !== "string" || token.length !== 64) {
    return res.status(400).json({ error: "Invalid or missing token." });
  }

  const record = findOne("availabilityRequests", (r) => r.token === token);
  if (!record) return res.status(404).json({ error: "Token not found." });

  if (record.status === "submitted") {
    return res.status(410).json({ error: "Already submitted." });
  }
  if (
    record.status === "expired" ||
    new Date(record.tokenExpiry) < new Date()
  ) {
    return res
      .status(410)
      .json({ error: "This availability link has expired." });
  }

  // Validate availability payload
  if (!availability || typeof availability !== "object") {
    return res.status(400).json({ error: "availability object is required." });
  }

  const sanitised = {};
  for (const day of DAYS) {
    const d = availability[day];
    sanitised[day] = {
      available: Boolean(d?.available),
      preferredStart:
        d?.available && d?.preferredStart
          ? String(d.preferredStart).slice(0, 5)
          : null,
      preferredEnd:
        d?.available && d?.preferredEnd
          ? String(d.preferredEnd).slice(0, 5)
          : null,
      notes: d?.notes ? String(d.notes).slice(0, 200) : null,
    };
  }

  update("availabilityRequests", record.id, {
    availability: sanitised,
    status: "submitted",
    submittedAt: new Date().toISOString(),
  });

  res.json({
    message:
      "Availability submitted successfully. Your manager will be in touch.",
  });
});

// ─── All routes below require authentication ───────────────────────────────────
router.use(requireAuth);

// ─── GET /api/availability ────────────────────────────────────────────────────
router.get("/", (_req, res) => {
  const requests = getAll("availabilityRequests")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((r) => ({
      id: r.id,
      staffId: r.staffId,
      staffName: r.staffName,
      staffEmail: r.staffEmail,
      requestedWeek: r.requestedWeek,
      weekEndDate: r.weekEndDate,
      status: r.status,
      submittedAt: r.submittedAt || null,
      createdAt: r.createdAt,
      // Don't expose raw token to admin UI — only needed in emails
    }));
  res.json(requests);
});

// ─── GET /api/availability/:requestId ─────────────────────────────────────────
router.get("/:requestId", (req, res) => {
  const record = getById("availabilityRequests", req.params.requestId);
  if (!record) return res.status(404).json({ error: "Request not found." });

  const { token, ...safe } = record; // strip raw token from response
  res.json(safe);
});

// ─── DELETE /api/availability/:requestId ──────────────────────────────────────
router.delete("/:requestId", (req, res) => {
  const record = getById("availabilityRequests", req.params.requestId);
  if (!record) return res.status(404).json({ error: "Request not found." });
  update("availabilityRequests", req.params.requestId, { status: "cancelled" });
  res.json({ message: "Availability request cancelled." });
});

// ─── POST /api/availability/request ──────────────────────────────────────────
// Body: { staffIds: string[], weekStartDate: "YYYY-MM-DD", message?: string }
router.post("/request", async (req, res) => {
  const { staffIds, weekStartDate, message } = req.body;

  if (!Array.isArray(staffIds) || staffIds.length === 0) {
    return res
      .status(400)
      .json({ error: "staffIds must be a non-empty array." });
  }
  if (!weekStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(weekStartDate)) {
    return res
      .status(400)
      .json({ error: "weekStartDate is required (YYYY-MM-DD)." });
  }

  // Compute week end date (Sunday)
  const weekStart = new Date(weekStartDate + "T12:00:00");
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);
  const weekEndDate = weekEnd.toISOString().slice(0, 10);

  const tokenExpiry = new Date();
  tokenExpiry.setDate(tokenExpiry.getDate() + TOKEN_TTL_DAYS);

  // Load staff
  const allStaff = getAll("staff").filter((s) => s.active !== false);
  const staffToContact = allStaff.filter((s) => staffIds.includes(s.id));

  if (!staffToContact.length) {
    return res
      .status(404)
      .json({ error: "No valid staff members found with the provided IDs." });
  }

  // Check if requests already exist for these staff for this week
  const existing = getAll("availabilityRequests").filter(
    (r) =>
      r.requestedWeek === weekStartDate &&
      staffIds.includes(r.staffId) &&
      r.status !== "cancelled",
  );
  if (existing.length > 0) {
    return res.status(409).json({
      error: `Availability already requested for ${existing.length} staff member(s) for this week.`,
      existing: existing.map((r) => ({
        staffId: r.staffId,
        staffName: r.staffName,
      })),
    });
  }

  // Create records and generate tokens
  const records = staffToContact.map((member) => {
    const token = randomBytes(32).toString("hex"); // 64-char hex
    return insert("availabilityRequests", {
      id: randomUUID(),
      staffId: member.id,
      staffName: member.name,
      staffEmail: member.email,
      requestedWeek: weekStartDate,
      weekEndDate,
      token,
      tokenExpiry: tokenExpiry.toISOString(),
      status: "pending",
      submittedAt: null,
      availability: null,
    });
  });

  // Email staff if email is configured
  const clientOrigin = process.env.CLIENT_ORIGIN || "http://localhost:5173";
  const emailResults = { sent: [], failed: [], skipped: false };

  if (isEmailConfigured()) {
    const subject = `Please submit your availability – Week of ${weekStartDate}`;
    const recipients = records.map((r) => ({
      email: r.staffEmail,
      name: r.staffName,
      id: r.staffId,
    }));

    try {
      const portalUrl = `${clientOrigin}/staff_login`;
      const results = await sendBulkEmail(recipients, subject, (recipient) => {
        const bodyHtml = `
          <p style="font-size:14px; color:#475569;">
            Your manager is building the roster for the week of <strong>${escHtml(weekStartDate)}</strong> to <strong>${escHtml(weekEndDate)}</strong>.
          </p>
          <p style="font-size:14px; color:#475569; margin-top:8px;">
            Please log in to the staff portal and submit your availability for this week.
          </p>
          ${message ? `<p style="font-size:13px; color:#64748b; margin-top:8px;"><strong>Note from manager:</strong> ${escHtml(message)}</p>` : ""}
          <div style="text-align:center; margin-top:24px;">
            <a href="${portalUrl}" class="btn">Open Staff Portal</a>
          </div>
          <p style="margin-top:16px; font-size:11px; color:#94a3b8; text-align:center;">
            Log in with your email address and the password your manager set up for you.
          </p>`;

        return buildBaseEmail({
          recipientName: recipient.name,
          bodyHtml,
          footerNote: `InsightBrew Staff Portal`,
        });
      });

      emailResults.sent = results.sent;
      emailResults.failed = results.failed;
    } catch (err) {
      emailResults.failed = recipients.map((r) => ({
        email: r.email,
        reason: err.message,
      }));
    }
  } else {
    emailResults.skipped = true;
  }

  res.status(201).json({
    message: `Availability requests created for ${records.length} staff member(s).`,
    requestsCreated: records.length,
    email: emailResults,
  });
});

// ─── GET /api/availability/submissions ────────────────────────────────────────
// Admin view of all staff-submitted availability
router.get("/submissions", (_req, res) => {
  const submissions = getAll("availabilitySubmissions").sort((a, b) =>
    b.submittedAt.localeCompare(a.submittedAt),
  );
  res.json(submissions);
});

// ─── PATCH /api/availability/submissions/:id ──────────────────────────────────
// Admin can approve or reject a submission
router.patch("/submissions/:id", (req, res) => {
  const { status } = req.body;
  if (!["approved", "rejected"].includes(status)) {
    return res
      .status(400)
      .json({ error: "status must be 'approved' or 'rejected'." });
  }
  const sub = getById("availabilitySubmissions", req.params.id);
  if (!sub) return res.status(404).json({ error: "Submission not found." });

  const updated = update("availabilitySubmissions", sub.id, {
    status,
    reviewedAt: new Date().toISOString(),
  });
  res.json(updated);
});

export default router;
