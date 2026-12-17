/**
 * Dashboard authentication.
 *
 *   GET  /auth/status           is self-registration open?
 *   POST /auth/login            email + password → access token + refresh cookie
 *   POST /auth/register         first-run owner account (or when explicitly enabled)
 *   POST /auth/refresh          rotate the refresh cookie, issue a new access token
 *   POST /auth/logout           end this session
 *   GET  /auth/me               the signed-in account
 *   POST /auth/change-password  change password, sign out other sessions
 */
import { Router } from "express";
import { z } from "zod";
import { config } from "../config/env.js";
import { query } from "../db/pool.js";
import { requireAuthAnyRole, verifyOrigin } from "../middleware/auth.js";
import { loginLimiter, sessionLimiter } from "../middleware/rateLimiters.js";
import { email, requiredText, validate } from "../middleware/validate.js";
import { hashPassword, passwordSchema, verifyPassword } from "../services/passwordService.js";
import {
  issueRefreshToken,
  revokeAllSessions,
  revokeSession,
  rotateRefreshToken,
  signAccessToken,
} from "../services/tokenService.js";
import { badRequest, conflict, forbidden, unauthorized } from "../utils/httpError.js";

const router = Router();

export const REFRESH_COOKIE = "ib_refresh";

/** Sent only to /auth/*, never readable from scripts, never sent cross-site. */
function cookieOptions() {
  return { httpOnly: true, sameSite: "strict", secure: config.isProduction, path: "/auth" };
}

function publicUser(row) {
  return { id: row.id, name: row.name, email: row.email, role: row.role };
}

async function startSession(req, res, user) {
  const refreshToken = await issueRefreshToken("user", user.id, req);
  res.cookie(REFRESH_COOKIE, refreshToken, { ...cookieOptions(), maxAge: config.auth.refreshTokenTtlMs });
  return { accessToken: signAccessToken("user", user), user: publicUser(user) };
}

/**
 * Anyone may create the very first account, which becomes the administrator.
 * After that registration stays closed unless ALLOW_REGISTRATION is set, and
 * accounts created that way are read-only.
 */
async function registrationState() {
  const { rows } = await query("SELECT COUNT(*)::int AS count FROM users");
  const firstRun = rows[0].count === 0;
  return { open: firstRun || config.auth.allowRegistration, firstRun };
}

const loginSchema = z.object({ email, password: z.string("password is required").min(1).max(200) });
const registerSchema = z.object({ name: requiredText(200, "name"), email, password: passwordSchema });
const changePasswordSchema = z.object({
  currentPassword: z.string("currentPassword is required").min(1).max(200),
  newPassword: passwordSchema,
});

router.get("/status", async (_req, res) => {
  const state = await registrationState();
  res.json({ registrationOpen: state.open, firstRun: state.firstRun });
});

router.post("/login", loginLimiter, validate({ body: loginSchema }), async (req, res) => {
  const { email: address, password } = req.valid.body;
  const { rows } = await query("SELECT * FROM users WHERE lower(email) = $1", [address]);
  const user = rows[0];

  const passwordOk = await verifyPassword(password, user?.password_hash);
  if (!user || !passwordOk || !user.is_active) throw unauthorized("Invalid email or password.");

  await query("UPDATE users SET last_login_at = NOW() WHERE id = $1", [user.id]);
  res.json(await startSession(req, res, user));
});

router.post("/register", loginLimiter, validate({ body: registerSchema }), async (req, res) => {
  const state = await registrationState();
  if (!state.open) throw forbidden("Registration is closed. Ask an administrator for an account.");

  const { name, email: address, password } = req.valid.body;
  if (password.toLowerCase().includes(address.split("@")[0])) {
    throw badRequest("Password must not contain your email address.");
  }
  const existing = await query("SELECT 1 FROM users WHERE lower(email) = $1", [address]);
  if (existing.rows.length) throw conflict("An account with that email already exists.");

  const { rows } = await query(
    "INSERT INTO users (name, email, password_hash, role, last_login_at) VALUES ($1, $2, $3, $4, NOW()) RETURNING *",
    [name, address, await hashPassword(password), state.firstRun ? "admin" : "viewer"],
  );
  res.status(201).json(await startSession(req, res, rows[0]));
});

router.post("/refresh", sessionLimiter, verifyOrigin, async (req, res) => {
  let rotated;
  try {
    rotated = await rotateRefreshToken("user", req.cookies?.[REFRESH_COOKIE], req);
  } catch (err) {
    res.clearCookie(REFRESH_COOKIE, cookieOptions());
    throw err;
  }

  const { rows } = await query("SELECT * FROM users WHERE id = $1 AND is_active", [rotated.subjectId]);
  if (!rows.length) {
    await revokeAllSessions("user", rotated.subjectId);
    res.clearCookie(REFRESH_COOKIE, cookieOptions());
    throw unauthorized("Session expired. Please sign in again.");
  }

  res.cookie(REFRESH_COOKIE, rotated.refreshToken, {
    ...cookieOptions(),
    maxAge: config.auth.refreshTokenTtlMs,
  });
  res.json({ accessToken: signAccessToken("user", rows[0]), user: publicUser(rows[0]) });
});

router.post("/logout", sessionLimiter, verifyOrigin, async (req, res) => {
  await revokeSession("user", req.cookies?.[REFRESH_COOKIE]);
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
  res.json({ message: "Logged out successfully." });
});

router.get("/me", requireAuthAnyRole, async (req, res) => {
  const { rows } = await query("SELECT * FROM users WHERE id = $1 AND is_active", [req.user.id]);
  if (!rows.length) throw unauthorized("Account not found.");
  res.json(publicUser(rows[0]));
});

router.post(
  "/change-password",
  loginLimiter,
  requireAuthAnyRole,
  validate({ body: changePasswordSchema }),
  async (req, res) => {
    const { currentPassword, newPassword } = req.valid.body;
    const { rows } = await query("SELECT * FROM users WHERE id = $1 AND is_active", [req.user.id]);
    const user = rows[0];
    // 400, not 401: the session is fine, so the client must not try to refresh it.
    if (!user || !(await verifyPassword(currentPassword, user.password_hash))) {
      throw badRequest("Current password is incorrect.");
    }
    if (currentPassword === newPassword)
      throw badRequest("New password must be different from the current one.");

    await query("UPDATE users SET password_hash = $2 WHERE id = $1", [
      user.id,
      await hashPassword(newPassword),
    ]);
    // Every existing session ends; this device gets a fresh one.
    await revokeAllSessions("user", user.id);
    res.json({ message: "Password updated.", ...(await startSession(req, res, user)) });
  },
);

export default router;
