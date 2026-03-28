/**
 * Staff Portal Routes — require staff JWT (role: "staff")
 *
 * GET  /api/staff-portal/me                    — own profile
 * GET  /api/staff-portal/roster                — own shifts (upcoming + past)
 * GET  /api/staff-portal/availability          — own submissions
 * POST /api/staff-portal/availability          — submit availability/leave
 * DELETE /api/staff-portal/availability/:id   — cancel a pending submission
 */

import { Router } from "express";
import { randomUUID } from "crypto";
import { requireStaffAuth } from "../middleware/auth.js";
import { getAll, getById, insert, update, findOne } from "../data/fileStore.js";

const router = Router();
router.use(requireStaffAuth);

const VALID_REASONS = ["annual-leave", "sick-leave", "personal", "other"];

// ─── GET /api/staff-portal/me ─────────────────────────────────────────────────
router.get("/me", (req, res) => {
  const staff = getById("staff", req.staffId || req.staff.sub);
  if (!staff || staff.active === false) return res.status(404).json({ error: "Staff not found." });
  const { passwordHash, tfnLastFour, ...safe } = staff;
  res.json({ ...safe, tfnHint: tfnLastFour ? `***-***-***-${tfnLastFour}` : null });
});

// ─── GET /api/staff-portal/roster ─────────────────────────────────────────────
// Returns own shifts from all rosters, grouped into upcoming and past
router.get("/roster", (req, res) => {
  const staffId = req.staff.sub;
  const today = new Date().toISOString().slice(0, 10);

  const rosters = getAll("rosters").filter((r) => r.status === "sent");
  const upcoming = [];
  const past = [];

  for (const roster of rosters) {
    const myShifts = (roster.shifts || []).filter((s) => s.staffId === staffId);
    if (!myShifts.length) continue;

    const rosterInfo = {
      rosterId: roster.id,
      weekStartDate: roster.weekStartDate,
      weekEndDate: roster.weekEndDate,
      sentAt: roster.sentAt,
      note: roster.note || null,
      shifts: myShifts.map((s) => ({
        id: s.id,
        date: s.date,
        startTime: s.startTime,
        endTime: s.endTime,
        breakMinutes: s.breakMinutes,
        isPublicHoliday: s.isPublicHoliday || false,
        holidayName: s.holidayName || null,
        note: s.note || null,
      })),
    };

    if (roster.weekEndDate >= today) {
      upcoming.push(rosterInfo);
    } else {
      past.push(rosterInfo);
    }
  }

  upcoming.sort((a, b) => a.weekStartDate.localeCompare(b.weekStartDate));
  past.sort((a, b) => b.weekStartDate.localeCompare(a.weekStartDate));

  res.json({ upcoming, past });
});

// ─── GET /api/staff-portal/availability ───────────────────────────────────────
router.get("/availability", (req, res) => {
  const staffId = req.staff.sub;
  const submissions = getAll("availabilitySubmissions")
    .filter((s) => s.staffId === staffId)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  res.json(submissions);
});

// ─── POST /api/staff-portal/availability ──────────────────────────────────────
// Body: { type, dateFrom, dateTo, reason?, notes? }
// type: "available" | "unavailable"
// reason (required when type=unavailable): "annual-leave"|"sick-leave"|"personal"|"other"
router.post("/availability", (req, res) => {
  const staffId = req.staff.sub;
  const { type, dateFrom, dateTo, reason, notes } = req.body;

  // Validate type
  if (!["available", "unavailable"].includes(type)) {
    return res.status(400).json({ error: "type must be 'available' or 'unavailable'." });
  }

  // Validate dates
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateFrom || !dateRe.test(dateFrom)) return res.status(400).json({ error: "dateFrom is required (YYYY-MM-DD)." });
  if (!dateTo || !dateRe.test(dateTo)) return res.status(400).json({ error: "dateTo is required (YYYY-MM-DD)." });
  if (dateTo < dateFrom) return res.status(400).json({ error: "dateTo must be on or after dateFrom." });

  // Validate reason when unavailable
  let resolvedReason = null;
  if (type === "unavailable") {
    if (reason && !VALID_REASONS.includes(reason)) {
      return res.status(400).json({ error: `reason must be one of: ${VALID_REASONS.join(", ")}` });
    }
    resolvedReason = reason || null; // null = generic unavailable
  }

  const staff = getById("staff", staffId);
  if (!staff) return res.status(404).json({ error: "Staff not found." });

  // Check for overlapping submissions (pending ones)
  const overlap = findOne("availabilitySubmissions", (s) =>
    s.staffId === staffId &&
    s.status === "pending" &&
    s.dateFrom <= dateTo &&
    s.dateTo >= dateFrom
  );
  if (overlap) {
    return res.status(409).json({
      error: `You already have a pending submission overlapping ${overlap.dateFrom} – ${overlap.dateTo}. Cancel it first.`,
    });
  }

  const doc = insert("availabilitySubmissions", {
    id: randomUUID(),
    staffId,
    staffName: staff.name,
    type,
    dateFrom,
    dateTo,
    reason: resolvedReason,
    notes: notes ? String(notes).slice(0, 400) : null,
    status: "pending",
    submittedAt: new Date().toISOString(),
  });

  res.status(201).json(doc);
});

// ─── DELETE /api/staff-portal/availability/:id ────────────────────────────────
router.delete("/availability/:id", (req, res) => {
  const staffId = req.staff.sub;
  const sub = getById("availabilitySubmissions", req.params.id);
  if (!sub) return res.status(404).json({ error: "Submission not found." });
  if (sub.staffId !== staffId) return res.status(403).json({ error: "Not your submission." });
  if (sub.status !== "pending") {
    return res.status(400).json({ error: "Only pending submissions can be cancelled." });
  }

  update("availabilitySubmissions", sub.id, { status: "cancelled" });
  res.json({ message: "Submission cancelled." });
});

export default router;
