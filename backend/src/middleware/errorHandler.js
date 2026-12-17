import { ZodError } from "zod";
import { HttpError } from "../utils/httpError.js";
import { logger } from "../utils/logger.js";

/** PostgreSQL error codes that are the caller's fault rather than ours. */
const PG_CLIENT_ERRORS = {
  "22P02": { status: 400, message: "A supplied identifier or value is not in the expected format." },
  22007: { status: 400, message: "A supplied date or time is not valid." },
  22008: { status: 400, message: "A supplied date or time is out of range." },
  22003: { status: 400, message: "A supplied number is out of range." },
  23505: { status: 409, message: "That record already exists." },
  23503: { status: 409, message: "The record is referenced by other data and cannot be changed that way." },
  23514: { status: 400, message: "A supplied value is not allowed for that field." },
  23502: { status: 400, message: "A required value is missing." },
};

export function notFoundHandler(req, res) {
  res.status(404).json({ error: "Route not found.", code: "NOT_FOUND", requestId: req.id });
}

function fromZod(err) {
  const details = err.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message }));
  const first = details[0];
  const summary = first ? `${first.field ? `${first.field}: ` : ""}${first.message}` : "Invalid request.";
  return { status: 400, code: "VALIDATION_ERROR", message: summary, details };
}

function normalise(err) {
  if (err instanceof ZodError) return fromZod(err);
  if (err instanceof HttpError) {
    return { status: err.status, code: err.code, message: err.message, details: err.details };
  }
  // body-parser
  if (err?.type === "entity.too.large") {
    return { status: 413, code: "PAYLOAD_TOO_LARGE", message: "Request body is too large." };
  }
  if (err?.type === "entity.parse.failed") {
    return { status: 400, code: "BAD_REQUEST", message: "Request body is not valid JSON." };
  }
  if (err?.code && PG_CLIENT_ERRORS[err.code]) {
    const mapped = PG_CLIENT_ERRORS[err.code];
    return {
      status: mapped.status,
      code: mapped.status === 409 ? "CONFLICT" : "BAD_REQUEST",
      message: mapped.message,
    };
  }
  return null;
}

// Express identifies error middleware by its four-argument signature.
 
export function errorHandler(err, req, res, _next) {
  const known = normalise(err);
  const log = req.log ?? logger;

  if (!known) {
    log.error({ err }, "Unhandled error");
    res.status(500).json({ error: "Internal server error.", code: "INTERNAL_ERROR", requestId: req.id });
    return;
  }

  if (known.status >= 500) log.error({ err }, known.message);
  else log.debug({ status: known.status, code: known.code }, known.message);

  res.status(known.status).json({
    error: known.message,
    code: known.code,
    ...(known.details ? { details: known.details } : {}),
    requestId: req.id,
  });
}
