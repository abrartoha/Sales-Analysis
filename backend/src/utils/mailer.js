/**
 * Shared email utility — reusable transporter and send helpers.
 * Used by: routes/email.js, routes/roster.js, routes/availability.js
 */
import nodemailer from "nodemailer";

/** Creates and returns a Nodemailer transporter configured from .env */
export function createTransporter() {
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

/** Returns true if email credentials are configured */
export function isEmailConfigured() {
  return !!(
    process.env.EMAIL_USER &&
    process.env.EMAIL_PASS &&
    process.env.EMAIL_USER !== "your_gmail@gmail.com"
  );
}

/**
 * Sends a single email.
 * @param {object} params
 * @param {string} params.to         - recipient email
 * @param {string} params.toName     - recipient name
 * @param {string} params.subject
 * @param {string} params.html       - HTML body
 * @param {string} [params.text]     - plaintext fallback
 * @returns {Promise<void>}
 */
export async function sendEmail({ to, toName, subject, html, text }) {
  if (!isEmailConfigured()) {
    throw new Error("Email credentials not configured. Set EMAIL_USER and EMAIL_PASS in .env");
  }
  const transporter = createTransporter();
  await transporter.verify();
  await transporter.sendMail({
    from: process.env.EMAIL_FROM || `InsightBrew <${process.env.EMAIL_USER}>`,
    to: toName ? `${toName} <${to}>` : to,
    subject,
    html,
    text: text || html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
  });
}

/**
 * Sends to multiple recipients, collecting results.
 * @param {Array<{ email: string, name?: string }>} recipients
 * @param {string} subject
 * @param {Function} buildHtml - (recipient) => string
 * @returns {{ sent: string[], failed: Array<{ email: string, reason: string }> }}
 */
export async function sendBulkEmail(recipients, subject, buildHtml) {
  if (!isEmailConfigured()) {
    throw new Error("Email credentials not configured.");
  }
  const transporter = createTransporter();
  await transporter.verify();

  const results = { sent: [], failed: [] };

  for (const recipient of recipients) {
    try {
      const html = buildHtml(recipient);
      await transporter.sendMail({
        from: process.env.EMAIL_FROM || `InsightBrew <${process.env.EMAIL_USER}>`,
        to: recipient.name ? `${recipient.name} <${recipient.email}>` : recipient.email,
        subject,
        html,
        text: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
      });
      results.sent.push(recipient.email);
    } catch (err) {
      results.failed.push({ email: recipient.email, reason: err.message });
    }
  }

  return results;
}

/**
 * Standard InsightBrew email wrapper HTML.
 * @param {object} params
 * @param {string} params.recipientName
 * @param {string} params.bodyHtml     - inner HTML for the body section
 * @param {string} [params.footerNote]
 * @returns {string} full HTML email
 */
export function buildBaseEmail({ recipientName, bodyHtml, footerNote }) {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f1f5f9; margin: 0; padding: 0; }
    .wrapper { max-width: 600px; margin: 32px auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08); }
    .header { background: linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%); padding: 28px 36px; text-align: center; }
    .header h1 { color: #fff; margin: 0; font-size: 22px; letter-spacing: -0.5px; }
    .header p { color: #bfdbfe; margin: 4px 0 0; font-size: 12px; }
    .body { padding: 28px 36px; }
    .greeting { font-size: 15px; font-weight: 600; color: #1e293b; margin-bottom: 16px; }
    .divider { border: none; border-top: 1px solid #e2e8f0; margin: 24px 0; }
    .footer { padding: 0 36px 28px; text-align: center; }
    .footer p { font-size: 11px; color: #94a3b8; margin: 4px 0; }
    .badge { display: inline-block; background: #eff6ff; color: #2563eb; font-size: 10px; font-weight: 700; padding: 3px 10px; border-radius: 999px; letter-spacing: 0.5px; margin-bottom: 10px; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #f8fafc; text-align: left; padding: 8px 12px; font-size: 12px; color: #64748b; border-bottom: 1px solid #e2e8f0; }
    td { padding: 8px 12px; font-size: 13px; color: #374151; border-bottom: 1px solid #f1f5f9; }
    .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; }
    .pill-green { background: #dcfce7; color: #15803d; }
    .pill-blue { background: #dbeafe; color: #1d4ed8; }
    .pill-orange { background: #ffedd5; color: #c2410c; }
    .pill-red { background: #fee2e2; color: #dc2626; }
    .btn { display: inline-block; padding: 10px 24px; background: #2563eb; color: #ffffff !important; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 14px; margin-top: 16px; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <h1>☕ InsightBrew</h1>
      <p>Melbourne Cafe · Staff Portal</p>
    </div>
    <div class="body">
      <p class="greeting">Hi ${escHtml(recipientName || "Team Member")},</p>
      ${bodyHtml}
      <hr class="divider" />
      <p style="font-size:12px; color:#64748b; margin:0;">
        Questions? Contact your manager or reply to this email.<br/>
        <strong style="color:#1e293b;">InsightBrew Management</strong>
      </p>
    </div>
    <div class="footer">
      <span class="badge">INSIGHTBREW STAFF</span>
      <p>Melbourne CBD · Fitzroy · South Yarra</p>
      ${footerNote ? `<p style="margin-top:8px;">${escHtml(footerNote)}</p>` : ""}
    </div>
  </div>
</body>
</html>`;
}

/** Simple HTML escape */
export function escHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
