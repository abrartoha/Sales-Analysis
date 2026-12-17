/**
 * AI Insights: detected triggers and the recommendations written for them.
 *
 *   GET  /api/suggestions               pending recommendations
 *   GET  /api/suggestions/stats         counts, last scan time, engine mode
 *   GET  /api/suggestions/history       everything, newest first (?limit=&offset=)
 *   GET  /api/suggestions/triggers      recent trigger feed
 *   POST /api/suggestions/run           scan now
 *   POST /api/suggestions/:id/approve
 *   POST /api/suggestions/:id/reject    { feedback? }
 */
import { Router } from "express";
import { z } from "zod";
import { aiStatus } from "../ai/anthropicClient.js";
import { getLastScanAt, runAllChecks } from "../ai/patternEngine.js";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { idParams, optionalText, validate } from "../middleware/validate.js";
import { refreshAlerts } from "../services/alertService.js";
import { notFound } from "../utils/httpError.js";

const router = Router();
router.use(requireAuth);

function mapSuggestion(row) {
  return {
    id: row.id,
    triggerId: row.trigger_id,
    suggestionType: row.suggestion_type,
    title: row.title,
    description: row.description,
    actionItems: row.action_items ?? [],
    reasoning: row.reasoning,
    expectedImpact: row.expected_impact,
    status: row.status,
    generatedBy: row.generated_by,
    rejectionFeedback: row.rejection_feedback,
    approvedAt: row.approved_at,
    rejectedAt: row.rejected_at,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapTrigger(row) {
  return {
    id: row.id,
    triggerType: row.trigger_type,
    severity: row.severity,
    title: row.title,
    details: row.details,
    resolved: row.resolved,
    detectedAt: row.detected_at,
  };
}

router.get("/", async (_req, res) => {
  const { rows } = await query(
    `SELECT * FROM ai_suggestions
     WHERE status = 'pending' AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 20`,
  );
  res.json(rows.map(mapSuggestion));
});

router.get("/stats", async (_req, res) => {
  const { rows } = await query(`
    SELECT COUNT(*) FILTER (WHERE status = 'pending' AND expires_at > NOW())::int AS pending,
           COUNT(*) FILTER (WHERE status = 'approved')::int AS approved,
           COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected,
           COUNT(*) FILTER (WHERE status = 'expired' OR (status = 'pending' AND expires_at <= NOW()))::int AS expired,
           COUNT(*)::int AS total,
           MAX(created_at) AS latest
    FROM ai_suggestions`);
  const stats = rows[0];
  res.json({
    pending: stats.pending,
    approved: stats.approved,
    rejected: stats.rejected,
    expired: stats.expired,
    total: stats.total,
    // The in-memory scan time is lost on restart; fall back to the newest suggestion.
    lastScanAt: getLastScanAt() ?? stats.latest,
    engine: aiStatus(),
  });
});

router.get(
  "/history",
  validate({
    query: z.object({
      limit: z.coerce.number().int().min(1).max(100).default(20),
      offset: z.coerce.number().int().min(0).default(0),
    }),
  }),
  async (req, res) => {
    const { limit, offset } = req.valid.query;
    const [list, count] = await Promise.all([
      query("SELECT * FROM ai_suggestions ORDER BY created_at DESC LIMIT $1 OFFSET $2", [limit, offset]),
      query("SELECT COUNT(*)::int AS count FROM ai_suggestions"),
    ]);
    res.json({ suggestions: list.rows.map(mapSuggestion), total: count.rows[0].count, limit, offset });
  },
);

router.get("/triggers", async (_req, res) => {
  const { rows } = await query("SELECT * FROM ai_triggers ORDER BY detected_at DESC LIMIT 50");
  res.json(rows.map(mapTrigger));
});

router.post("/run", async (_req, res) => {
  const results = await runAllChecks();
  await refreshAlerts();
  res.json({
    message: "Scan complete",
    triggersFound: results.triggers.length,
    suggestionsGenerated: results.suggestions.length,
    triggers: results.triggers,
    suggestions: results.suggestions.map(mapSuggestion),
  });
});

router.post("/:id/approve", validate({ params: idParams }), async (req, res) => {
  const { rows } = await query(
    `UPDATE ai_suggestions SET status = 'approved', approved_at = NOW()
     WHERE id = $1 AND status = 'pending' RETURNING *`,
    [req.valid.params.id],
  );
  if (!rows.length) throw notFound("Suggestion not found or no longer pending.");
  res.json(mapSuggestion(rows[0]));
});

router.post(
  "/:id/reject",
  validate({ params: idParams, body: z.object({ feedback: optionalText(1000) }) }),
  async (req, res) => {
    const { rows } = await query(
      `UPDATE ai_suggestions SET status = 'rejected', rejected_at = NOW(), rejection_feedback = $2
       WHERE id = $1 AND status = 'pending' RETURNING *`,
      [req.valid.params.id, req.valid.body.feedback],
    );
    if (!rows.length) throw notFound("Suggestion not found or no longer pending.");
    res.json(mapSuggestion(rows[0]));
  },
);

export default router;
