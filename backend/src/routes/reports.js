/**
 * Reports.
 *
 *   GET  /api/reports                      catalogue of available reports
 *   GET  /api/reports/schedule             weekly email settings and a preview of its figures
 *   PUT  /api/reports/schedule
 *   POST /api/reports/schedule/send-test   email the digest to the signed-in user now
 *   GET  /api/reports/:id?from=&to=&format=json|csv
 */
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { emailLimiter } from "../middleware/rateLimiters.js";
import { dateRangeQuery, email, resolveRange, validate } from "../middleware/validate.js";
import { listReports, runReport, sendWeeklyDigest, weeklyDigestPreview } from "../services/reportService.js";
import { getSetting, setSetting } from "../services/settingsService.js";
import { sendCsv, toCsv } from "../utils/csv.js";
import { notFound } from "../utils/httpError.js";
import { isEmailConfigured } from "../utils/mailer.js";

const router = Router();
router.use(requireAuth);

const reportQuery = dateRangeQuery.safeExtend({ format: z.enum(["json", "csv"]).default("json") });

const scheduleBody = z.object({
  enabled: z.boolean(),
  recipients: z.array(email).max(10, "At most 10 recipients."),
  weekday: z.number().int().min(0).max(6).default(1),
  hour: z.number().int().min(0).max(23).default(7),
});

router.get("/", (_req, res) => {
  res.json(listReports());
});

router.get("/schedule", async (_req, res) => {
  const [schedule, preview] = await Promise.all([getSetting("weeklyReport"), weeklyDigestPreview()]);
  res.json({ ...schedule, emailConfigured: isEmailConfigured(), preview });
});

router.put("/schedule", validate({ body: scheduleBody }), async (req, res) => {
  const schedule = await setSetting("weeklyReport", req.valid.body);
  res.json({ ...schedule, emailConfigured: isEmailConfigured() });
});

router.post("/schedule/send-test", emailLimiter, async (req, res) => {
  const result = await sendWeeklyDigest([req.user.email]);
  res.status(result.sent.length ? 200 : 502).json({
    message: result.sent.length
      ? `Test report sent to ${req.user.email}.`
      : "The test report could not be delivered.",
  });
});

router.get(
  "/:id",
  validate({ params: z.object({ id: z.string().regex(/^[a-z-]{3,40}$/) }), query: reportQuery }),
  async (req, res) => {
    const { format } = req.valid.query;
    const report = await runReport(req.valid.params.id, resolveRange(req.valid.query));
    if (!report) throw notFound("Report not found.");

    if (format === "csv") {
      const suffix = report.range ? `_${report.range.from}_to_${report.range.to}` : "";
      sendCsv(res, `${report.id}${suffix}.csv`, toCsv(report.rows, report.columns));
      return;
    }
    res.json(report);
  },
);

export default router;
