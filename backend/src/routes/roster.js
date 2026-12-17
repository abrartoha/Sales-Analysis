import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { query, getClient } from "../db/pool.js";
import { calculateShiftPay } from "../utils/penaltyRates.js";
import { isPublicHoliday } from "../utils/holidays.js";
import { sendBulkEmail, buildBaseEmail, escHtml } from "../utils/mailer.js";

const router = Router();
router.use(requireAuth);

function getMondayOfWeek(dateStr) {
  const d = new Date(dateStr + "T12:00:00");
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

function getSundayOfWeek(mondayStr) {
  const d = new Date(mondayStr + "T12:00:00");
  d.setDate(d.getDate() + 6);
  return d.toISOString().slice(0, 10);
}

function fmtDate(d) { return d instanceof Date ? d.toISOString().slice(0, 10) : d; }
function fmtTime(t) { return typeof t === "string" ? t.slice(0, 5) : t; }

function mapShift(row) {
  return {
    id: row.id,
    staffId: row.staff_id,
    staffName: row.staff_name,
    date: fmtDate(row.date),
    startTime: fmtTime(row.start_time),
    endTime: fmtTime(row.end_time),
    breakMinutes: row.break_minutes,
    isPublicHoliday: row.is_public_holiday,
    holidayName: row.holiday_name,
    note: row.note,
  };
}

function mapRoster(row) {
  return {
    id: row.id,
    weekStartDate: fmtDate(row.week_start_date),
    weekEndDate: fmtDate(row.week_end_date),
    branch: row.branch,
    status: row.status,
    note: row.note,
    sentAt: row.sent_at,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function getShiftsForRoster(rosterId) {
  const { rows } = await query("SELECT * FROM roster_shifts WHERE roster_id = $1 ORDER BY date, start_time", [rosterId]);
  return rows.map(mapShift);
}

async function getStaffMap() {
  const { rows } = await query("SELECT * FROM staff WHERE active = TRUE");
  return Object.fromEntries(rows.map((s) => [s.id, s]));
}

function enrichShifts(shifts, staffMap) {
  return shifts.map((shift) => {
    const member = staffMap[shift.staffId];
    if (!member) return { ...shift, pay: null };
    return {
      ...shift,
      pay: calculateShiftPay({
        date: shift.date, startTime: shift.startTime, endTime: shift.endTime,
        breakMinutes: shift.breakMinutes || 0,
        baseHourlyRate: parseFloat(member.base_hourly_rate),
        employmentType: member.employment_type,
      }),
    };
  });
}

function computePaySummary(shifts, staffMap) {
  let totalGross = 0, totalHours = 0, totalOrdinary = 0, totalPenalty = 0;
  const byStaff = {};

  for (const shift of shifts) {
    const member = staffMap[shift.staffId];
    if (!member) continue;
    const pay = calculateShiftPay({
      date: shift.date, startTime: shift.startTime, endTime: shift.endTime,
      breakMinutes: shift.breakMinutes || 0,
      baseHourlyRate: parseFloat(member.base_hourly_rate),
      employmentType: member.employment_type,
    });
    totalGross += pay.grossPay; totalHours += pay.hoursWorked;
    totalOrdinary += pay.ordinaryPay; totalPenalty += pay.penaltyPay;

    if (!byStaff[shift.staffId]) {
      byStaff[shift.staffId] = {
        staffId: shift.staffId, name: member.name, role: member.role,
        employmentType: member.employment_type,
        baseHourlyRate: parseFloat(member.base_hourly_rate),
        hours: 0, grossPay: 0, shifts: 0,
      };
    }
    byStaff[shift.staffId].hours += pay.hoursWorked;
    byStaff[shift.staffId].grossPay += pay.grossPay;
    byStaff[shift.staffId].shifts += 1;
  }

  for (const s of Object.values(byStaff)) {
    s.hours = parseFloat(s.hours.toFixed(2));
    s.grossPay = parseFloat(s.grossPay.toFixed(2));
  }

  return {
    totalShifts: shifts.length,
    totalHours: parseFloat(totalHours.toFixed(2)),
    totalGross: parseFloat(totalGross.toFixed(2)),
    totalOrdinaryPay: parseFloat(totalOrdinary.toFixed(2)),
    totalPenaltyPay: parseFloat(totalPenalty.toFixed(2)),
    byStaff: Object.values(byStaff),
  };
}

// GET /api/roster
router.get("/", async (_req, res) => {
  try {
    const { rows: rosters } = await query(`
      SELECT r.*,
        (SELECT COUNT(*) FROM roster_shifts WHERE roster_id = r.id) AS shift_count,
        (SELECT COUNT(DISTINCT staff_id) FROM roster_shifts WHERE roster_id = r.id) AS staff_count
      FROM rosters r ORDER BY r.week_start_date DESC LIMIT 20`);
    res.json(rosters.map((r) => ({
      ...mapRoster(r), shiftCount: parseInt(r.shift_count), staffCount: parseInt(r.staff_count),
    })));
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// GET /api/roster/current
router.get("/current", async (req, res) => {
  try {
    const targetDate = req.query.monday && /^\d{4}-\d{2}-\d{2}$/.test(req.query.monday)
      ? req.query.monday : new Date().toISOString().slice(0, 10);
    const monday = getMondayOfWeek(targetDate);

    const { rows } = await query("SELECT * FROM rosters WHERE week_start_date = $1 LIMIT 1", [monday]);
    if (!rows.length) {
      return res.json({ exists: false, weekStartDate: monday, weekEndDate: getSundayOfWeek(monday) });
    }

    const roster = mapRoster(rows[0]);
    const shifts = await getShiftsForRoster(roster.id);
    const staffMap = await getStaffMap();
    roster.shifts = enrichShifts(shifts, staffMap);
    res.json({ exists: true, roster, paySummary: computePaySummary(shifts, staffMap) });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// POST /api/roster
router.post("/", async (req, res) => {
  const { weekStartDate, branch } = req.body;
  if (!weekStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(weekStartDate))
    return res.status(400).json({ error: "weekStartDate is required (YYYY-MM-DD)." });

  const monday = getMondayOfWeek(weekStartDate);
  try {
    const existing = await query(
      "SELECT id FROM rosters WHERE week_start_date = $1 AND branch = $2",
      [monday, branch || "CBD"]
    );
    if (existing.rows.length) return res.status(409).json({ error: "A roster for this week already exists.", existingId: existing.rows[0].id });

    const { rows } = await query(
      `INSERT INTO rosters (week_start_date, week_end_date, branch, status) VALUES ($1,$2,$3,'draft') RETURNING *`,
      [monday, getSundayOfWeek(monday), branch || "CBD"]
    );
    const roster = mapRoster(rows[0]);
    roster.shifts = [];
    res.status(201).json(roster);
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// GET /api/roster/:id
router.get("/:id", async (req, res) => {
  try {
    const { rows } = await query("SELECT * FROM rosters WHERE id = $1", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Roster not found." });

    const roster = mapRoster(rows[0]);
    const shifts = await getShiftsForRoster(roster.id);
    const staffMap = await getStaffMap();
    roster.shifts = enrichShifts(shifts, staffMap);
    res.json({ roster, paySummary: computePaySummary(shifts, staffMap) });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// PUT /api/roster/:id
router.put("/:id", async (req, res) => {
  try {
    const { rows: existing } = await query("SELECT * FROM rosters WHERE id = $1", [req.params.id]);
    if (!existing.length) return res.status(404).json({ error: "Roster not found." });

    const { branch, status, note } = req.body;
    if (status && !["draft", "published", "sent"].includes(status))
      return res.status(400).json({ error: "status must be one of: draft, published, sent" });

    const { rows } = await query(`
      UPDATE rosters SET branch = COALESCE($2, branch), status = COALESCE($3, status), note = $4
      WHERE id = $1 RETURNING *`,
      [req.params.id, branch, status, note !== undefined ? (note?.trim() || "") : existing[0].note]
    );
    const roster = mapRoster(rows[0]);
    roster.shifts = await getShiftsForRoster(roster.id);
    res.json(roster);
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// POST /api/roster/:id/shifts
router.post("/:id/shifts", async (req, res) => {
  try {
    const { rows: rosterRows } = await query("SELECT * FROM rosters WHERE id = $1", [req.params.id]);
    if (!rosterRows.length) return res.status(404).json({ error: "Roster not found." });
    const roster = rosterRows[0];

    const { staffId, date, startTime, endTime, breakMinutes, note } = req.body;
    if (!staffId || !date || !startTime || !endTime)
      return res.status(400).json({ error: "staffId, date, startTime, endTime are required." });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
      return res.status(400).json({ error: "date must be YYYY-MM-DD." });

    const wStart = fmtDate(roster.week_start_date);
    const wEnd = fmtDate(roster.week_end_date);
    if (date < wStart || date > wEnd)
      return res.status(400).json({ error: `date must be within roster week (${wStart} – ${wEnd}).` });

    const { rows: staffRows } = await query("SELECT * FROM staff WHERE id = $1 AND active = TRUE", [staffId]);
    if (!staffRows.length) return res.status(404).json({ error: "Staff member not found." });

    const overlap = await query(
      "SELECT id FROM roster_shifts WHERE roster_id = $1 AND staff_id = $2 AND date = $3",
      [req.params.id, staffId, date]
    );
    if (overlap.rows.length) return res.status(409).json({ error: "This staff member already has a shift on this day." });

    const holiday = isPublicHoliday(date);
    const { rows: shiftRows } = await query(`
      INSERT INTO roster_shifts (roster_id, staff_id, staff_name, date, start_time, end_time, break_minutes, is_public_holiday, holiday_name, note)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [req.params.id, staffId, staffRows[0].name, date, startTime, endTime,
        parseInt(breakMinutes || 0), holiday.isHoliday, holiday.name || null, note?.trim() || null]
    );

    await query("UPDATE rosters SET updated_at = NOW() WHERE id = $1", [req.params.id]);

    const staffMap = await getStaffMap();
    const enrichedShift = enrichShifts([mapShift(shiftRows[0])], staffMap)[0];
    const allShifts = await getShiftsForRoster(req.params.id);
    const rosterMapped = mapRoster((await query("SELECT * FROM rosters WHERE id = $1", [req.params.id])).rows[0]);
    rosterMapped.shifts = allShifts;

    res.status(201).json({ shift: enrichedShift, roster: rosterMapped });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// PUT /api/roster/:id/shifts/:shiftId
router.put("/:id/shifts/:shiftId", async (req, res) => {
  try {
    const { rows: shiftRows } = await query(
      "SELECT * FROM roster_shifts WHERE id = $1 AND roster_id = $2", [req.params.shiftId, req.params.id]
    );
    if (!shiftRows.length) return res.status(404).json({ error: "Shift not found." });

    const { startTime, endTime, breakMinutes, note } = req.body;
    const { rows: updated } = await query(`
      UPDATE roster_shifts SET
        start_time = COALESCE($2, start_time), end_time = COALESCE($3, end_time),
        break_minutes = COALESCE($4, break_minutes), note = $5
      WHERE id = $1 RETURNING *`,
      [req.params.shiftId, startTime, endTime,
        breakMinutes !== undefined ? parseInt(breakMinutes) : null,
        note !== undefined ? (note?.trim() || null) : shiftRows[0].note]
    );

    await query("UPDATE rosters SET updated_at = NOW() WHERE id = $1", [req.params.id]);

    const staffMap = await getStaffMap();
    const enrichedShift = enrichShifts([mapShift(updated[0])], staffMap)[0];
    const rosterMapped = mapRoster((await query("SELECT * FROM rosters WHERE id = $1", [req.params.id])).rows[0]);
    rosterMapped.shifts = await getShiftsForRoster(req.params.id);

    res.json({ shift: enrichedShift, roster: rosterMapped });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// DELETE /api/roster/:id/shifts/:shiftId
router.delete("/:id/shifts/:shiftId", async (req, res) => {
  try {
    const result = await query(
      "DELETE FROM roster_shifts WHERE id = $1 AND roster_id = $2", [req.params.shiftId, req.params.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Shift not found." });

    await query("UPDATE rosters SET updated_at = NOW() WHERE id = $1", [req.params.id]);
    const rosterMapped = mapRoster((await query("SELECT * FROM rosters WHERE id = $1", [req.params.id])).rows[0]);
    rosterMapped.shifts = await getShiftsForRoster(req.params.id);
    res.json({ message: "Shift removed.", roster: rosterMapped });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// POST /api/roster/:id/publish
router.post("/:id/publish", async (req, res) => {
  try {
    const { rows } = await query("SELECT * FROM rosters WHERE id = $1", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Roster not found." });
    if (rows[0].status === "sent") return res.status(409).json({ error: "Roster has already been sent." });

    const { rows: updated } = await query(
      "UPDATE rosters SET status = 'published', published_at = NOW() WHERE id = $1 RETURNING *", [req.params.id]
    );
    const roster = mapRoster(updated[0]);
    roster.shifts = await getShiftsForRoster(roster.id);
    res.json({ message: "Roster published.", roster });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// POST /api/roster/:id/send
router.post("/:id/send", async (req, res) => {
  try {
    const { rows: rosterRows } = await query("SELECT * FROM rosters WHERE id = $1", [req.params.id]);
    if (!rosterRows.length) return res.status(404).json({ error: "Roster not found." });

    const shifts = await getShiftsForRoster(req.params.id);
    if (!shifts.length) return res.status(400).json({ error: "Roster has no shifts to send." });

    // Auto-publish if draft
    if (rosterRows[0].status === "draft") {
      await query("UPDATE rosters SET status = 'published', published_at = NOW() WHERE id = $1", [req.params.id]);
    }

    const staffMap = await getStaffMap();

    const shiftsByStaff = {};
    for (const shift of shifts) {
      if (!shiftsByStaff[shift.staffId]) shiftsByStaff[shift.staffId] = [];
      shiftsByStaff[shift.staffId].push(shift);
    }

    const roster = mapRoster(rosterRows[0]);
    const recipients = Object.keys(shiftsByStaff)
      .map((id) => staffMap[id])
      .filter(Boolean)
      .map((s) => ({ email: s.email, name: s.name, id: s.id }));

    if (!recipients.length) return res.status(400).json({ error: "No valid staff email addresses found." });

    const weekLabel = `${roster.weekStartDate} to ${roster.weekEndDate}`;
    const subject = `Your Roster – Week of ${roster.weekStartDate}`;

    const results = await sendBulkEmail(recipients, subject, (recipient) => {
      const staffShifts = shiftsByStaff[recipient.id] || [];
      const totalMinutes = staffShifts.reduce((sum, s) => {
        const [sh, sm] = s.startTime.split(":").map(Number);
        const [eh, em] = s.endTime.split(":").map(Number);
        return sum + Math.max(0, (eh * 60 + em) - (sh * 60 + sm) - (s.breakMinutes || 0));
      }, 0);
      const totalHours = (totalMinutes / 60).toFixed(1);

      const shiftRows = staffShifts
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((s) => {
          const dayName = new Date(s.date + "T12:00:00").toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "short" });
          const [sh, sm] = s.startTime.split(":").map(Number);
          const [eh, em] = s.endTime.split(":").map(Number);
          const shiftMins = Math.max(0, (eh * 60 + em) - (sh * 60 + sm) - (s.breakMinutes || 0));
          const shiftHrs = (shiftMins / 60).toFixed(1);
          const dayOfWeek = new Date(s.date + "T12:00:00").getDay();
          const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
          const rowBg = s.isPublicHoliday ? "#fff7ed" : isWeekend ? "#eff6ff" : "#ffffff";
          const dayTag = s.isPublicHoliday ? `<span class="pill pill-red">Public Holiday</span>`
            : dayOfWeek === 0 ? `<span class="pill pill-orange">Sunday</span>`
            : dayOfWeek === 6 ? `<span class="pill pill-blue">Saturday</span>`
            : `<span class="pill pill-green">Weekday</span>`;
          return `<tr style="background:${rowBg}">
            <td style="font-weight:600">${escHtml(dayName)}</td>
            <td>${escHtml(s.startTime)} – ${escHtml(s.endTime)}</td>
            <td>${s.breakMinutes ? `${s.breakMinutes} min` : "No break"}</td>
            <td style="text-align:center">${shiftHrs}h</td>
            <td>${dayTag}</td>
            ${s.note ? `<td style="color:#64748b;font-style:italic">${escHtml(s.note)}</td>` : "<td></td>"}
          </tr>`;
        }).join("");

      const bodyHtml = `
        <p style="font-size:14px; color:#475569; margin-bottom:4px;">Here is your roster for the week of <strong>${escHtml(weekLabel)}</strong>.</p>
        <p style="font-size:13px; color:#64748b; margin-top:0;">You have <strong>${staffShifts.length} shift${staffShifts.length !== 1 ? "s" : ""}</strong> this week totalling <strong>${totalHours} hours</strong>.</p>
        <table style="margin-top:16px; width:100%; border-collapse:collapse;">
          <thead><tr><th>Day &amp; Date</th><th>Shift</th><th>Break</th><th style="text-align:center">Hours</th><th>Day Type</th><th>Note</th></tr></thead>
          <tbody>${shiftRows}</tbody>
          <tfoot><tr style="background:#f8fafc; border-top:2px solid #e2e8f0;">
            <td colspan="3" style="font-weight:600; padding:10px 12px; font-size:13px;">Total this week</td>
            <td style="text-align:center; font-weight:700; font-size:15px; color:#1e293b;">${totalHours}h</td>
            <td colspan="2"></td>
          </tr></tfoot>
        </table>
        ${roster.note ? `<div style="background:#eff6ff; border-left:4px solid #3b82f6; padding:12px 16px; margin-top:20px; border-radius:0 8px 8px 0;"><p style="margin:0; font-size:13px; font-weight:600; color:#1e40af;">Note from management</p><p style="margin:4px 0 0; font-size:13px; color:#1d4ed8;">${escHtml(roster.note)}</p></div>` : ""}
        <p style="margin-top:20px; font-size:12px; color:#94a3b8;">If you have any conflicts with this roster, please contact your manager as soon as possible.</p>`;

      return buildBaseEmail({ recipientName: recipient.name, bodyHtml, footerNote: `${roster.branch} branch · Week of ${roster.weekStartDate}` });
    });

    await query("UPDATE rosters SET status = 'sent', sent_at = NOW() WHERE id = $1", [req.params.id]);

    res.json({ message: `Roster sent to ${results.sent.length} staff member(s).`, ...results });
  } catch (err) { console.error(err.message); res.status(503).json({ error: err.message }); }
});

export default router;
