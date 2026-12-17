/**
 * Customer email.
 *
 *   GET  /api/email/status   is outbound email configured?
 *   POST /api/email/send     send a message to chosen customers
 *
 * Recipients are named by customer id and looked up here, so this endpoint
 * cannot be pointed at arbitrary addresses, and customers who have opted out
 * of marketing are always skipped.
 */
import { Router } from "express";
import { z } from "zod";
import { config } from "../config/env.js";
import { query } from "../db/pool.js";
import { requireAuth } from "../middleware/auth.js";
import { emailLimiter } from "../middleware/rateLimiters.js";
import { requiredText, uuid, validate } from "../middleware/validate.js";
import { badRequest, serviceUnavailable } from "../utils/httpError.js";
import { escHtml, isEmailConfigured, sendBulkEmail } from "../utils/mailer.js";

const router = Router();
router.use(requireAuth);

const MAX_RECIPIENTS = 200;

const sendBody = z.object({
  customerIds: z.array(uuid).min(1, "Choose at least one customer.").max(MAX_RECIPIENTS),
  subject: requiredText(150, "Subject"),
  message: requiredText(5000, "Message"),
  senderName: z.string().trim().max(100).optional(),
});

function renderHtml({ recipientName, message, senderName }) {
  const business = escHtml(config.business.name);
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f8fafc; margin: 0; padding: 0; }
    .wrapper { max-width: 560px; margin: 40px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08); }
    .header { background: linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%); padding: 32px 40px; text-align: center; }
    .header h1 { color: #ffffff; margin: 0; font-size: 24px; letter-spacing: -0.5px; }
    .body { padding: 32px 40px; }
    .greeting { font-size: 16px; font-weight: 600; color: #1e293b; margin-bottom: 16px; }
    .message { font-size: 15px; color: #475569; line-height: 1.7; white-space: pre-wrap; }
    .divider { border: none; border-top: 1px solid #e2e8f0; margin: 28px 0; }
    .footer { padding: 0 40px 32px; text-align: center; }
    .footer p { font-size: 12px; color: #94a3b8; margin: 4px 0; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header"><h1>${business}</h1></div>
    <div class="body">
      <p class="greeting">Hi ${escHtml(recipientName || "there")},</p>
      <p class="message">${escHtml(message)}</p>
      <hr class="divider" />
      <p style="font-size:13px; color:#64748b; margin:0;">
        Warm regards,<br />
        <strong style="color:#1e293b;">${escHtml(senderName || `The ${config.business.name} Team`)}</strong>
      </p>
    </div>
    <div class="footer">
      <p>You are receiving this because you are a ${business} loyalty member.</p>
      <p>Reply to this email to stop receiving these messages.</p>
    </div>
  </div>
</body>
</html>`;
}

router.get("/status", (_req, res) => {
  res.json({ configured: isEmailConfigured(), maxRecipients: MAX_RECIPIENTS });
});

router.post("/send", emailLimiter, validate({ body: sendBody }), async (req, res) => {
  const { customerIds, subject, message, senderName } = req.valid.body;
  if (!isEmailConfigured()) {
    throw serviceUnavailable(
      "Email is not set up yet. Add EMAIL_USER and EMAIL_PASS to backend/.env and restart the server.",
    );
  }

  const { rows } = await query(
    `SELECT id, name, email, marketing_opt_in FROM customers
     WHERE id = ANY($1::uuid[]) AND active AND email IS NOT NULL`,
    [customerIds],
  );
  const recipients = rows
    .filter((row) => row.marketing_opt_in)
    .map((row) => ({ name: row.name, email: row.email }));
  const skipped = customerIds.length - recipients.length;
  if (!recipients.length) {
    throw badRequest("None of the selected customers can be emailed (no address on file, or opted out).");
  }

  const results = await sendBulkEmail(recipients, subject, (recipient) => ({
    html: renderHtml({ recipientName: recipient.name, message, senderName }),
    text: `Hi ${recipient.name || "there"},\n\n${message}\n\nRegards,\n${senderName || `The ${config.business.name} Team`}`,
  }));

  const allFailed = results.sent.length === 0;
  res.status(allFailed ? 502 : 200).json({
    message: allFailed
      ? "No emails could be delivered."
      : `Sent ${results.sent.length} email${results.sent.length === 1 ? "" : "s"}${results.failed.length ? `, ${results.failed.length} failed` : ""}${skipped ? `, ${skipped} skipped` : ""}.`,
    sent: results.sent.length,
    failed: results.failed.length,
    skipped,
  });
});

export default router;
