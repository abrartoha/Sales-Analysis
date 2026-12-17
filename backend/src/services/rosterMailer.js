/** The email each rostered staff member receives when a roster is sent. */
import { dayOfWeek, formatDate } from "../utils/dates.js";
import { buildBaseEmail, escHtml, sendBulkEmail } from "../utils/mailer.js";
import { calcHoursWorked } from "../utils/penaltyRates.js";

const hours = (shift) => calcHoursWorked(shift.startTime, shift.endTime, shift.breakMinutes ?? 0);

function dayTag(shift) {
  if (shift.isPublicHoliday) return '<span class="pill pill-red">Public Holiday</span>';
  const day = dayOfWeek(shift.date);
  if (day === 0) return '<span class="pill pill-orange">Sunday</span>';
  if (day === 6) return '<span class="pill pill-blue">Saturday</span>';
  return '<span class="pill pill-green">Weekday</span>';
}

function rowColour(shift) {
  if (shift.isPublicHoliday) return "#fff7ed";
  const day = dayOfWeek(shift.date);
  return day === 0 || day === 6 ? "#eff6ff" : "#ffffff";
}

function shiftRow(shift) {
  const day = formatDate(shift.date, { weekday: "long", day: "numeric", month: "short" });
  return `<tr style="background:${rowColour(shift)}">
    <td style="font-weight:600">${escHtml(day)}</td>
    <td>${escHtml(shift.startTime)} – ${escHtml(shift.endTime)}</td>
    <td>${shift.breakMinutes ? `${Number(shift.breakMinutes)} min` : "No break"}</td>
    <td style="text-align:center">${hours(shift).toFixed(1)}h</td>
    <td>${dayTag(shift)}</td>
    <td style="color:#64748b;font-style:italic">${escHtml(shift.note ?? "")}</td>
  </tr>`;
}

function rosterEmail(roster, shifts, recipientName) {
  const sorted = [...shifts].sort((a, b) => a.date.localeCompare(b.date));
  const totalHours = sorted.reduce((sum, shift) => sum + hours(shift), 0).toFixed(1);
  const week = `${formatDate(roster.weekStartDate)} to ${formatDate(roster.weekEndDate)}`;
  const managerNote = roster.note
    ? `<div style="background:#eff6ff; border-left:4px solid #3b82f6; padding:12px 16px; margin-top:20px; border-radius:0 8px 8px 0;">
         <p style="margin:0; font-size:13px; font-weight:600; color:#1e40af;">Note from management</p>
         <p style="margin:4px 0 0; font-size:13px; color:#1d4ed8;">${escHtml(roster.note)}</p>
       </div>`
    : "";

  const bodyHtml = `
    <p style="font-size:14px; color:#475569; margin-bottom:4px;">Here is your roster for the week of <strong>${escHtml(week)}</strong>.</p>
    <p style="font-size:13px; color:#64748b; margin-top:0;">You have <strong>${sorted.length} shift${sorted.length === 1 ? "" : "s"}</strong> this week totalling <strong>${totalHours} hours</strong>.</p>
    <table style="margin-top:16px; width:100%; border-collapse:collapse;">
      <thead><tr><th>Day &amp; Date</th><th>Shift</th><th>Break</th><th style="text-align:center">Hours</th><th>Day Type</th><th>Note</th></tr></thead>
      <tbody>${sorted.map(shiftRow).join("")}</tbody>
      <tfoot><tr style="background:#f8fafc; border-top:2px solid #e2e8f0;">
        <td colspan="3" style="font-weight:600; padding:10px 12px; font-size:13px;">Total this week</td>
        <td style="text-align:center; font-weight:700; font-size:15px; color:#1e293b;">${totalHours}h</td>
        <td colspan="2"></td>
      </tr></tfoot>
    </table>
    ${managerNote}
    <p style="margin-top:20px; font-size:12px; color:#94a3b8;">If you have any conflicts with this roster, please contact your manager as soon as possible.</p>`;

  return buildBaseEmail({
    recipientName,
    bodyHtml,
    footerNote: `${roster.branch} branch · Week of ${formatDate(roster.weekStartDate)}`,
  });
}

/**
 * Email each rostered, current staff member their own shifts.
 * @param {ReturnType<typeof import("./rosterService.js").mapRoster>} roster
 * @param {Array<ReturnType<typeof import("./rosterService.js").mapShift>>} shifts
 * @param {Map<string, { id: string, name: string, email: string, active: boolean }>} staff
 * @returns {Promise<{ sent: string[], failed: Array<{ email: string, reason: string }> }>}
 */
export async function sendRosterEmails(roster, shifts, staff) {
  const byStaff = new Map();
  for (const shift of shifts) {
    const member = staff.get(shift.staffId);
    if (!member?.active) continue;
    if (!byStaff.has(member.id)) byStaff.set(member.id, { member, shifts: [] });
    byStaff.get(member.id).shifts.push(shift);
  }

  const recipients = [...byStaff.values()].map(({ member }) => ({
    id: member.id,
    name: member.name,
    email: member.email,
  }));
  const subject = `Your roster – week of ${formatDate(roster.weekStartDate)}`;
  return sendBulkEmail(recipients, subject, (recipient) =>
    rosterEmail(roster, byStaff.get(recipient.id).shifts, recipient.name),
  );
}
