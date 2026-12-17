/**
 * An error that maps directly onto an HTTP response. Throw one from a route or
 * service and the central error handler turns it into JSON; anything that is
 * not an HttpError is treated as an unexpected failure and reported as a 500
 * without leaking its message.
 */
export class HttpError extends Error {
  /**
   * @param {number} status HTTP status code
   * @param {string} message Safe to show to the client
   * @param {{ code?: string, details?: unknown, cause?: unknown }} [options]
   */
  constructor(status, message, { code, details, cause } = {}) {
    super(message, { cause });
    this.name = "HttpError";
    this.status = status;
    this.code = code ?? defaultCode(status);
    this.details = details;
  }
}

function defaultCode(status) {
  return (
    {
      400: "BAD_REQUEST",
      401: "UNAUTHENTICATED",
      403: "FORBIDDEN",
      404: "NOT_FOUND",
      409: "CONFLICT",
      413: "PAYLOAD_TOO_LARGE",
      422: "UNPROCESSABLE",
      429: "RATE_LIMITED",
      503: "SERVICE_UNAVAILABLE",
    }[status] ?? "ERROR"
  );
}

export const badRequest = (message, details) => new HttpError(400, message, { details });
export const unauthorized = (message = "Authentication required.") => new HttpError(401, message);
export const forbidden = (message = "You do not have permission to do that.") => new HttpError(403, message);
export const notFound = (message = "Not found.") => new HttpError(404, message);
export const conflict = (message, details) => new HttpError(409, message, { details });
export const unprocessable = (message, details) => new HttpError(422, message, { details });
export const serviceUnavailable = (message) => new HttpError(503, message);
