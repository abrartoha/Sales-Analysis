/**
 * Staff Authentication Routes
 *
 * POST /auth/staff/login   — staff login with email + password
 * POST /auth/staff/refresh — refresh staff access token (httpOnly cookie)
 * POST /auth/staff/logout  — clear staff session
 * GET  /auth/staff/me      — validate staff access token
 */

import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { findOne, getById } from "../data/fileStore.js";
import { authLimiter } from "../middleware/rateLimiter.js";

const router = Router();

const ACCESS_TOKEN_SECRET =
  process.env.ACCESS_TOKEN_SECRET || "insightbrew_access_super_secret_change_in_production_2024";
const REFRESH_TOKEN_SECRET =
  process.env.REFRESH_TOKEN_SECRET || "insightbrew_refresh_super_secret_change_in_production_2024";
const ACCESS_EXPIRES = "15m";
const REFRESH_EXPIRES = "7d";

const STAFF_COOKIE = "staffRefreshToken"; // separate cookie from admin refreshToken

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.NODE_ENV === "production",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

function issueStaffTokens(staff) {
  const payload = { sub: staff.id, email: staff.email, name: staff.name, role: "staff" };
  const accessToken = jwt.sign(payload, ACCESS_TOKEN_SECRET, { expiresIn: ACCESS_EXPIRES });
  const refreshToken = jwt.sign({ sub: staff.id, role: "staff" }, REFRESH_TOKEN_SECRET, {
    expiresIn: REFRESH_EXPIRES,
  });
  return { accessToken, refreshToken };
}

// POST /auth/staff/login
router.post("/login", authLimiter, async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  const staff = findOne("staff", (s) => s.email.toLowerCase() === email.toLowerCase() && s.active !== false);
  if (!staff) {
    return res.status(401).json({ error: "Invalid email or password." });
  }
  if (!staff.passwordHash) {
    return res.status(401).json({ error: "No portal access set up for this account. Contact your manager." });
  }
  if (!(await bcrypt.compare(password, staff.passwordHash))) {
    return res.status(401).json({ error: "Invalid email or password." });
  }

  const { accessToken, refreshToken } = issueStaffTokens(staff);
  res.cookie(STAFF_COOKIE, refreshToken, COOKIE_OPTIONS);
  return res.json({
    accessToken,
    staff: { id: staff.id, name: staff.name, email: staff.email, role: staff.role, branch: staff.branch },
  });
});

// POST /auth/staff/refresh
router.post("/refresh", (req, res) => {
  const token = req.cookies?.[STAFF_COOKIE];
  if (!token) {
    return res.status(401).json({ error: "Staff refresh token not found." });
  }

  try {
    const payload = jwt.verify(token, REFRESH_TOKEN_SECRET);
    if (payload.role !== "staff") {
      return res.status(403).json({ error: "Invalid token type." });
    }
    const staff = getById("staff", payload.sub);
    if (!staff || staff.active === false) {
      return res.status(403).json({ error: "Staff member not found or deactivated." });
    }

    const { accessToken, refreshToken: newRefreshToken } = issueStaffTokens(staff);
    res.cookie(STAFF_COOKIE, newRefreshToken, COOKIE_OPTIONS);
    return res.json({
      accessToken,
      staff: { id: staff.id, name: staff.name, email: staff.email, role: staff.role, branch: staff.branch },
    });
  } catch {
    res.clearCookie(STAFF_COOKIE);
    return res.status(403).json({ error: "Refresh token expired or invalid." });
  }
});

// POST /auth/staff/logout
router.post("/logout", (req, res) => {
  res.clearCookie(STAFF_COOKIE);
  return res.json({ message: "Logged out successfully." });
});

// GET /auth/staff/me
router.get("/me", (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "No token." });
  }
  try {
    const payload = jwt.verify(authHeader.slice(7), ACCESS_TOKEN_SECRET);
    if (payload.role !== "staff") {
      return res.status(403).json({ error: "Not a staff token." });
    }
    const staff = getById("staff", payload.sub);
    if (!staff || staff.active === false) return res.status(401).json({ error: "Staff not found." });
    return res.json({ id: staff.id, name: staff.name, email: staff.email, role: "staff", branch: staff.branch });
  } catch {
    return res.status(401).json({ error: "Invalid token." });
  }
});

export default router;
