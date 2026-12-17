/**
 * Staff portal authentication. Mirrors the dashboard flow with its own cookie
 * and token audience, so a staff session can only ever reach /api/staff-portal.
 */
import { Router } from "express";
import { z } from "zod";
import { config } from "../config/env.js";
import { query } from "../db/pool.js";
import { requireStaffAuth, verifyOrigin } from "../middleware/auth.js";
import { loginLimiter, sessionLimiter } from "../middleware/rateLimiters.js";
import { email, validate } from "../middleware/validate.js";
import { verifyPassword } from "../services/passwordService.js";
import {
  issueRefreshToken,
  revokeAllSessions,
  revokeSession,
  rotateRefreshToken,
  signAccessToken,
} from "../services/tokenService.js";
import { unauthorized } from "../utils/httpError.js";

const router = Router();

const STAFF_COOKIE = "ib_staff_refresh";

function cookieOptions() {
  return { httpOnly: true, sameSite: "strict", secure: config.isProduction, path: "/auth/staff" };
}

function publicStaff(row) {
  return { id: row.id, name: row.name, email: row.email, role: row.role, branch: row.branch };
}

function accessTokenFor(row) {
  return signAccessToken("staff", { id: row.id, email: row.email, name: row.name, role: "staff" });
}

const loginSchema = z.object({ email, password: z.string("password is required").min(1).max(200) });

router.post("/login", loginLimiter, validate({ body: loginSchema }), async (req, res) => {
  const { email: address, password } = req.valid.body;
  const { rows } = await query("SELECT * FROM staff WHERE lower(email) = $1 AND active = TRUE", [address]);
  const staff = rows[0];

  // One message for every failure, so the portal does not reveal who works here.
  if (!(await verifyPassword(password, staff?.password_hash)) || !staff) {
    throw unauthorized(
      "Invalid email or password. If you have not been given portal access, contact your manager.",
    );
  }

  await query("UPDATE staff SET last_login_at = NOW() WHERE id = $1", [staff.id]);
  const refreshToken = await issueRefreshToken("staff", staff.id, req);
  res.cookie(STAFF_COOKIE, refreshToken, { ...cookieOptions(), maxAge: config.auth.refreshTokenTtlMs });
  res.json({ accessToken: accessTokenFor(staff), staff: publicStaff(staff) });
});

router.post("/refresh", sessionLimiter, verifyOrigin, async (req, res) => {
  let rotated;
  try {
    rotated = await rotateRefreshToken("staff", req.cookies?.[STAFF_COOKIE], req);
  } catch (err) {
    res.clearCookie(STAFF_COOKIE, cookieOptions());
    throw err;
  }

  const { rows } = await query(
    "SELECT * FROM staff WHERE id = $1 AND active = TRUE AND password_hash IS NOT NULL",
    [rotated.subjectId],
  );
  if (!rows.length) {
    await revokeAllSessions("staff", rotated.subjectId);
    res.clearCookie(STAFF_COOKIE, cookieOptions());
    throw unauthorized("Session expired. Please sign in again.");
  }

  res.cookie(STAFF_COOKIE, rotated.refreshToken, {
    ...cookieOptions(),
    maxAge: config.auth.refreshTokenTtlMs,
  });
  res.json({ accessToken: accessTokenFor(rows[0]), staff: publicStaff(rows[0]) });
});

router.post("/logout", sessionLimiter, verifyOrigin, async (req, res) => {
  await revokeSession("staff", req.cookies?.[STAFF_COOKIE]);
  res.clearCookie(STAFF_COOKIE, cookieOptions());
  res.json({ message: "Logged out successfully." });
});

router.get("/me", requireStaffAuth, async (req, res) => {
  const { rows } = await query("SELECT * FROM staff WHERE id = $1 AND active = TRUE", [req.staff.id]);
  if (!rows.length) throw unauthorized("Account not found.");
  const staff = rows[0];
  res.json({ id: staff.id, name: staff.name, email: staff.email, role: "staff", branch: staff.branch });
});

export default router;
