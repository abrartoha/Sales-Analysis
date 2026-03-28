import jwt from "jsonwebtoken";

const ACCESS_TOKEN_SECRET =
  process.env.ACCESS_TOKEN_SECRET || "insightbrew_access_super_secret_change_in_production_2024";

/** Admin / owner routes — validates JWT, rejects staff tokens */
export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Access token required." });
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, ACCESS_TOKEN_SECRET);
    // Staff tokens must not access admin routes
    if (payload.role === "staff") {
      return res.status(403).json({ error: "Staff accounts cannot access this resource." });
    }
    req.user = payload;
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired access token." });
  }
}

/** Staff portal routes — validates JWT with role === "staff" */
export function requireStaffAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Access token required." });
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, ACCESS_TOKEN_SECRET);
    if (payload.role !== "staff") {
      return res.status(403).json({ error: "This endpoint is for staff accounts only." });
    }
    req.staff = payload; // { sub: staffId, role: "staff", name, email }
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired access token." });
  }
}
