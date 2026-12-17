import { Router } from "express";
import bcrypt from "bcryptjs";
import { requireAuth } from "../middleware/auth.js";
import { query } from "../db/pool.js";
import { uuidParam } from "../middleware/validate.js";
import { today } from "../utils/dates.js";
import { config } from "../config/env.js";
import { revokeAllSessions } from "../services/tokenService.js";
import { calculateShiftPay, getPenaltyRatesReference, NATIONAL_MINIMUM_WAGE } from "../utils/penaltyRates.js";

const router = Router();
router.param("id", uuidParam);
router.use(requireAuth);

const VALID_EMPLOYMENT_TYPES = ["full-time", "part-time", "casual"];
const VALID_ROLES = ["barista", "senior-barista", "cashier", "kitchen", "supervisor", "manager", "cleaner"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^(\+61|0)[0-9]{8,9}$/;

function validateStaff(body) {
  const errors = [];
  if (!body.name?.trim()) errors.push("Name is required.");
  if (!body.email?.trim()) errors.push("Email is required.");
  if (body.email && !EMAIL_RE.test(body.email)) errors.push("Invalid email address.");
  if (body.phone && !PHONE_RE.test(body.phone.replace(/\s/g, "")))
    errors.push("Phone must be a valid Australian number (e.g. 0412345678).");
  if (!VALID_EMPLOYMENT_TYPES.includes(body.employmentType))
    errors.push(`employmentType must be one of: ${VALID_EMPLOYMENT_TYPES.join(", ")}`);
  if (!VALID_ROLES.includes(body.role)) errors.push(`role must be one of: ${VALID_ROLES.join(", ")}`);
  if (typeof body.baseHourlyRate !== "number" || body.baseHourlyRate < 0)
    errors.push("baseHourlyRate must be a non-negative number.");
  if (body.baseHourlyRate < NATIONAL_MINIMUM_WAGE)
    errors.push(
      `baseHourlyRate must be at least $${NATIONAL_MINIMUM_WAGE.toFixed(2)} (National Minimum Wage from 1 July 2026).`,
    );
  return errors;
}

function sanitise(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    employmentType: row.employment_type,
    baseHourlyRate: parseFloat(row.base_hourly_rate),
    startDate: row.start_date ?? null,
    emergencyContact: { name: row.emergency_contact_name, phone: row.emergency_contact_phone },
    notes: row.notes,
    branch: row.branch,
    active: row.active,
    tfnHint: row.tfn_last_four ? `***-***-***-${row.tfn_last_four}` : null,
    hasPortalAccess: Boolean(row.password_hash),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// GET /api/staff
router.get("/", async (_req, res) => {
  const { rows } = await query("SELECT * FROM staff WHERE active = TRUE ORDER BY name");
  res.json(rows.map(sanitise));
});

// GET /api/staff/inactive — deactivated staff with work history
router.get("/inactive", async (_req, res) => {
  const { rows } = await query("SELECT * FROM staff WHERE active = FALSE ORDER BY deactivated_at DESC");
  const result = [];
  for (const s of rows) {
    // Get total shifts and hours from roster_shifts
    const { rows: shiftStats } = await query(
      `
      SELECT COUNT(*) AS total_shifts,
        COALESCE(SUM(
          GREATEST(0, (EXTRACT(EPOCH FROM end_time - start_time) / 3600) - (break_minutes::numeric / 60))
        ), 0) AS total_hours
      FROM roster_shifts WHERE staff_id = $1`,
      [s.id],
    );

    const totalShifts = parseInt(shiftStats[0].total_shifts);
    const totalHours = parseFloat(parseFloat(shiftStats[0].total_hours).toFixed(2));
    const estimatedPay = parseFloat((totalHours * parseFloat(s.base_hourly_rate)).toFixed(2));

    result.push({
      ...sanitise(s),
      deactivatedAt: s.deactivated_at,
      totalShifts,
      totalHours,
      estimatedPay,
    });
  }
  res.json(result);
});

// GET /api/staff/roles
router.get("/roles", async (_req, res) => {
  const { rows } = await query("SELECT code FROM branches WHERE active ORDER BY name");
  res.json({
    roles: VALID_ROLES,
    employmentTypes: VALID_EMPLOYMENT_TYPES,
    branches: rows.map((row) => row.code),
    minimumHourlyRate: NATIONAL_MINIMUM_WAGE,
  });
});

// GET /api/staff/meta/penalty-rates
router.get("/meta/penalty-rates", (_req, res) => {
  res.json(getPenaltyRatesReference());
});

// GET /api/staff/:id
router.get("/:id", async (req, res) => {
  const { rows } = await query("SELECT * FROM staff WHERE id = $1 AND active = TRUE", [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: "Staff member not found." });
  res.json(sanitise(rows[0]));
});

// POST /api/staff
router.post("/", async (req, res) => {
  const {
    name,
    email,
    phone,
    role,
    employmentType,
    baseHourlyRate,
    startDate,
    tfnLastFour,
    emergencyContactName,
    emergencyContactPhone,
    notes,
    branch,
    password,
  } = req.body;

  const errors = validateStaff({ name, email, phone, role, employmentType, baseHourlyRate });
  if (password !== undefined && password !== "" && password.length < 8)
    errors.push("Portal password must be at least 8 characters.");
  if (errors.length) return res.status(400).json({ error: errors.join(" ") });

  const existing = await query("SELECT id, active FROM staff WHERE email = $1", [email.toLowerCase()]);

  if (existing.rows.length && existing.rows[0].active) {
    return res.status(409).json({ error: "A staff member with this email already exists." });
  }

  const passwordHash = password ? await bcrypt.hash(password, config.auth.bcryptRounds) : null;

  // If deactivated staff exists with same email, reactivate with updated details
  if (existing.rows.length && !existing.rows[0].active) {
    const { rows } = await query(
      `
      UPDATE staff SET name=$2, phone=$3, role=$4, employment_type=$5, base_hourly_rate=$6,
        start_date=$7, tfn_last_four=$8, emergency_contact_name=$9, emergency_contact_phone=$10,
        notes=$11, branch=$12, password_hash=COALESCE($13, password_hash),
        active=TRUE, deactivated_at=NULL
      WHERE id=$1 RETURNING *`,
      [
        existing.rows[0].id,
        name.trim(),
        phone?.trim() || null,
        role,
        employmentType,
        parseFloat(baseHourlyRate),
        startDate || today(),
        tfnLastFour?.trim() || null,
        emergencyContactName?.trim() || null,
        emergencyContactPhone?.trim() || null,
        notes?.trim() || null,
        branch || "CBD",
        passwordHash,
      ],
    );
    return res.status(201).json(sanitise(rows[0]));
  }

  const { rows } = await query(
    `
    INSERT INTO staff (name, email, phone, role, employment_type, base_hourly_rate, start_date,
      tfn_last_four, emergency_contact_name, emergency_contact_phone, notes, branch, password_hash)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
    [
      name.trim(),
      email.trim().toLowerCase(),
      phone?.trim() || null,
      role,
      employmentType,
      parseFloat(baseHourlyRate),
      startDate || today(),
      tfnLastFour?.trim() || null,
      emergencyContactName?.trim() || null,
      emergencyContactPhone?.trim() || null,
      notes?.trim() || null,
      branch || "CBD",
      passwordHash,
    ],
  );
  res.status(201).json(sanitise(rows[0]));
});

// PUT /api/staff/:id
router.put("/:id", async (req, res) => {
  const { rows: existing } = await query("SELECT * FROM staff WHERE id = $1 AND active = TRUE", [
    req.params.id,
  ]);
  if (!existing.length) return res.status(404).json({ error: "Staff member not found." });
  const s = existing[0];

  const {
    name,
    phone,
    role,
    employmentType,
    baseHourlyRate,
    startDate,
    tfnLastFour,
    emergencyContactName,
    emergencyContactPhone,
    notes,
    branch,
  } = req.body;

  const merged = {
    name: name ?? s.name,
    email: s.email,
    phone: phone ?? s.phone,
    role: role ?? s.role,
    employmentType: employmentType ?? s.employment_type,
    baseHourlyRate: baseHourlyRate ?? parseFloat(s.base_hourly_rate),
  };
  const errors = validateStaff(merged);
  if (errors.length) return res.status(400).json({ error: errors.join(" ") });

  const { rows } = await query(
    `
    UPDATE staff SET
      name = COALESCE($2, name), phone = $3, role = COALESCE($4, role),
      employment_type = COALESCE($5, employment_type), base_hourly_rate = COALESCE($6, base_hourly_rate),
      start_date = COALESCE($7, start_date), tfn_last_four = $8,
      emergency_contact_name = $9, emergency_contact_phone = $10,
      notes = $11, branch = COALESCE($12, branch)
    WHERE id = $1 RETURNING *`,
    [
      req.params.id,
      name?.trim(),
      phone !== undefined ? phone?.trim() || null : s.phone,
      role,
      employmentType,
      baseHourlyRate !== undefined ? parseFloat(baseHourlyRate) : null,
      startDate,
      tfnLastFour !== undefined ? tfnLastFour?.trim() || null : s.tfn_last_four,
      emergencyContactName !== undefined ? emergencyContactName?.trim() || null : s.emergency_contact_name,
      emergencyContactPhone !== undefined ? emergencyContactPhone?.trim() || null : s.emergency_contact_phone,
      notes !== undefined ? notes?.trim() || null : s.notes,
      branch,
    ],
  );
  res.json(sanitise(rows[0]));
});

// PUT /api/staff/:id/password
router.put("/:id/password", async (req, res) => {
  const { rows } = await query("SELECT id FROM staff WHERE id = $1 AND active = TRUE", [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: "Staff member not found." });

  const { password } = req.body;
  if (!password) {
    await query("UPDATE staff SET password_hash = NULL WHERE id = $1", [req.params.id]);
    await revokeAllSessions("staff", req.params.id);
    return res.json({ message: "Portal access removed." });
  }
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });

  const hash = await bcrypt.hash(password, config.auth.bcryptRounds);
  await query("UPDATE staff SET password_hash = $2 WHERE id = $1", [req.params.id, hash]);
  // A new password signs the staff member out everywhere.
  await revokeAllSessions("staff", req.params.id);
  return res.json({ message: "Portal password updated." });
});

// DELETE /api/staff/:id
router.delete("/:id", async (req, res) => {
  const { rows } = await query("SELECT id FROM staff WHERE id = $1 AND active = TRUE", [req.params.id]);
  if (!rows.length) return res.status(404).json({ error: "Staff member not found." });

  await query("UPDATE staff SET active = FALSE, deactivated_at = NOW() WHERE id = $1", [req.params.id]);
  await revokeAllSessions("staff", req.params.id);
  res.json({ message: "Staff member deactivated successfully." });
});

// GET /api/staff/:id/pay
router.get("/:id/pay", async (req, res) => {
  const { rows: staffRows } = await query("SELECT * FROM staff WHERE id = $1 AND active = TRUE", [
    req.params.id,
  ]);
  if (!staffRows.length) return res.status(404).json({ error: "Staff member not found." });
  const staff = staffRows[0];

  const { startDate, endDate } = req.query;
  if (!startDate || !endDate)
    return res.status(400).json({ error: "startDate and endDate query params are required." });

  const { rows: shifts } = await query(
    `SELECT * FROM roster_shifts WHERE staff_id = $1 AND date >= $2 AND date <= $3 ORDER BY date`,
    [staff.id, startDate, endDate],
  );

  const payBreakdown = shifts.map((s) =>
    calculateShiftPay({
      date: s.date,
      startTime: s.start_time.slice(0, 5),
      endTime: s.end_time.slice(0, 5),
      breakMinutes: s.break_minutes || 0,
      baseHourlyRate: parseFloat(staff.base_hourly_rate),
      employmentType: staff.employment_type,
    }),
  );

  const totalGross = payBreakdown.reduce((sum, s) => sum + s.grossPay, 0);
  const totalHours = payBreakdown.reduce((sum, s) => sum + s.hoursWorked, 0);
  const totalPenalty = payBreakdown.reduce((sum, s) => sum + s.penaltyPay, 0);

  res.json({
    staff: sanitise(staff),
    period: { startDate, endDate },
    shifts: payBreakdown,
    summary: {
      totalShifts: payBreakdown.length,
      totalHours: parseFloat(totalHours.toFixed(2)),
      totalGross: parseFloat(totalGross.toFixed(2)),
      totalOrdinaryPay: parseFloat((totalGross - totalPenalty).toFixed(2)),
      totalPenaltyPay: parseFloat(totalPenalty.toFixed(2)),
    },
  });
});

export default router;
