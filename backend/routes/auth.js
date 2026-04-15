import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { query } from "../data/db.js";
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
  maxAge: 7 * 24 * 60 * 60 * 1000,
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
  if (!email || !password) return res.status(400).json({ error: "Email and password are required." });

  try {
    const { rows } = await query("SELECT * FROM users WHERE email = $1", [email.toLowerCase()]);
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    const { accessToken, refreshToken } = issueTokens(user);
    res.cookie("refreshToken", refreshToken, COOKIE_OPTIONS);
    return res.json({
      accessToken,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch (err) {
    console.error("Login error:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  }
});

// POST /auth/register
router.post("/register", authLimiter, async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) return res.status(400).json({ error: "Name, email, and password are required." });
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters." });

  try {
    const existing = await query("SELECT id FROM users WHERE email = $1", [email.toLowerCase()]);
    if (existing.rows.length) return res.status(409).json({ error: "An account with that email already exists." });

    const passwordHash = await bcrypt.hash(password, 12);
    const { rows } = await query(
      "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING *",
      [name, email.toLowerCase(), passwordHash, "admin"]
    );
    const user = rows[0];
    const { accessToken, refreshToken } = issueTokens(user);
    res.cookie("refreshToken", refreshToken, COOKIE_OPTIONS);
    return res.status(201).json({
      accessToken,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch (err) {
    console.error("Register error:", err.message);
    return res.status(500).json({ error: "Internal server error." });
  }
});

// POST /auth/refresh
router.post("/refresh", async (req, res) => {
  const token = req.cookies?.refreshToken;
  if (!token) return res.status(401).json({ error: "Refresh token not found." });

  try {
    const payload = jwt.verify(token, REFRESH_TOKEN_SECRET);
    const { rows } = await query("SELECT * FROM users WHERE id = $1", [payload.sub]);
    if (!rows.length) return res.status(403).json({ error: "User not found." });

    const user = rows[0];
    const { accessToken, refreshToken: newRefreshToken } = issueTokens(user);
    res.cookie("refreshToken", newRefreshToken, COOKIE_OPTIONS);
    return res.json({
      accessToken,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch {
    res.clearCookie("refreshToken");
    return res.status(403).json({ error: "Refresh token expired or invalid." });
  }
});

// POST /auth/logout
router.post("/logout", (_req, res) => {
  res.clearCookie("refreshToken");
  return res.json({ message: "Logged out successfully." });
});

// GET /auth/me
router.get("/me", async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) return res.status(401).json({ error: "No token." });
  try {
    const payload = jwt.verify(authHeader.slice(7), ACCESS_TOKEN_SECRET);
    const { rows } = await query("SELECT * FROM users WHERE id = $1", [payload.sub]);
    if (!rows.length) return res.status(401).json({ error: "User not found." });
    const user = rows[0];
    return res.json({ id: user.id, name: user.name, email: user.email, role: user.role });
  } catch {
    return res.status(401).json({ error: "Invalid token." });
  }
});

export default router;
