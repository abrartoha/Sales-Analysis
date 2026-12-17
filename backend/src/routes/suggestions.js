// Suggestions API — routes for AI Agent suggestions (PostgreSQL)
import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { query } from "../db/pool.js";
import { runAllChecks, getLastScanAt } from "../ai/patternEngine.js";

const router = Router();
router.use(requireAuth);

// GET /api/suggestions — pending, non-expired suggestions
router.get("/", async (_req, res) => {
  try {
    const { rows } = await query(
      `SELECT id, trigger_id, suggestion_type, title, description, action_items,
              reasoning, expected_impact, status, expires_at, created_at
       FROM ai_suggestions
       WHERE status = 'pending' AND expires_at > NOW()
       ORDER BY created_at DESC
       LIMIT 20`
    );
    // Normalize for frontend (camelCase)
    const suggestions = rows.map(normalizeRow);
    res.json(suggestions);
  } catch (err) {
    console.error("[Suggestions] GET / error:", err.message);
    res.status(500).json({ error: "Failed to fetch suggestions" });
  }
});

// GET /api/suggestions/stats — summary counts + last scan time
router.get("/stats", async (_req, res) => {
  try {
    const { rows } = await query(`
      SELECT
        COUNT(*) FILTER (WHERE status = 'pending' AND expires_at > NOW()) AS pending,
        COUNT(*) FILTER (WHERE status = 'approved') AS approved,
        COUNT(*) FILTER (WHERE status = 'rejected') AS rejected,
        COUNT(*) FILTER (WHERE status = 'pending' AND expires_at <= NOW()) AS expired,
        COUNT(*) AS total
      FROM ai_suggestions
    `);
    const r = rows[0];
    res.json({
      pending: Number(r.pending),
      approved: Number(r.approved),
      rejected: Number(r.rejected),
      expired: Number(r.expired),
      total: Number(r.total),
      lastScanAt: getLastScanAt(),
    });
  } catch (err) {
    console.error("[Suggestions] GET /stats error:", err.message);
    res.status(500).json({ error: "Failed to fetch stats" });
  }
});

// GET /api/suggestions/history — paginated past suggestions
router.get("/history", async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 20, 100);
    const offset = parseInt(req.query.offset) || 0;

    const { rows } = await query(
      `SELECT * FROM ai_suggestions ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    const { rows: countRows } = await query("SELECT COUNT(*) FROM ai_suggestions");

    res.json({
      suggestions: rows.map(normalizeRow),
      total: Number(countRows[0].count),
      limit,
      offset,
    });
  } catch (err) {
    console.error("[Suggestions] GET /history error:", err.message);
    res.status(500).json({ error: "Failed to fetch history" });
  }
});

// GET /api/suggestions/triggers — recent trigger feed
router.get("/triggers", async (_req, res) => {
  try {
    const { rows } = await query(
      `SELECT id, trigger_type, severity, title, details, resolved, detected_at
       FROM ai_triggers
       ORDER BY detected_at DESC
       LIMIT 50`
    );
    const triggers = rows.map((r) => ({
      id: r.id,
      triggerType: r.trigger_type,
      severity: r.severity,
      title: r.title,
      details: r.details,
      resolved: r.resolved,
      detectedAt: r.detected_at,
    }));
    res.json(triggers);
  } catch (err) {
    console.error("[Suggestions] GET /triggers error:", err.message);
    res.status(500).json({ error: "Failed to fetch triggers" });
  }
});

// POST /api/suggestions/run — manually trigger a scan
router.post("/run", async (_req, res) => {
  try {
    const results = await runAllChecks();
    res.json({
      message: "Scan complete",
      triggersFound: results.triggers.length,
      suggestionsGenerated: results.suggestions.length,
      triggers: results.triggers,
      suggestions: results.suggestions,
    });
  } catch (err) {
    console.error("[Suggestions] Manual scan failed:", err.message);
    res.status(500).json({ error: "Scan failed: " + err.message });
  }
});

// POST /api/suggestions/:id/approve — approve a suggestion
router.post("/:id/approve", async (req, res) => {
  try {
    const { id } = req.params;
    const { rows } = await query(
      `UPDATE ai_suggestions SET status = 'approved', approved_at = NOW()
       WHERE id = $1 AND status = 'pending' RETURNING *`,
      [id]
    );
    if (rows.length === 0) return res.status(404).json({ error: "Suggestion not found or not pending" });
    res.json(normalizeRow(rows[0]));
  } catch (err) {
    console.error("[Suggestions] POST /approve error:", err.message);
    res.status(500).json({ error: "Failed to approve" });
  }
});

// POST /api/suggestions/:id/reject — reject with optional feedback
router.post("/:id/reject", async (req, res) => {
  try {
    const { id } = req.params;
    const { feedback } = req.body || {};
    const { rows } = await query(
      `UPDATE ai_suggestions SET status = 'rejected', rejected_at = NOW(), rejection_feedback = $2
       WHERE id = $1 AND status = 'pending' RETURNING *`,
      [id, feedback || null]
    );
    if (rows.length === 0) return res.status(404).json({ error: "Suggestion not found or not pending" });
    res.json(normalizeRow(rows[0]));
  } catch (err) {
    console.error("[Suggestions] POST /reject error:", err.message);
    res.status(500).json({ error: "Failed to reject" });
  }
});

// Normalize PostgreSQL snake_case rows to camelCase for frontend
function normalizeRow(r) {
  return {
    id: r.id,
    triggerId: r.trigger_id,
    suggestionType: r.suggestion_type,
    title: r.title,
    description: r.description,
    actionItems: r.action_items,
    reasoning: r.reasoning,
    expectedImpact: r.expected_impact,
    status: r.status,
    rejectionFeedback: r.rejection_feedback,
    approvedAt: r.approved_at,
    rejectedAt: r.rejected_at,
    expiresAt: r.expires_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export default router;
