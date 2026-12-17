import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { query } from "../data/db.js";

const router = Router();
router.use(requireAuth);

const VALID_SEGMENTS = ["VIP", "Regular", "Normal", "Low"];

function mapCustomer(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email || "",
    phone: row.phone || "",
    visits: row.visits,
    totalSpent: parseFloat(row.total_spent),
    lastVisit: row.last_visit ? row.last_visit.toISOString().slice(0, 10) : null,
    segment: row.segment,
    favorite: row.favorite || "",
    notes: row.notes || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// GET /api/customers — list all active customers
router.get("/", async (req, res) => {
  try {
    const { segment, search } = req.query;
    let sql = "SELECT * FROM customers WHERE active = TRUE";
    const params = [];
    if (segment && VALID_SEGMENTS.includes(segment)) {
      params.push(segment); sql += ` AND segment = $${params.length}`;
    }
    if (search) {
      params.push(`%${search.toLowerCase()}%`);
      sql += ` AND (lower(name) LIKE $${params.length} OR lower(email) LIKE $${params.length})`;
    }
    sql += " ORDER BY total_spent DESC, visits DESC";

    const { rows } = await query(sql, params);
    res.json(rows.map(mapCustomer));
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Internal server error." });
  }
});

// GET /api/customers/stats — summary metrics
router.get("/stats", async (_req, res) => {
  try {
    const { rows: all } = await query("SELECT * FROM customers WHERE active = TRUE");
    const total = all.length;
    const vip = all.filter((c) => c.segment === "VIP").length;
    const totalSpent = all.reduce((s, c) => s + parseFloat(c.total_spent), 0);
    const totalVisits = all.reduce((s, c) => s + c.visits, 0);
    const avgVisits = total > 0 ? Math.round(totalVisits / total) : 0;

    // Growth: new customers this month vs last month
    const now = new Date();
    const thisMonthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString().slice(0, 10);
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0).toISOString().slice(0, 10);

    const { rows: thisMonthNew } = await query(
      "SELECT COUNT(*) AS count FROM customers WHERE active = TRUE AND created_at >= $1", [thisMonthStart]
    );
    const { rows: lastMonthNew } = await query(
      "SELECT COUNT(*) AS count FROM customers WHERE active = TRUE AND created_at >= $1 AND created_at <= $2",
      [lastMonthStart, lastMonthEnd + "T23:59:59Z"]
    );

    res.json({
      totalCustomers: total,
      vipCustomers: vip,
      avgVisits,
      totalCLV: Math.round(totalSpent * 100) / 100,
      newThisMonth: parseInt(thisMonthNew[0].count),
      newLastMonth: parseInt(lastMonthNew[0].count),
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Internal server error." });
  }
});

// GET /api/customers/growth — monthly new vs returning for chart
router.get("/growth", async (_req, res) => {
  try {
    const { rows } = await query(`
      SELECT
        to_char(created_at, 'Mon') AS month,
        to_char(created_at, 'YYYY-MM') AS sort_key,
        COUNT(*) AS new_customers
      FROM customers WHERE active = TRUE AND created_at >= NOW() - INTERVAL '6 months'
      GROUP BY to_char(created_at, 'Mon'), to_char(created_at, 'YYYY-MM')
      ORDER BY sort_key
    `);

    // For returning, count visits per month
    const { rows: visitRows } = await query(`
      SELECT
        to_char(visit_date, 'Mon') AS month,
        to_char(visit_date, 'YYYY-MM') AS sort_key,
        COUNT(DISTINCT customer_id) AS returning_customers
      FROM customer_visits WHERE visit_date >= NOW() - INTERVAL '6 months'
      GROUP BY to_char(visit_date, 'Mon'), to_char(visit_date, 'YYYY-MM')
      ORDER BY sort_key
    `);

    // Merge into one array
    const monthMap = {};
    for (const r of rows) {
      monthMap[r.sort_key] = { month: r.month, new: parseInt(r.new_customers), returning: 0 };
    }
    for (const r of visitRows) {
      if (!monthMap[r.sort_key]) monthMap[r.sort_key] = { month: r.month, new: 0, returning: 0 };
      monthMap[r.sort_key].returning = parseInt(r.returning_customers);
    }

    const growth = Object.entries(monthMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);

    res.json(growth);
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Internal server error." });
  }
});

// GET /api/customers/:id
router.get("/:id", async (req, res) => {
  try {
    const { rows } = await query("SELECT * FROM customers WHERE id = $1 AND active = TRUE", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Customer not found." });
    res.json(mapCustomer(rows[0]));
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Internal server error." });
  }
});

// POST /api/customers — create customer
router.post("/", async (req, res) => {
  const { name, email, phone, segment, favorite, notes } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: "Name is required." });
  if (segment && !VALID_SEGMENTS.includes(segment)) return res.status(400).json({ error: `Segment must be one of: ${VALID_SEGMENTS.join(", ")}` });

  try {
    const { rows } = await query(`
      INSERT INTO customers (name, email, phone, segment, favorite, notes)
      VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [name.trim(), email?.trim() || null, phone?.trim() || null,
        segment || "Normal", favorite?.trim() || null, notes?.trim() || null]
    );
    res.status(201).json(mapCustomer(rows[0]));
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Internal server error." });
  }
});

// PUT /api/customers/:id — update customer
router.put("/:id", async (req, res) => {
  try {
    const { rows: existing } = await query("SELECT id FROM customers WHERE id = $1 AND active = TRUE", [req.params.id]);
    if (!existing.length) return res.status(404).json({ error: "Customer not found." });

    const { name, email, phone, segment, favorite, notes } = req.body;
    if (segment && !VALID_SEGMENTS.includes(segment)) return res.status(400).json({ error: `Segment must be one of: ${VALID_SEGMENTS.join(", ")}` });

    const { rows } = await query(`
      UPDATE customers SET
        name = COALESCE($2, name), email = $3, phone = $4,
        segment = COALESCE($5, segment), favorite = $6, notes = $7
      WHERE id = $1 RETURNING *`,
      [req.params.id, name?.trim(), email?.trim() || null, phone?.trim() || null,
        segment, favorite?.trim() || null, notes?.trim() || null]
    );
    res.json(mapCustomer(rows[0]));
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Internal server error." });
  }
});

// DELETE /api/customers/:id — soft delete
router.delete("/:id", async (req, res) => {
  try {
    const result = await query("UPDATE customers SET active = FALSE WHERE id = $1 AND active = TRUE", [req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: "Customer not found." });
    res.json({ success: true });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Internal server error." });
  }
});

// POST /api/customers/:id/visit — record a visit (updates visits + totalSpent + lastVisit)
router.post("/:id/visit", async (req, res) => {
  const { amount, date, notes } = req.body;
  const amountSpent = parseFloat(amount) || 0;
  const visitDate = date || new Date().toISOString().slice(0, 10);

  try {
    const { rows: existing } = await query("SELECT * FROM customers WHERE id = $1 AND active = TRUE", [req.params.id]);
    if (!existing.length) return res.status(404).json({ error: "Customer not found." });

    // Insert visit record
    await query(
      "INSERT INTO customer_visits (customer_id, visit_date, amount_spent, notes) VALUES ($1, $2, $3, $4)",
      [req.params.id, visitDate, amountSpent, notes?.trim() || null]
    );

    // Update customer aggregates
    const { rows } = await query(`
      UPDATE customers SET
        visits = visits + 1,
        total_spent = total_spent + $2,
        last_visit = GREATEST(last_visit, $3::date)
      WHERE id = $1 RETURNING *`,
      [req.params.id, amountSpent, visitDate]
    );

    // Auto-upgrade segment based on visits + spend
    const c = rows[0];
    let newSegment = c.segment;
    if (c.visits >= 50 || parseFloat(c.total_spent) >= 1000) newSegment = "VIP";
    else if (c.visits >= 20 || parseFloat(c.total_spent) >= 400) newSegment = "Regular";
    else if (c.visits >= 5) newSegment = "Normal";
    else newSegment = "Low";

    if (newSegment !== c.segment) {
      await query("UPDATE customers SET segment = $2 WHERE id = $1", [req.params.id, newSegment]);
      c.segment = newSegment;
    }

    res.json(mapCustomer(c));
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Internal server error." });
  }
});

// GET /api/customers/:id/visits — visit history for a customer
router.get("/:id/visits", async (req, res) => {
  try {
    const { rows } = await query(
      "SELECT * FROM customer_visits WHERE customer_id = $1 ORDER BY visit_date DESC LIMIT 50",
      [req.params.id]
    );
    res.json(rows.map((r) => ({
      id: r.id,
      visitDate: r.visit_date.toISOString().slice(0, 10),
      amountSpent: parseFloat(r.amount_spent),
      notes: r.notes || "",
      createdAt: r.created_at,
    })));
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Internal server error." });
  }
});

export default router;
