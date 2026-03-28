/**
 * Roster Management Routes
 * All endpoints require authentication.
 *
 * GET    /api/roster              — list rosters (most recent first)
 * GET    /api/roster/current      — current week's roster
 * POST   /api/roster              — create a new weekly roster
 * GET    /api/roster/:id          — get roster with shifts + pay summary
 * PUT    /api/roster/:id          — update roster metadata (status etc.)
 * POST   /api/roster/:id/shifts   — add a shift to a roster
 * PUT    /api/roster/:id/shifts/:shiftId  — update a shift
 * DELETE /api/roster/:id/shifts/:shiftId  — remove a shift
 * POST   /api/roster/:id/publish  — mark roster as published
 * POST   /api/roster/:id/send     — email the roster to all rostered staff
 */

import { Router } from "express";
import { randomUUID } from "crypto";
import { requireAuth } from "../middleware/auth.js";
import { getAll, getById, insert, replace } from "../data/fileStore.js";
import { calculateShiftPay } from "../utils/penaltyRates.js";
import { isPublicHoliday } from "../utils/holidays.js";
import { sendBulkEmail, buildBaseEmail, escHtml } from "../utils/mailer.js";

const router = Router();
router.use(requireAuth);

// ─── Date helpers ──────────────────────────────────────────────────────────────

/** Returns the Monday (YYYY-MM-DD) of the week containing dateStr */
function getMondayOfWeek(dateStr) {
  const d = new Date(dateStr + "T12:00:00");
  const day = d.getDay(); // 0=Sun
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

/** Returns the Sunday (YYYY-MM-DD) given a Monday date */
function getSundayOfWeek(mondayStr) {
  const d = new Date(mondayStr + "T12:00:00");
  d.setDate(d.getDate() + 6);
  return d.toISOString().slice(0, 10);
}

/** Returns today's date as YYYY-MM-DD */
function today() {
  return new Date().toISOString().slice(0, 10);
}

/** Compute pay summary across all shifts in a roster */
function computeRosterPaySummary(roster) {
  const staff = getAll("staff").filter((s) => s.active !== false);
  const staffMap = Object.fromEntries(staff.map((s) => [s.id, s]));

  let totalGross = 0;
  let totalHours = 0;
  let totalOrdinary = 0;
  let totalPenalty = 0;

  const byStaff = {};

  for (const shift of roster.shifts || []) {
    const member = staffMap[shift.staffId];
    if (!member) continue;

    const pay = calculateShiftPay({
      date: shift.date,
      startTime: shift.startTime,
      endTime: shift.endTime,
      breakMinutes: shift.breakMinutes || 0,
      baseHourlyRate: member.baseHourlyRate,
      employmentType: member.employmentType,
    });

    totalGross += pay.grossPay;
    totalHours += pay.hoursWorked;
    totalOrdinary += pay.ordinaryPay;
    totalPenalty += pay.penaltyPay;

    if (!byStaff[shift.staffId]) {
      byStaff[shift.staffId] = {
        staffId: shift.staffId,
        name: member.name,
        role: member.role,
        employmentType: member.employmentType,
        baseHourlyRate: member.baseHourlyRate,
        hours: 0,
        grossPay: 0,
        shifts: 0,
      };
    }
    byStaff[shift.staffId].hours += pay.hoursWorked;
    byStaff[shift.staffId].grossPay += pay.grossPay;
    byStaff[shift.staffId].shifts += 1;
  }

  // Round
  for (const s of Object.values(byStaff)) {
    s.hours = parseFloat(s.hours.toFixed(2));
    s.grossPay = parseFloat(s.grossPay.toFixed(2));
  }

  return {
    totalShifts: roster.shifts?.length || 0,
    totalHours: parseFloat(totalHours.toFixed(2)),
    totalGross: parseFloat(totalGross.toFixed(2)),
    totalOrdinaryPay: parseFloat(totalOrdinary.toFixed(2)),
    totalPenaltyPay: parseFloat(totalPenalty.toFixed(2)),
    byStaff: Object.values(byStaff),
  };
}

/** Enrich shifts with pay info before returning to client */
function enrichShifts(shifts) {
  const staff = getAll("staff").filter((s) => s.active !== false);
  const staffMap = Object.fromEntries(staff.map((s) => [s.id, s]));

  return shifts.map((shift) => {
    const member = staffMap[shift.staffId];
    if (!member) return { ...shift, pay: null };
    const pay = calculateShiftPay({
      date: shift.date,
      startTime: shift.startTime,
      endTime: shift.endTime,
      breakMinutes: shift.breakMinutes || 0,
      baseHourlyRate: member.baseHourlyRate,
      employmentType: member.employmentType,
    });
    return { ...shift, pay };
  });
}

// ─── GET /api/roster ───────────────────────────────────────────────────────────
router.get("/", (_req, res) => {
  const rosters = getAll("rosters")
    .sort((a, b) => b.weekStartDate.localeCompare(a.weekStartDate))
    .slice(0, 20)
    .map((r) => ({
      id: r.id,
      weekStartDate: r.weekStartDate,
      weekEndDate: r.weekEndDate,
      branch: r.branch,
      status: r.status,
      shiftCount: r.shifts?.length || 0,
      staffCount: new Set((r.shifts || []).map((s) => s.staffId)).size,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      sentAt: r.sentAt || null,
    }));
  res.json(rosters);
});

// ─── GET /api/roster/current ───────────────────────────────────────────────────
router.get("/current", (req, res) => {
  const targetDate = (req.query.monday && /^\d{4}-\d{2}-\d{2}$/.test(req.query.monday))
    ? req.query.monday
    : today();
  const monday = getMondayOfWeek(targetDate);
  const rosters = getAll("rosters");
  const current = rosters.find((r) => r.weekStartDate === monday);

  if (!current) {
    return res.json({
      exists: false,
      weekStartDate: monday,
      weekEndDate: getSundayOfWeek(monday),
    });
  }

  const enriched = { ...current, shifts: enrichShifts(current.shifts || []) };
  res.json({ exists: true, roster: enriched, paySummary: computeRosterPaySummary(current) });
});

// ─── POST /api/roster ──────────────────────────────────────────────────────────
router.post("/", (req, res) => {
  const { weekStartDate, branch } = req.body;

  if (!weekStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(weekStartDate)) {
    return res.status(400).json({ error: "weekStartDate is required (YYYY-MM-DD)." });
  }

  const monday = getMondayOfWeek(weekStartDate);
  const rosters = getAll("rosters");
  const exists = rosters.find((r) => r.weekStartDate === monday && (branch ? r.branch === branch : true));
  if (exists) {
    return res.status(409).json({
      error: "A roster for this week already exists.",
      existingId: exists.id,
    });
  }

  const roster = insert("rosters", {
    id: randomUUID(),
    weekStartDate: monday,
    weekEndDate: getSundayOfWeek(monday),
    branch: branch || "CBD",
    status: "draft",
    shifts: [],
    sentAt: null,
    publishedAt: null,
  });

  res.status(201).json(roster);
});

// ─── GET /api/roster/:id ───────────────────────────────────────────────────────
router.get("/:id", (req, res) => {
  const roster = getById("rosters", req.params.id);
  if (!roster) return res.status(404).json({ error: "Roster not found." });

  const enriched = { ...roster, shifts: enrichShifts(roster.shifts || []) };
  res.json({ roster: enriched, paySummary: computeRosterPaySummary(roster) });
});

// ─── PUT /api/roster/:id ───────────────────────────────────────────────────────
router.put("/:id", (req, res) => {
  const roster = getById("rosters", req.params.id);
  if (!roster) return res.status(404).json({ error: "Roster not found." });

  const { branch, status, note } = req.body;
  const VALID_STATUSES = ["draft", "published", "sent"];
  if (status && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(", ")}` });
  }

  const updated = replace("rosters", req.params.id, {
    ...roster,
    ...(branch && { branch }),
    ...(status && { status }),
    ...(note !== undefined && { note: note?.trim() || "" }),
    updatedAt: new Date().toISOString(),
  });

  res.json(updated);
});

// ─── POST /api/roster/:id/shifts ───────────────────────────────────────────────
router.post("/:id/shifts", (req, res) => {
  const roster = getById("rosters", req.params.id);
  if (!roster) return res.status(404).json({ error: "Roster not found." });

  const { staffId, date, startTime, endTime, breakMinutes, note } = req.body;

  if (!staffId || !date || !startTime || !endTime) {
    return res.status(400).json({ error: "staffId, date, startTime, endTime are required." });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({ error: "date must be YYYY-MM-DD." });
  }
  if (date < roster.weekStartDate || date > roster.weekEndDate) {
    return res.status(400).json({ error: `date must be within roster week (${roster.weekStartDate} – ${roster.weekEndDate}).` });
  }

  const member = getAll("staff").find((s) => s.id === staffId && s.active !== false);
  if (!member) return res.status(404).json({ error: "Staff member not found." });

  // Detect overlap for same staff on same day
  const overlap = roster.shifts.some(
    (s) => s.staffId === staffId && s.date === date
  );
  if (overlap) {
    return res.status(409).json({ error: "This staff member already has a shift on this day. Delete the existing shift first." });
  }

  const holiday = isPublicHoliday(date);
  const newShift = {
    id: randomUUID(),
    staffId,
    staffName: member.name,
    date,
    startTime,
    endTime,
    breakMinutes: parseInt(breakMinutes || 0),
    isPublicHoliday: holiday.isHoliday,
    holidayName: holiday.name || null,
    note: note?.trim() || null,
  };

  const updatedRoster = replace("rosters", roster.id, {
    ...roster,
    shifts: [...roster.shifts, newShift],
    updatedAt: new Date().toISOString(),
  });

  const enrichedShift = enrichShifts([newShift])[0];
  res.status(201).json({ shift: enrichedShift, roster: updatedRoster });
});

// ─── PUT /api/roster/:id/shifts/:shiftId ──────────────────────────────────────
router.put("/:id/shifts/:shiftId", (req, res) => {
  const roster = getById("rosters", req.params.id);
  if (!roster) return res.status(404).json({ error: "Roster not found." });

  const shiftIdx = roster.shifts.findIndex((s) => s.id === req.params.shiftId);
  if (shiftIdx === -1) return res.status(404).json({ error: "Shift not found." });

  const { startTime, endTime, breakMinutes, note } = req.body;
  const existing = roster.shifts[shiftIdx];

  const updatedShift = {
    ...existing,
    ...(startTime && { startTime }),
    ...(endTime && { endTime }),
    ...(breakMinutes !== undefined && { breakMinutes: parseInt(breakMinutes) }),
    ...(note !== undefined && { note: note?.trim() || null }),
  };

  const updatedShifts = [...roster.shifts];
  updatedShifts[shiftIdx] = updatedShift;

  const updatedRoster = replace("rosters", roster.id, { ...roster, shifts: updatedShifts, updatedAt: new Date().toISOString() });
  const enrichedShift = enrichShifts([updatedShift])[0];
  res.json({ shift: enrichedShift, roster: updatedRoster });
});

// ─── DELETE /api/roster/:id/shifts/:shiftId ────────────────────────────────────
router.delete("/:id/shifts/:shiftId", (req, res) => {
  const roster = getById("rosters", req.params.id);
  if (!roster) return res.status(404).json({ error: "Roster not found." });

  const before = roster.shifts.length;
  const updatedShifts = roster.shifts.filter((s) => s.id !== req.params.shiftId);
  if (updatedShifts.length === before)
    return res.status(404).json({ error: "Shift not found." });

  const updatedRoster = replace("rosters", roster.id, { ...roster, shifts: updatedShifts, updatedAt: new Date().toISOString() });
  res.json({ message: "Shift removed.", roster: updatedRoster });
});

// ─── POST /api/roster/:id/publish ─────────────────────────────────────────────
router.post("/:id/publish", (req, res) => {
  const roster = getById("rosters", req.params.id);
  if (!roster) return res.status(404).json({ error: "Roster not found." });
  if (roster.status === "sent") return res.status(409).json({ error: "Roster has already been sent." });

  const updated = replace("rosters", roster.id, {
    ...roster,
    status: "published",
    publishedAt: new Date().toISOString(),
  });
  res.json({ message: "Roster published.", roster: updated });
});

// ─── POST /api/roster/:id/send ────────────────────────────────────────────────
// Publishes (if still draft) then emails each rostered staff member their schedule.
// No pay/dollar details are included in the email.
router.post("/:id/send", async (req, res) => {
  let roster = getById("rosters", req.params.id);
  if (!roster) return res.status(404).json({ error: "Roster not found." });
  if (!roster.shifts?.length) return res.status(400).json({ error: "Roster has no shifts to send." });

  // Auto-publish if still a draft
  if (roster.status === "draft") {
    roster = replace("rosters", roster.id, {
      ...roster,
      status: "published",
      publishedAt: new Date().toISOString(),
    });
  }

  const allStaff = getAll("staff").filter((s) => s.active !== false);
  const staffMap = Object.fromEntries(allStaff.map((s) => [s.id, s]));

  // Group shifts by staff member
  const shiftsByStaff = {};
  for (const shift of roster.shifts) {
    if (!shiftsByStaff[shift.staffId]) shiftsByStaff[shift.staffId] = [];
    shiftsByStaff[shift.staffId].push(shift);
  }

  const recipients = Object.keys(shiftsByStaff)
    .map((id) => staffMap[id])
    .filter(Boolean)
    .map((s) => ({ email: s.email, name: s.name, id: s.id }));

  if (!recipients.length) {
    return res.status(400).json({ error: "No valid staff email addresses found." });
  }

  const weekLabel = `${roster.weekStartDate} to ${roster.weekEndDate}`;
  const subject = `Your Roster – Week of ${roster.weekStartDate}`;

  try {
    const results = await sendBulkEmail(recipients, subject, (recipient) => {
      const staffShifts = shiftsByStaff[recipient.id] || [];

      // Calculate hours for display (no money)
      const totalMinutes = staffShifts.reduce((sum, s) => {
        const [sh, sm] = s.startTime.split(":").map(Number);
        const [eh, em] = s.endTime.split(":").map(Number);
        return sum + Math.max(0, (eh * 60 + em) - (sh * 60 + sm) - (s.breakMinutes || 0));
      }, 0);
      const totalHours = (totalMinutes / 60).toFixed(1);

      const shiftRows = staffShifts
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((s) => {
          const dayName = new Date(s.date + "T12:00:00").toLocaleDateString("en-AU", {
            weekday: "long",
            day: "numeric",
            month: "short",
          });
          const [sh, sm] = s.startTime.split(":").map(Number);
          const [eh, em] = s.endTime.split(":").map(Number);
          const shiftMins = Math.max(0, (eh * 60 + em) - (sh * 60 + sm) - (s.breakMinutes || 0));
          const shiftHours = (shiftMins / 60).toFixed(1);
          const dayOfWeek = new Date(s.date + "T12:00:00").getDay(); // 0=Sun
          const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
          const rowBg = s.isPublicHoliday ? "#fff7ed" : isWeekend ? "#eff6ff" : "#ffffff";
          const dayTag = s.isPublicHoliday
            ? `<span class="pill pill-red">Public Holiday</span>`
            : dayOfWeek === 0
            ? `<span class="pill pill-orange">Sunday</span>`
            : dayOfWeek === 6
            ? `<span class="pill pill-blue">Saturday</span>`
            : `<span class="pill pill-green">Weekday</span>`;

          return `
            <tr style="background:${rowBg}">
              <td style="font-weight:600">${escHtml(dayName)}</td>
              <td>${escHtml(s.startTime)} – ${escHtml(s.endTime)}</td>
              <td>${s.breakMinutes ? `${s.breakMinutes} min` : "No break"}</td>
              <td style="text-align:center">${shiftHours}h</td>
              <td>${dayTag}</td>
              ${s.note ? `<td style="color:#64748b;font-style:italic">${escHtml(s.note)}</td>` : "<td></td>"}
            </tr>`;
        })
        .join("");

      const bodyHtml = `
        <p style="font-size:14px; color:#475569; margin-bottom:4px;">
          Here is your roster for the week of <strong>${escHtml(weekLabel)}</strong>.
        </p>
        <p style="font-size:13px; color:#64748b; margin-top:0;">
          You have <strong>${staffShifts.length} shift${staffShifts.length !== 1 ? "s" : ""}</strong> this week totalling <strong>${totalHours} hours</strong>.
        </p>
        <table style="margin-top:16px; width:100%; border-collapse:collapse;">
          <thead>
            <tr>
              <th>Day &amp; Date</th>
              <th>Shift</th>
              <th>Break</th>
              <th style="text-align:center">Hours</th>
              <th>Day Type</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>${shiftRows}</tbody>
          <tfoot>
            <tr style="background:#f8fafc; border-top:2px solid #e2e8f0;">
              <td colspan="3" style="font-weight:600; padding:10px 12px; font-size:13px;">Total this week</td>
              <td style="text-align:center; font-weight:700; font-size:15px; color:#1e293b;">${totalHours}h</td>
              <td colspan="2"></td>
            </tr>
          </tfoot>
        </table>
        ${roster.note ? `
        <div style="background:#eff6ff; border-left:4px solid #3b82f6; padding:12px 16px; margin-top:20px; border-radius:0 8px 8px 0;">
          <p style="margin:0; font-size:13px; font-weight:600; color:#1e40af;">Note from management</p>
          <p style="margin:4px 0 0; font-size:13px; color:#1d4ed8;">${escHtml(roster.note)}</p>
        </div>` : ""}
        <p style="margin-top:20px; font-size:12px; color:#94a3b8;">
          If you have any conflicts with this roster or need to swap a shift, please contact your manager as soon as possible.
        </p>`;

      return buildBaseEmail({
        recipientName: recipient.name,
        bodyHtml,
        footerNote: `${roster.branch} branch · Week of ${roster.weekStartDate}`,
      });
    });

    // Mark roster as sent
    replace("rosters", roster.id, {
      ...roster,
      status: "sent",
      sentAt: new Date().toISOString(),
    });

    res.json({
      message: `Roster sent to ${results.sent.length} staff member(s).`,
      ...results,
    });
  } catch (err) {
    res.status(503).json({ error: err.message });
  }
});

export default router;
