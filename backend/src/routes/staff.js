/**
 * The team.
 *
 *   GET    /api/staff                      active staff
 *   GET    /api/staff/inactive             former staff, with their work history
 *   GET    /api/staff/roles                roles, employment types, branches, minimum rate
 *   GET    /api/staff/meta/penalty-rates   award multipliers, for display
 *   GET    /api/staff/:id
 *   POST   /api/staff                      add (or bring back) a staff member
 *   PUT    /api/staff/:id
 *   PUT    /api/staff/:id/password         set or remove staff-portal access
 *   DELETE /api/staff/:id                  deactivate; past shifts are kept for payroll
 *   GET    /api/staff/:id/pay?startDate=&endDate=
 *
 * Password hashes and the stored tax-file-number digits never leave this
 * module: responses carry `hasPortalAccess` and a masked `tfnHint` instead.
 */
import { Router } from "express";
import { z } from "zod";
import { query, withTransaction } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { dateString, email, idParams, requiredText, validate } from "../middleware/validate.js";
import { hashPassword, passwordSchema } from "../services/passwordService.js";
import { revokeAllSessions } from "../services/tokenService.js";
import { diffDays, today } from "../utils/dates.js";
import { badRequest, conflict, notFound } from "../utils/httpError.js";
import { round2 } from "../utils/money.js";
import { NATIONAL_MINIMUM_WAGE, calculateShiftPay, getPenaltyRatesReference } from "../utils/penaltyRates.js";

const router = Router();
router.use(requireAuth);

export const EMPLOYMENT_TYPES = ["full-time", "part-time", "casual"];
export const STAFF_ROLES = [
  "barista",
  "senior-barista",
  "cashier",
  "kitchen",
  "supervisor",
  "manager",
  "cleaner",
];
const MAX_PAY_PERIOD_DAYS = 366;

/**
 * Forms send "" for a field left empty. What that means depends on the field:
 * for details the form always shows (phone, notes) it means "remove this"; for
 * ones it never pre-fills (the tax file number digits, a password) it means
 * "no change".
 */
const blankAsMissing = (schema) => z.preprocess((value) => (value === "" ? undefined : value), schema);
const blankAsNull = (schema) => z.preprocess((value) => (value === "" ? null : value), schema);

const phone = z
  .string()
  .trim()
  .max(30)
  .refine(
    (value) => /^(\+?61|0)\d{8,9}$/.test(value.replace(/[\s()-]/g, "")),
    "must be an Australian phone number, e.g. 0412 345 678",
  );

const hourlyRate = z
  .number("baseHourlyRate must be a number")
  .finite()
  .min(
    NATIONAL_MINIMUM_WAGE,
    `baseHourlyRate must be at least $${NATIONAL_MINIMUM_WAGE.toFixed(2)}, the National Minimum Wage`,
  )
  .max(500)
  .transform(round2);

const details = {
  name: requiredText(200, "name"),
  phone: blankAsNull(phone.nullish()),
  role: z.enum(STAFF_ROLES, `role must be one of: ${STAFF_ROLES.join(", ")}`),
  employmentType: z.enum(EMPLOYMENT_TYPES, `employmentType must be one of: ${EMPLOYMENT_TYPES.join(", ")}`),
  baseHourlyRate: hourlyRate,
  startDate: blankAsMissing(dateString.nullish()),
  tfnLastFour: blankAsMissing(
    z
      .string()
      .trim()
      .regex(/^\d{4}$/, "tfnLastFour must be exactly four digits")
      .nullish(),
  ),
  emergencyContactName: blankAsNull(z.string().trim().max(200).nullish()),
  emergencyContactPhone: blankAsNull(z.string().trim().max(30).nullish()),
  notes: blankAsNull(z.string().trim().max(2000).nullish()),
  branch: blankAsMissing(z.string().trim().max(100).optional()),
};

const newStaff = z.object({
  ...details,
  email,
  password: blankAsMissing(passwordSchema.optional()),
});

/** Every field is optional on update: a field that is not sent keeps its stored value, and null removes it. */
const staffPatch = z.object({
  ...details,
  name: details.name.optional(),
  role: details.role.optional(),
  employmentType: details.employmentType.optional(),
  baseHourlyRate: hourlyRate.optional(),
});

const passwordBody = z.object({ password: blankAsMissing(passwordSchema.nullish()) });

const payQuery = z
  .object({ startDate: dateString, endDate: dateString })
  .refine((range) => range.startDate <= range.endDate, {
    message: "startDate must be on or before endDate",
    path: ["startDate"],
  })
  .refine((range) => diffDays(range.startDate, range.endDate) <= MAX_PAY_PERIOD_DAYS, {
    message: "the pay period cannot be longer than a year",
    path: ["endDate"],
  });

function mapStaff(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    employmentType: row.employment_type,
    baseHourlyRate: row.base_hourly_rate,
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

async function activeBranchCodes() {
  const { rows } = await query("SELECT code FROM branches WHERE active ORDER BY name");
  return rows.map((row) => row.code);
}

/** Resolve the branch a staff member works from, defaulting to the first one. */
async function resolveBranch(requested) {
  const codes = await activeBranchCodes();
  if (requested === undefined) {
    if (!codes.length) throw badRequest("Add a branch before adding staff.");
    return codes[0];
  }
  if (!codes.includes(requested)) throw badRequest("branch is not one of your active branches.");
  return requested;
}

async function loadActive(id) {
  const { rows } = await query("SELECT * FROM staff WHERE id = $1 AND active", [id]);
  if (!rows.length) throw notFound("Staff member not found.");
  return rows[0];
}

router.get("/", async (_req, res) => {
  const { rows } = await query("SELECT * FROM staff WHERE active ORDER BY name");
  res.json(rows.map(mapStaff));
});

router.get("/inactive", async (_req, res) => {
  const { rows } = await query(
    `SELECT s.*, COALESCE(h.total_shifts, 0)::int AS total_shifts, COALESCE(h.total_hours, 0)::float8 AS total_hours
     FROM staff s
     LEFT JOIN (
       SELECT staff_id, COUNT(*) AS total_shifts,
              SUM(GREATEST(0, EXTRACT(EPOCH FROM end_time - start_time) / 3600 - break_minutes / 60.0)) AS total_hours
       FROM roster_shifts GROUP BY staff_id
     ) h ON h.staff_id = s.id
     WHERE NOT s.active
     ORDER BY s.deactivated_at DESC NULLS LAST, s.name`,
  );
  res.json(
    rows.map((row) => ({
      ...mapStaff(row),
      deactivatedAt: row.deactivated_at,
      totalShifts: row.total_shifts,
      totalHours: round2(row.total_hours),
      // Base rate only: an indication, not a payslip.
      estimatedPay: round2(row.total_hours * row.base_hourly_rate),
    })),
  );
});

router.get("/roles", async (_req, res) => {
  res.json({
    roles: STAFF_ROLES,
    employmentTypes: EMPLOYMENT_TYPES,
    branches: await activeBranchCodes(),
    minimumHourlyRate: NATIONAL_MINIMUM_WAGE,
  });
});

router.get("/meta/penalty-rates", (_req, res) => {
  res.json(getPenaltyRatesReference());
});

router.get("/:id", validate({ params: idParams }), async (req, res) => {
  res.json(mapStaff(await loadActive(req.valid.params.id)));
});

router.post("/", validate({ body: newStaff }), async (req, res) => {
  const body = req.valid.body;
  const branch = await resolveBranch(body.branch);

  const existing = await query("SELECT id, active FROM staff WHERE lower(email) = $1", [body.email]);
  if (existing.rows[0]?.active) throw conflict("A staff member with this email already exists.");

  const passwordHash = body.password ? await hashPassword(body.password) : null;
  const values = [
    body.name,
    body.phone ?? null,
    body.role,
    body.employmentType,
    body.baseHourlyRate,
    body.startDate ?? today(),
    body.tfnLastFour ?? null,
    body.emergencyContactName ?? null,
    body.emergencyContactPhone ?? null,
    body.notes ?? null,
    branch,
    passwordHash,
  ];

  // Someone who worked here before comes back under their old record, which
  // keeps their shift history attached to them.
  const { rows } = existing.rows.length
    ? await query(
        `UPDATE staff
         SET name = $2, phone = $3, role = $4, employment_type = $5, base_hourly_rate = $6, start_date = $7,
             tfn_last_four = $8, emergency_contact_name = $9, emergency_contact_phone = $10, notes = $11,
             branch = $12, password_hash = $13, active = TRUE, deactivated_at = NULL
         WHERE id = $1 RETURNING *`,
        [existing.rows[0].id, ...values],
      )
    : await query(
        `INSERT INTO staff (email, name, phone, role, employment_type, base_hourly_rate, start_date, tfn_last_four,
                            emergency_contact_name, emergency_contact_phone, notes, branch, password_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
        [body.email, ...values],
      );
  res.status(201).json(mapStaff(rows[0]));
});

router.put("/:id", validate({ params: idParams, body: staffPatch }), async (req, res) => {
  const { id } = req.valid.params;
  const body = req.valid.body;
  const current = await loadActive(id);
  const branch = body.branch === undefined ? current.branch : await resolveBranch(body.branch);
  const next = (field, column) => (body[field] === undefined ? current[column] : body[field]);

  const { rows } = await query(
    `UPDATE staff
     SET name = $2, phone = $3, role = $4, employment_type = $5, base_hourly_rate = $6, start_date = $7,
         tfn_last_four = $8, emergency_contact_name = $9, emergency_contact_phone = $10, notes = $11, branch = $12
     WHERE id = $1 RETURNING *`,
    [
      id,
      next("name", "name"),
      next("phone", "phone"),
      next("role", "role"),
      next("employmentType", "employment_type"),
      next("baseHourlyRate", "base_hourly_rate"),
      next("startDate", "start_date"),
      next("tfnLastFour", "tfn_last_four"),
      next("emergencyContactName", "emergency_contact_name"),
      next("emergencyContactPhone", "emergency_contact_phone"),
      next("notes", "notes"),
      branch,
    ],
  );
  res.json(mapStaff(rows[0]));
});

router.put("/:id/password", validate({ params: idParams, body: passwordBody }), async (req, res) => {
  const { id } = req.valid.params;
  const { password } = req.valid.body;
  await loadActive(id);

  await query("UPDATE staff SET password_hash = $2 WHERE id = $1", [
    id,
    password ? await hashPassword(password) : null,
  ]);
  // Either way, the staff member is signed out everywhere.
  await revokeAllSessions("staff", id);
  res.json({ message: password ? "Portal password updated." : "Portal access removed." });
});

router.delete("/:id", validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params;
  const removedShifts = await withTransaction(async (client) => {
    const { rowCount } = await client.query(
      "UPDATE staff SET active = FALSE, deactivated_at = NOW(), password_hash = NULL WHERE id = $1 AND active",
      [id],
    );
    if (!rowCount) throw notFound("Staff member not found.");
    // Shifts already worked stay on record for payroll; shifts still to come are freed.
    const shifts = await client.query("DELETE FROM roster_shifts WHERE staff_id = $1 AND date > $2", [
      id,
      today(),
    ]);
    await client.query(
      "UPDATE availability_submissions SET status = 'cancelled' WHERE staff_id = $1 AND status = 'pending'",
      [id],
    );
    await client.query(
      "UPDATE availability_requests SET status = 'cancelled' WHERE staff_id = $1 AND status = 'pending'",
      [id],
    );
    return shifts.rowCount;
  });
  await revokeAllSessions("staff", id);
  res.json({ message: "Staff member deactivated successfully.", removedShifts });
});

router.get("/:id/pay", validate({ params: idParams, query: payQuery }), async (req, res) => {
  const staff = await loadActive(req.valid.params.id);
  const { startDate, endDate } = req.valid.query;

  const { rows } = await query(
    "SELECT date, start_time, end_time, break_minutes FROM roster_shifts WHERE staff_id = $1 AND date BETWEEN $2 AND $3 ORDER BY date",
    [staff.id, startDate, endDate],
  );
  const shifts = rows.map((shift) =>
    calculateShiftPay({
      date: shift.date,
      startTime: shift.start_time.slice(0, 5),
      endTime: shift.end_time.slice(0, 5),
      breakMinutes: shift.break_minutes ?? 0,
      baseHourlyRate: staff.base_hourly_rate,
      employmentType: staff.employment_type,
    }),
  );

  const total = (field) => round2(shifts.reduce((sum, shift) => sum + shift[field], 0));
  res.json({
    staff: mapStaff(staff),
    period: { startDate, endDate },
    shifts,
    summary: {
      totalShifts: shifts.length,
      totalHours: total("hoursWorked"),
      totalGross: total("grossPay"),
      totalOrdinaryPay: total("ordinaryPay"),
      totalPenaltyPay: total("penaltyPay"),
    },
  });
});

export default router;
