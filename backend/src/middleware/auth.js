import { config } from "../config/env.js";
import { verifyAccessToken } from "../services/tokenService.js";
import { forbidden, unauthorized } from "../utils/httpError.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function bearerToken(req) {
  const header = req.headers.authorization;
  if (typeof header !== "string" || !header.startsWith("Bearer ")) {
    throw unauthorized("Access token required.");
  }
  return header.slice(7).trim();
}

function authenticateUser(req) {
  const claims = verifyAccessToken(bearerToken(req), "user");
  req.user = { id: claims.sub, sub: claims.sub, email: claims.email, name: claims.name, role: claims.role };
}

/**
 * Dashboard API guard. Requires a valid access token issued to a dashboard
 * user. Accounts with the `viewer` role may read everything but change nothing.
 */
export function requireAuth(req, _res, next) {
  authenticateUser(req);
  if (req.user.role === "viewer" && !SAFE_METHODS.has(req.method)) {
    throw forbidden("Your account has read-only access.");
  }
  next();
}

/** As `requireAuth`, but without the read-only restriction (e.g. asking the assistant a question). */
export function requireAuthAnyRole(req, _res, next) {
  authenticateUser(req);
  next();
}

/** Restrict a route to specific roles. Use after `requireAuth`. */
export function requireRole(...roles) {
  return function checkRole(req, _res, next) {
    if (!req.user || !roles.includes(req.user.role)) throw forbidden();
    next();
  };
}

/** Staff portal guard. Staff tokens carry a different audience from dashboard tokens. */
export function requireStaffAuth(req, _res, next) {
  const claims = verifyAccessToken(bearerToken(req), "staff");
  req.staff = { id: claims.sub, sub: claims.sub, email: claims.email, name: claims.name, role: "staff" };
  next();
}

/**
 * CSRF defence for endpoints authenticated by the refresh cookie alone. The
 * cookie is SameSite=Strict already; checking Origin as well means a browser
 * that ignores SameSite still cannot be used to rotate or end a session.
 * Non-browser clients send no Origin header and are allowed through.
 */
export function verifyOrigin(req, _res, next) {
  const origin = req.headers.origin;
  if (origin && !config.clientOrigins.includes(origin.replace(/\/$/, ""))) {
    throw forbidden("Cross-origin request rejected.");
  }
  next();
}
