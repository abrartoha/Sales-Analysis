import { z } from "zod";
import { PERIODS, isDateString, resolvePeriod } from "../utils/dates.js";

/**
 * Validate request input against zod schemas.
 *
 * Parsed values land on `req.valid` (`body`, `query`, `params`) so handlers only
 * ever read data that has been checked and coerced. A failed parse throws a
 * ZodError, which the error handler reports as a 400 with per-field details.
 *
 * @param {{ body?: import("zod").ZodType, query?: import("zod").ZodType, params?: import("zod").ZodType }} schemas
 */
export function validate(schemas) {
  return function validateRequest(req, _res, next) {
    req.valid = req.valid ?? {};
    if (schemas.params) req.valid.params = schemas.params.parse(req.params);
    if (schemas.query) req.valid.query = schemas.query.parse(req.query);
    if (schemas.body) req.valid.body = schemas.body.parse(req.body ?? {});
    next();
  };
}

/* ───────────── Reusable field schemas ───────────── */

export const uuid = z.uuid("must be a valid id");

/** A real calendar date in `YYYY-MM-DD` form. */
export const dateString = z.string().refine(isDateString, "must be a date in YYYY-MM-DD format");

/** `HH:MM` 24-hour time. */
export const timeString = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "must be a time in HH:MM format");

export const email = z.string().trim().toLowerCase().max(320).pipe(z.email("must be a valid email address"));

/** Dollars and cents, rounded to the cent. */
export const money = z
  .number("must be a number")
  .finite()
  .min(0, "must not be negative")
  .max(10_000_000)
  .transform((value) => Math.round(value * 100) / 100);

/** Free text with surrounding whitespace removed; empty becomes null. */
export const optionalText = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

export const requiredText = (max, label = "value") =>
  z
    .string(`${label} is required`)
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`);

export const idParams = z.object({ id: uuid });

/**
 * `?period=` or `?from=&to=`. A named period is resolved on the server, in the
 * business time zone, so "today" means the same day whichever device asks.
 */
export const dateRangeQuery = z
  .object({ from: dateString.optional(), to: dateString.optional(), period: z.enum(PERIODS).optional() })
  .refine((range) => !range.from || !range.to || range.from <= range.to, {
    message: "from must be on or before to",
    path: ["from"],
  });

/**
 * Turn a validated range query into concrete dates. Explicit dates win over a
 * named period, which wins over the endpoint's own default.
 * @param {{ from?: string, to?: string, period?: string }} range
 * @param {string} [fallback] period to use when the request names none
 * @returns {{ from: string, to: string }}
 */
export function resolveRange(range, fallback = "last_30_days") {
  const base = resolvePeriod(range.period ?? fallback);
  return { from: range.from ?? base.from, to: range.to ?? base.to };
}

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

/**
 * Reject requests whose `:id`-style parameters are not UUIDs before they reach
 * a query. Register with `router.param("id", uuidParam)`.
 */
export function uuidParam(req, _res, next, value) {
  uuid.parse(value);
  next();
}
