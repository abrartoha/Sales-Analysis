/**
 * Staff availability, in its two forms:
 *
 *   requests     the manager asks everyone for their availability for one
 *                week; each person answers day by day, from the staff portal
 *                or through a one-time link sent by email
 *   submissions  a staff member tells the business, unprompted, about dates
 *                they cannot work (leave) or can pick up extra shifts; a
 *                manager approves or declines
 */
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { timeString } from "../middleware/validate.js";

export const WEEK_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const LEAVE_REASONS = ["annual-leave", "sick-leave", "personal", "other"];

/** One-time links stay valid for this long, or until the week they ask about begins. */
export const LINK_TTL_DAYS = 7;

/** A new link token and the hash that is stored for it. */
export function createLinkToken() {
  const token = randomBytes(32).toString("hex");
  return { token, tokenHash: hashLinkToken(token) };
}

export function hashLinkToken(token) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

const blankAsNull = (schema) => z.preprocess((value) => (value === "" ? null : value), schema);

const dayAnswer = z
  .object({
    available: z.boolean("available must be true or false"),
    preferredStart: blankAsNull(timeString.nullish()),
    preferredEnd: blankAsNull(timeString.nullish()),
    notes: blankAsNull(z.string().trim().max(200).nullish()),
  })
  .refine((day) => !day.preferredStart || !day.preferredEnd || day.preferredStart < day.preferredEnd, {
    message: "preferredEnd must be after preferredStart",
    path: ["preferredEnd"],
  })
  // Preferred hours only mean something on a day the person can work.
  .transform((day) => ({
    available: day.available,
    preferredStart: day.available ? (day.preferredStart ?? null) : null,
    preferredEnd: day.available ? (day.preferredEnd ?? null) : null,
    notes: day.notes ?? null,
  }));

/** A full week's answer: every day present, nothing else. */
export const weekAnswer = z.strictObject(
  Object.fromEntries(WEEK_DAYS.map((day) => [day, dayAnswer])),
  "availability must list every day from Monday to Sunday",
);

export function mapRequest(row) {
  return {
    id: row.id,
    staffId: row.staff_id,
    staffName: row.staff_name,
    requestedWeek: row.requested_week,
    weekEndDate: row.week_end_date,
    status: row.status,
    submittedAt: row.submitted_at,
    availability: row.availability ?? null,
    createdAt: row.created_at,
  };
}

export function mapSubmission(row) {
  return {
    id: row.id,
    staffId: row.staff_id,
    staffName: row.staff_name,
    type: row.type,
    dateFrom: row.date_from,
    dateTo: row.date_to,
    reason: row.reason,
    notes: row.notes,
    status: row.status,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
