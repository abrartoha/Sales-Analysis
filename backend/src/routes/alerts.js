/**
 * Notifications shown under the bell in the header.
 *
 *   GET  /api/alerts               latest notifications and the unread count
 *   POST /api/alerts/read-all      mark everything read
 *   POST /api/alerts/:id/read      mark one read
 */
import { Router } from "express";
import { query } from "../db/pool.js";
import { requireAuthAnyRole } from "../middleware/auth.js";
import { idParams, validate } from "../middleware/validate.js";
import { mapNotification, refreshAlerts } from "../services/alertService.js";
import { notFound } from "../utils/httpError.js";

const router = Router();
// Reading and dismissing notifications is available to read-only accounts too.
router.use(requireAuthAnyRole);

router.get("/", async (_req, res) => {
  await refreshAlerts();
  const [list, unread] = await Promise.all([
    query("SELECT * FROM notifications ORDER BY (read_at IS NULL) DESC, created_at DESC LIMIT 40"),
    query("SELECT COUNT(*)::int AS count FROM notifications WHERE read_at IS NULL"),
  ]);
  res.json({ unread: unread.rows[0].count, alerts: list.rows.map(mapNotification) });
});

router.post("/read-all", async (_req, res) => {
  const { rowCount } = await query("UPDATE notifications SET read_at = NOW() WHERE read_at IS NULL");
  res.json({ updated: rowCount });
});

router.post("/:id/read", validate({ params: idParams }), async (req, res) => {
  const { rows } = await query(
    "UPDATE notifications SET read_at = COALESCE(read_at, NOW()) WHERE id = $1 RETURNING *",
    [req.valid.params.id],
  );
  if (!rows.length) throw notFound("Notification not found.");
  res.json(mapNotification(rows[0]));
});

export default router;
