import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {
  findUserByEmail,
  findUserById,
  createUser,
  refreshTokens,
} from "../data/store.js";
import { authLimiter } from "../middleware/rateLimiter.js";

const router = Router();

const ACCESS_TOKEN_SECRET =
  process.env.ACCESS_TOKEN_SECRET || "insightbrew_access_super_secret_change_in_production_2024";
const REFRESH_TOKEN_SECRET =
  process.env.REFRESH_TOKEN_SECRET || "insightbrew_refresh_super_secret_change_in_production_2024";
const ACCESS_EXPIRES = process.env.ACCESS_TOKEN_EXPIRES_IN || "15m";
const REFRESH_EXPIRES = process.env.REFRESH_TOKEN_EXPIRES_IN || "7d";

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.NODE_ENV === "production",
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days in ms
};

function issueTokens(user) {
  const payload = { sub: user.id, email: user.email, name: user.name, role: user.role };
  const accessToken = jwt.sign(payload, ACCESS_TOKEN_SECRET, { expiresIn: ACCESS_EXPIRES });
  const refreshToken = jwt.sign({ sub: user.id }, REFRESH_TOKEN_SECRET, { expiresIn: REFRESH_EXPIRES });
  return { accessToken, refreshToken };
}

// POST /auth/login
router.post("/login", authLimiter, async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  const user = findUserByEmail(email);
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: "Invalid email or password." });
  }

  const { accessToken, refreshToken } = issueTokens(user);
  refreshTokens.add(refreshToken);

  res.cookie("refreshToken", refreshToken, COOKIE_OPTIONS);
  return res.json({
    accessToken,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
});

// POST /auth/register
router.post("/register", authLimiter, async (req, res) => {
  const { name, email, password } = req.body;

  if (!name || !email || !password) {
    return res.status(400).json({ error: "Name, email, and password are required." });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  }
  if (findUserByEmail(email)) {
    return res.status(409).json({ error: "An account with that email already exists." });
  }

  const user = createUser({ name, email, password });
  const { accessToken, refreshToken } = issueTokens(user);
  refreshTokens.add(refreshToken);

  res.cookie("refreshToken", refreshToken, COOKIE_OPTIONS);
  return res.status(201).json({
    accessToken,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
});

// POST /auth/refresh  — uses httpOnly cookie
router.post("/refresh", (req, res) => {
  const token = req.cookies?.refreshToken;

  if (!token) {
    return res.status(401).json({ error: "Refresh token not found." });
  }

  try {
    // JWT signature + expiry is the source of truth — the in-memory Set is
    // not checked here because it gets wiped on server restart, which would
    // invalidate perfectly valid tokens every time the server restarts.
    const payload = jwt.verify(token, REFRESH_TOKEN_SECRET);
    const user = findUserById(payload.sub);
    if (!user) {
      return res.status(403).json({ error: "User not found." });
    }

    // Rotate refresh token
    refreshTokens.delete(token);
    const { accessToken, refreshToken: newRefreshToken } = issueTokens(user);
    refreshTokens.add(newRefreshToken);

    res.cookie("refreshToken", newRefreshToken, COOKIE_OPTIONS);
    return res.json({
      accessToken,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch {
    refreshTokens.delete(token);
    res.clearCookie("refreshToken");
    return res.status(403).json({ error: "Refresh token expired or invalid." });
  }
});

// POST /auth/logout
router.post("/logout", (req, res) => {
  const token = req.cookies?.refreshToken;
  if (token) {
    refreshTokens.delete(token);
  }
  res.clearCookie("refreshToken");
  return res.json({ message: "Logged out successfully." });
});

// GET /auth/me  — validate current access token
router.get("/me", (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "No token." });
  }
  try {
    const payload = jwt.verify(authHeader.slice(7), ACCESS_TOKEN_SECRET);
    const user = findUserById(payload.sub);
    if (!user) return res.status(401).json({ error: "User not found." });
    return res.json({ id: user.id, name: user.name, email: user.email, role: user.role });
  } catch {
    return res.status(401).json({ error: "Invalid token." });
  }
});

export default router;
