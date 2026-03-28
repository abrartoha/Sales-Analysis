import { Router } from "express";
import nodemailer from "nodemailer";
import { requireAuth } from "../middleware/auth.js";
import { generalLimiter } from "../middleware/rateLimiter.js";

const router = Router();

// All email routes require auth
router.use(requireAuth);

// Rate limit: max 20 email sends per 15 min (prevent abuse)
import rateLimit from "express-rate-limit";
const emailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: "Too many emails sent. Please wait before sending more." },
});

function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST || "smtp.gmail.com",
    port: parseInt(process.env.EMAIL_PORT || "587"),
    secure: process.env.EMAIL_SECURE === "true",
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });
}

function buildHtml({ recipientName, subject, message, senderName }) {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f8fafc; margin: 0; padding: 0; }
    .wrapper { max-width: 560px; margin: 40px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08); }
    .header { background: linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%); padding: 32px 40px; text-align: center; }
    .header h1 { color: #ffffff; margin: 0; font-size: 24px; letter-spacing: -0.5px; }
    .header p { color: #bfdbfe; margin: 4px 0 0; font-size: 13px; }
    .body { padding: 32px 40px; }
    .greeting { font-size: 16px; font-weight: 600; color: #1e293b; margin-bottom: 16px; }
    .message { font-size: 15px; color: #475569; line-height: 1.7; white-space: pre-wrap; }
    .divider { border: none; border-top: 1px solid #e2e8f0; margin: 28px 0; }
    .footer { padding: 0 40px 32px; text-align: center; }
    .footer p { font-size: 12px; color: #94a3b8; margin: 4px 0; }
    .badge { display: inline-block; background: #eff6ff; color: #2563eb; font-size: 11px; font-weight: 600; padding: 4px 10px; border-radius: 999px; letter-spacing: 0.5px; margin-bottom: 12px; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <h1>☕ InsightBrew</h1>
      <p>Melbourne Cafe Analytics</p>
    </div>
    <div class="body">
      <p class="greeting">Hi ${recipientName || "Valued Customer"},</p>
      <p class="message">${message.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>
      <hr class="divider" />
      <p style="font-size:13px; color:#64748b; margin:0;">
        Warm regards,<br />
        <strong style="color:#1e293b;">${senderName || "The InsightBrew Team"}</strong>
      </p>
    </div>
    <div class="footer">
      <span class="badge">INSIGHTBREW</span>
      <p>Melbourne CBD · Fitzroy · South Yarra</p>
      <p style="margin-top:8px; font-size:11px; color:#cbd5e1;">
        You received this because you're a valued customer.
        Reply to unsubscribe.
      </p>
    </div>
  </div>
</body>
</html>`;
}

// POST /api/email/send
// Body: { recipients: [{ name, email }], subject, message, senderName? }
router.post("/send", emailLimiter, async (req, res) => {
  const { recipients, subject, message, senderName } = req.body;

  if (!Array.isArray(recipients) || recipients.length === 0) {
    return res.status(400).json({ error: "At least one recipient is required." });
  }
  if (recipients.length > 50) {
    return res.status(400).json({ error: "Maximum 50 recipients per send." });
  }
  if (!subject?.trim()) {
    return res.status(400).json({ error: "Subject is required." });
  }
  if (!message?.trim()) {
    return res.status(400).json({ error: "Message is required." });
  }

  // Validate emails
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const invalid = recipients.filter((r) => !emailRegex.test(r.email));
  if (invalid.length > 0) {
    return res.status(400).json({ error: `Invalid email address: ${invalid[0].email}` });
  }

  if (!process.env.EMAIL_USER || process.env.EMAIL_USER === "your_gmail@gmail.com") {
    return res.status(503).json({
      error: "Email is not configured. Please set EMAIL_USER and EMAIL_PASS in the backend .env file.",
    });
  }

  const transporter = createTransporter();

  try {
    // Verify SMTP connection first
    await transporter.verify();
  } catch {
    return res.status(503).json({ error: "Cannot connect to email server. Check your EMAIL credentials in .env." });
  }

  const results = { sent: [], failed: [] };

  // Send individually so each email is personalised
  for (const recipient of recipients) {
    try {
      await transporter.sendMail({
        from: process.env.EMAIL_FROM || `InsightBrew <${process.env.EMAIL_USER}>`,
        to: recipient.email,
        subject,
        text: `Hi ${recipient.name || "Customer"},\n\n${message}\n\nRegards,\n${senderName || "InsightBrew Team"}`,
        html: buildHtml({ recipientName: recipient.name, subject, message, senderName }),
      });
      results.sent.push(recipient.email);
    } catch (err) {
      results.failed.push({ email: recipient.email, reason: err.message });
    }
  }

  const allFailed = results.sent.length === 0;
  return res.status(allFailed ? 500 : 200).json({
    message: allFailed
      ? "All emails failed to send."
      : `Sent ${results.sent.length} email(s)${results.failed.length ? `, ${results.failed.length} failed` : ""}.`,
    ...results,
  });
});

export default router;
