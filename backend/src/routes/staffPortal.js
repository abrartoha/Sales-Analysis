import { Router } from "express";
import { requireStaffAuth } from "../middleware/auth.js";
import { query } from "../db/pool.js";

const router = Router();
router.use(requireStaffAuth);

const VALID_REASONS = ["annual-leave", "sick-leave", "personal", "other"];

function fmtDate(d) { return d instanceof Date ? d.toISOString().slice(0, 10) : d; }
function fmtTime(t) { return typeof t === "string" ? t.slice(0, 5) : t; }

// GET /api/staff-portal/me
router.get("/me", async (req, res) => {
  try {
    const { rows } = await query("SELECT * FROM staff WHERE id = $1 AND active = TRUE", [req.staff.sub]);
    if (!rows.length) return res.status(404).json({ error: "Staff not found." });
    const s = rows[0];
    res.json({
      id: s.id, name: s.name, email: s.email, phone: s.phone, role: s.role,
      employmentType: s.employment_type, branch: s.branch,
      tfnHint: s.tfn_last_four ? `***-***-***-${s.tfn_last_four}` : null,
      createdAt: s.created_at,
    });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// GET /api/staff-portal/roster
router.get("/roster", async (req, res) => {
  try {
    const staffId = req.staff.sub;
    const today = new Date().toISOString().slice(0, 10);

    const { rows: shifts } = await query(`
      SELECT rs.*, r.week_start_date, r.week_end_date, r.sent_at, r.note AS roster_note
      FROM roster_shifts rs JOIN rosters r ON rs.roster_id = r.id
      WHERE rs.staff_id = $1 AND r.status = 'sent'
      ORDER BY rs.date`, [staffId]);

    const rosterMap = {};
    for (const s of shifts) {
      const key = s.roster_id;
      if (!rosterMap[key]) {
        rosterMap[key] = {
          rosterId: s.roster_id,
          weekStartDate: fmtDate(s.week_start_date),
          weekEndDate: fmtDate(s.week_end_date),
          sentAt: s.sent_at,
          note: s.roster_note || null,
          shifts: [],
        };
      }
      rosterMap[key].shifts.push({
        id: s.id, date: fmtDate(s.date), startTime: fmtTime(s.start_time), endTime: fmtTime(s.end_time),
        breakMinutes: s.break_minutes, isPublicHoliday: s.is_public_holiday,
        holidayName: s.holiday_name, note: s.note,
      });
    }

    const all = Object.values(rosterMap);
    const upcoming = all.filter((r) => r.weekEndDate >= today).sort((a, b) => a.weekStartDate.localeCompare(b.weekStartDate));
    const past = all.filter((r) => r.weekEndDate < today).sort((a, b) => b.weekStartDate.localeCompare(a.weekStartDate));

    res.json({ upcoming, past });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// GET /api/staff-portal/availability
router.get("/availability", async (req, res) => {
  try {
    const { rows } = await query(
      "SELECT * FROM availability_submissions WHERE staff_id = $1 ORDER BY submitted_at DESC",
      [req.staff.sub]
    );
    res.json(rows.map((s) => ({
      id: s.id, staffId: s.staff_id, staffName: s.staff_name, type: s.type,
      dateFrom: fmtDate(s.date_from), dateTo: fmtDate(s.date_to),
      reason: s.reason, notes: s.notes, status: s.status,
      submittedAt: s.submitted_at, reviewedAt: s.reviewed_at,
      createdAt: s.created_at, updatedAt: s.updated_at,
    })));
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// POST /api/staff-portal/availability
router.post("/availability", async (req, res) => {
  const staffId = req.staff.sub;
  const { type, dateFrom, dateTo, reason, notes } = req.body;

  if (!["available", "unavailable"].includes(type)) return res.status(400).json({ error: "type must be 'available' or 'unavailable'." });
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateFrom || !dateRe.test(dateFrom)) return res.status(400).json({ error: "dateFrom is required (YYYY-MM-DD)." });
  if (!dateTo || !dateRe.test(dateTo)) return res.status(400).json({ error: "dateTo is required (YYYY-MM-DD)." });
  if (dateTo < dateFrom) return res.status(400).json({ error: "dateTo must be on or after dateFrom." });

  let resolvedReason = null;
  if (type === "unavailable") {
    if (reason && !VALID_REASONS.includes(reason)) return res.status(400).json({ error: `reason must be one of: ${VALID_REASONS.join(", ")}` });
    resolvedReason = reason || null;
  }

  try {
    const { rows: staffRows } = await query("SELECT name FROM staff WHERE id = $1 AND active = TRUE", [staffId]);
    if (!staffRows.length) return res.status(404).json({ error: "Staff not found." });

    const overlap = await query(
      "SELECT id, date_from, date_to FROM availability_submissions WHERE staff_id = $1 AND status = 'pending' AND date_from <= $3 AND date_to >= $2",
      [staffId, dateFrom, dateTo]
    );
    if (overlap.rows.length) {
      const o = overlap.rows[0];
      return res.status(409).json({ error: `You already have a pending submission overlapping ${fmtDate(o.date_from)} – ${fmtDate(o.date_to)}. Cancel it first.` });
    }

    const { rows } = await query(`
      INSERT INTO availability_submissions (staff_id, staff_name, type, date_from, date_to, reason, notes, status)
      VALUES ($1,$2,$3,$4,$5,$6,$7,'pending') RETURNING *`,
      [staffId, staffRows[0].name, type, dateFrom, dateTo, resolvedReason, notes ? String(notes).slice(0, 400) : null]
    );

    const s = rows[0];
    res.status(201).json({
      id: s.id, staffId: s.staff_id, staffName: s.staff_name, type: s.type,
      dateFrom: fmtDate(s.date_from), dateTo: fmtDate(s.date_to),
      reason: s.reason, notes: s.notes, status: s.status,
      submittedAt: s.submitted_at, createdAt: s.created_at,
    });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

// DELETE /api/staff-portal/availability/:id
router.delete("/availability/:id", async (req, res) => {
  try {
    const { rows } = await query("SELECT * FROM availability_submissions WHERE id = $1", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Submission not found." });
    if (rows[0].staff_id !== req.staff.sub) return res.status(403).json({ error: "Not your submission." });
    if (rows[0].status !== "pending") return res.status(400).json({ error: "Only pending submissions can be cancelled." });

    await query("UPDATE availability_submissions SET status = 'cancelled' WHERE id = $1", [req.params.id]);
    res.json({ message: "Submission cancelled." });
  } catch (err) { console.error(err.message); res.status(500).json({ error: "Internal server error." }); }
});

export default router;
