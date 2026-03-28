/**
 * Staff Management Routes
 * All endpoints require authentication.
 *
 * GET    /api/staff              — list all active staff
 * POST   /api/staff              — create staff member
 * GET    /api/staff/:id          — get staff by id
 * PUT    /api/staff/:id          — update staff
 * DELETE /api/staff/:id          — deactivate staff (soft delete)
 * GET    /api/staff/:id/pay      — calculate pay for a date range
 * GET    /api/staff/roles        — list available roles
 */

import { Router } from "express";
import { randomUUID } from "crypto";
import bcrypt from "bcryptjs";
import { requireAuth } from "../middleware/auth.js";
import { getAll, getById, insert, update, findOne } from "../data/fileStore.js";
import { calculateShiftPay, getPenaltyRatesReference } from "../utils/penaltyRates.js";

const router = Router();
router.use(requireAuth);

// ─── Validation helpers ────────────────────────────────────────────────────────

const VALID_EMPLOYMENT_TYPES = ["full-time", "part-time", "casual"];
const VALID_ROLES = ["barista", "senior-barista", "cashier", "kitchen", "supervisor", "manager", "cleaner"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^(\+61|0)[0-9]{8,9}$/; // AU phone format

function validateStaff(body) {
  const errors = [];

  if (!body.name?.trim()) errors.push("Name is required.");
  if (!body.email?.trim()) errors.push("Email is required.");
  if (body.email && !EMAIL_RE.test(body.email)) errors.push("Invalid email address.");
  if (body.phone && !PHONE_RE.test(body.phone.replace(/\s/g, "")))
    errors.push("Phone must be a valid Australian number (e.g. 0412345678).");
  if (!VALID_EMPLOYMENT_TYPES.includes(body.employmentType))
    errors.push(`employmentType must be one of: ${VALID_EMPLOYMENT_TYPES.join(", ")}`);
  if (!VALID_ROLES.includes(body.role))
    errors.push(`role must be one of: ${VALID_ROLES.join(", ")}`);
  if (typeof body.baseHourlyRate !== "number" || body.baseHourlyRate < 0)
    errors.push("baseHourlyRate must be a non-negative number.");
  if (body.baseHourlyRate < 23.23)
    errors.push("baseHourlyRate must be at least $23.23 (AU national minimum wage 2024-25).");

  return errors;
}

// ─── GET /api/staff ────────────────────────────────────────────────────────────
router.get("/", (_req, res) => {
  const staff = getAll("staff")
    .filter((s) => s.active !== false)
    .map(sanitiseStaff);
  res.json(staff);
});

// ─── GET /api/staff/roles ──────────────────────────────────────────────────────
router.get("/roles", (_req, res) => {
  res.json({
    roles: VALID_ROLES,
    employmentTypes: VALID_EMPLOYMENT_TYPES,
  });
});

// ─── GET /api/staff/:id ────────────────────────────────────────────────────────
router.get("/:id", (req, res) => {
  const staff = getById("staff", req.params.id);
  if (!staff || staff.active === false)
    return res.status(404).json({ error: "Staff member not found." });
  res.json(sanitiseStaff(staff));
});

// ─── POST /api/staff ───────────────────────────────────────────────────────────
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
    password, // optional — enables staff portal login
  } = req.body;

  const body = { name, email, phone, role, employmentType, baseHourlyRate };
  const errors = validateStaff(body);
  if (password !== undefined && password !== "" && password.length < 8) {
    errors.push("Portal password must be at least 8 characters.");
  }
  if (errors.length) return res.status(400).json({ error: errors.join(" ") });

  // Check email uniqueness (among active staff)
  const existing = findOne("staff", (s) => s.email.toLowerCase() === email.toLowerCase() && s.active !== false);
  if (existing) return res.status(409).json({ error: "A staff member with this email already exists." });

  const passwordHash = password ? await bcrypt.hash(password, 12) : null;

  const doc = insert("staff", {
    id: randomUUID(),
    name: name.trim(),
    email: email.trim().toLowerCase(),
    phone: phone?.trim() || null,
    role,
    employmentType,
    baseHourlyRate: parseFloat(baseHourlyRate),
    startDate: startDate || new Date().toISOString().slice(0, 10),
    tfnLastFour: tfnLastFour?.trim() || null,
    emergencyContact: {
      name: emergencyContactName?.trim() || null,
      phone: emergencyContactPhone?.trim() || null,
    },
    notes: notes?.trim() || null,
    branch: branch || "CBD",
    active: true,
    passwordHash,
  });

  res.status(201).json(sanitiseStaff(doc));
});

// ─── PUT /api/staff/:id ────────────────────────────────────────────────────────
router.put("/:id", (req, res) => {
  const existing = getById("staff", req.params.id);
  if (!existing || existing.active === false)
    return res.status(404).json({ error: "Staff member not found." });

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

  // Validate only the fields being updated
  const merged = {
    name: name ?? existing.name,
    email: existing.email, // email is immutable after creation
    phone: phone ?? existing.phone,
    role: role ?? existing.role,
    employmentType: employmentType ?? existing.employmentType,
    baseHourlyRate: baseHourlyRate ?? existing.baseHourlyRate,
  };
  const errors = validateStaff(merged);
  if (errors.length) return res.status(400).json({ error: errors.join(" ") });

  const updated = update("staff", req.params.id, {
    ...(name && { name: name.trim() }),
    ...(phone !== undefined && { phone: phone?.trim() || null }),
    ...(role && { role }),
    ...(employmentType && { employmentType }),
    ...(baseHourlyRate !== undefined && { baseHourlyRate: parseFloat(baseHourlyRate) }),
    ...(startDate && { startDate }),
    ...(tfnLastFour !== undefined && { tfnLastFour: tfnLastFour?.trim() || null }),
    ...(emergencyContactName !== undefined && {
      emergencyContact: {
        name: emergencyContactName?.trim() || null,
        phone: emergencyContactPhone?.trim() || null,
      },
    }),
    ...(notes !== undefined && { notes: notes?.trim() || null }),
    ...(branch && { branch }),
  });

  res.json(sanitiseStaff(updated));
});

// ─── PUT /api/staff/:id/password ──────────────────────────────────────────────
// Set or clear a staff member's portal password
router.put("/:id/password", async (req, res) => {
  const existing = getById("staff", req.params.id);
  if (!existing || existing.active === false)
    return res.status(404).json({ error: "Staff member not found." });

  const { password } = req.body;

  // Empty string or null = remove portal access
  if (!password) {
    update("staff", req.params.id, { passwordHash: null });
    return res.json({ message: "Portal access removed." });
  }

  if (password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  }

  const passwordHash = await bcrypt.hash(password, 12);
  update("staff", req.params.id, { passwordHash });
  return res.json({ message: "Portal password updated." });
});

// ─── DELETE /api/staff/:id ─────────────────────────────────────────────────────
router.delete("/:id", (req, res) => {
  const existing = getById("staff", req.params.id);
  if (!existing || existing.active === false)
    return res.status(404).json({ error: "Staff member not found." });

  update("staff", req.params.id, { active: false, deactivatedAt: new Date().toISOString() });
  res.json({ message: "Staff member deactivated successfully." });
});

// ─── GET /api/staff/:id/pay ────────────────────────────────────────────────────
// Query params: ?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
router.get("/:id/pay", (req, res) => {
  const staff = getById("staff", req.params.id);
  if (!staff || staff.active === false)
    return res.status(404).json({ error: "Staff member not found." });

  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: "startDate and endDate query params are required (YYYY-MM-DD)." });
  }

  // Pull shifts from all rosters for this staff member in the date range
  const rosters = getAll("rosters");
  const shifts = rosters
    .flatMap((r) => r.shifts || [])
    .filter(
      (s) =>
        s.staffId === staff.id &&
        s.date >= startDate &&
        s.date <= endDate
    );

  const payBreakdown = shifts.map((s) =>
    calculateShiftPay({
      date: s.date,
      startTime: s.startTime,
      endTime: s.endTime,
      breakMinutes: s.breakMinutes || 0,
      baseHourlyRate: staff.baseHourlyRate,
      employmentType: staff.employmentType,
    })
  );

  const totalGross = payBreakdown.reduce((sum, s) => sum + s.grossPay, 0);
  const totalHours = payBreakdown.reduce((sum, s) => sum + s.hoursWorked, 0);
  const totalPenalty = payBreakdown.reduce((sum, s) => sum + s.penaltyPay, 0);

  res.json({
    staff: sanitiseStaff(staff),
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

// ─── GET /api/staff/penalty-rates ─────────────────────────────────────────────
router.get("/meta/penalty-rates", (_req, res) => {
  res.json(getPenaltyRatesReference());
});

// ─── Helpers ───────────────────────────────────────────────────────────────────
/** Strip sensitive fields before sending to client */
function sanitiseStaff(s) {
  // eslint-disable-next-line no-unused-vars
  const { tfnLastFour, passwordHash, ...rest } = s;
  return {
    ...rest,
    tfnHint: tfnLastFour ? `***-***-***-${tfnLastFour}` : null,
    hasPortalAccess: Boolean(passwordHash),
  };
}

export default router;
