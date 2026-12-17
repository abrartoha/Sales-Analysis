/**
 * Outbound email: one lazily-created SMTP transport shared by every sender
 * (customer messages, rosters, availability requests, scheduled reports).
 */
import nodemailer from "nodemailer";
import { config } from "../config/env.js";
import { serviceUnavailable } from "./httpError.js";
import { logger } from "./logger.js";

let transporter = null;

/** True when SMTP credentials are present in the environment. */
export function isEmailConfigured() {
  return config.email.isConfigured;
}

function getTransporter() {
  if (!isEmailConfigured()) {
    throw serviceUnavailable("Email is not configured. Set EMAIL_USER and EMAIL_PASS in backend/.env.");
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.email.host,
      port: config.email.port,
      secure: config.email.secure,
      auth: { user: config.email.user, pass: config.email.pass },
    });
  }
  return transporter;
}

/** Confirm the SMTP server accepts our credentials before queueing a batch. */
async function verifyConnection() {
  try {
    await getTransporter().verify();
  } catch (err) {
    if (err.status) throw err;
    logger.warn({ err: err.message }, "SMTP verification failed");
    throw serviceUnavailable(
      "Cannot connect to the email server. Check the EMAIL_* settings in backend/.env.",
    );
  }
}

function htmlToText(html) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Display names go into a header; strip anything that could break out of it. */
function mailbox(name, address) {
  const safeName = String(name ?? "")
    .replace(/[\r\n"<>]/g, "")
    .trim();
  return safeName ? { name: safeName, address } : address;
}

/**
 * Send one message.
 * @param {{ to: string, toName?: string, subject: string, html: string, text?: string }} message
 */
export async function sendEmail({ to, toName, subject, html, text }) {
  await verifyConnection();
  await getTransporter().sendMail({
    from: config.email.from,
    to: mailbox(toName, to),
    subject: String(subject).replace(/[\r\n]+/g, " "),
    html,
    text: text || htmlToText(html),
  });
}

/**
 * Send an individually rendered message to each recipient and report who it
 * reached. One failure never stops the rest of the batch.
 * @param {Array<{ email: string, name?: string }>} recipients
 * @param {string} subject
 * @param {(recipient: object) => string | { html: string, text?: string }} render
 * @returns {Promise<{ sent: string[], failed: Array<{ email: string, reason: string }> }>}
 */
export async function sendBulkEmail(recipients, subject, render) {
  await verifyConnection();
  const results = { sent: [], failed: [] };
  const cleanSubject = String(subject).replace(/[\r\n]+/g, " ");

  for (const recipient of recipients) {
    try {
      const rendered = render(recipient);
      const html = typeof rendered === "string" ? rendered : rendered.html;
      const text = typeof rendered === "string" ? undefined : rendered.text;
      await getTransporter().sendMail({
        from: config.email.from,
        to: mailbox(recipient.name, recipient.email),
        subject: cleanSubject,
        html,
        text: text || htmlToText(html),
      });
      results.sent.push(recipient.email);
    } catch (err) {
      logger.warn({ err: err.message }, "Email delivery failed");
      results.failed.push({ email: recipient.email, reason: "Delivery failed" });
    }
  }

  return results;
}

/**
 * Branded HTML wrapper shared by every transactional email.
 * @param {object} params
 * @param {string} [params.recipientName]
 * @param {string} params.bodyHtml inner HTML; the caller is responsible for escaping it
 * @param {string} [params.footerNote]
 * @param {string} [params.subtitle] line under the business name in the header
 * @param {string} [params.signOff] closing line above the signature
 * @returns {string} a complete HTML document
 */
export function buildBaseEmail({
  recipientName,
  bodyHtml,
  footerNote,
  subtitle = "Staff Portal",
  signOff = "Questions? Contact your manager or reply to this email.",
}) {
  const business = escHtml(config.business.name);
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
      <h1>${business}</h1>
      <p>${escHtml(subtitle)}</p>
    </div>
    <div class="body">
      <p class="greeting">Hi ${escHtml(recipientName || "Team Member")},</p>
      ${bodyHtml}
      <hr class="divider" />
      <p style="font-size:12px; color:#64748b; margin:0;">
        ${escHtml(signOff)}<br/>
        <strong style="color:#1e293b;">${business} Management</strong>
      </p>
    </div>
    <div class="footer">
      <span class="badge">${business.toUpperCase()}</span>
      ${footerNote ? `<p style="margin-top:8px;">${escHtml(footerNote)}</p>` : ""}
    </div>
  </div>
</body>
</html>`;
}

/** Escape a value for safe interpolation into HTML text or attribute values. */
export function escHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
