import nodemailer from 'nodemailer';
import { config } from './config.js';
import { calendarUrl, escapeHtml, formatEventDate, formatEventTime, mapsUrl } from './format.js';
import { qrPngBuffer } from './tickets.js';

export function createTransport() {
  return nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    requireTLS: config.smtp.requireTls,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.password } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

const QR_CID = 'ticket-qr@event-tickets';

// Builds the ticket email for one registration (row joined with its event).
// The QR is embedded with a CID attachment (Gmail and Outlook block data: URLs)
// and attached a second time as a normal PNG file.
export async function buildTicketEmail(ticket) {
  const qr = await qrPngBuffer({ code: ticket.ticket_code, eventId: ticket.event_id });
  const startsAt = new Date(ticket.starts_at);
  const date = formatEventDate(startsAt);
  const time = formatEventTime(startsAt);
  const ticketUrl = `${config.publicUrl}/tickets/${encodeURIComponent(ticket.ticket_code)}`;
  const calUrl = calendarUrl(ticket);
  const firstName = ticket.name.split(' ')[0];

  const text = [
    `Hi ${firstName},`,
    '',
    `You're registered for ${ticket.title}.`,
    '',
    `Ticket code: ${ticket.ticket_code}`,
    `Date:  ${date}`,
    `Time:  ${time}`,
    `Venue: ${ticket.venue}`,
    '',
    'Show the QR code (attached) at the door, or give the ticket code to staff.',
    '',
    `View your ticket: ${ticketUrl}`,
    `Add to calendar: ${calUrl}`,
  ].join('\n');

  const e = escapeHtml;
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Your ticket</title></head>
<body style="margin:0;padding:0;background:#F1F5F9;font-family:Arial,Helvetica,sans-serif;color:#0F172A;">
<div style="display:none;max-height:0;overflow:hidden;">Your QR ticket for ${e(ticket.title)} on ${e(date)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F5F9;">
<tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#FFFFFF;border-radius:10px;border:1px solid #E2E8F0;">
    <tr><td style="background:#EAF4FC;padding:28px 32px;border-bottom:1px solid #D3E6F6;border-radius:10px 10px 0 0;color:#134A73;">
      <div style="font-size:13px;font-weight:bold;letter-spacing:1.5px;">DEVOPS WORKSHOP</div>
      <div style="margin-top:8px;font-size:24px;line-height:30px;font-weight:bold;">${e(ticket.title)}</div>
    </td></tr>
    <tr><td style="padding:28px 32px 8px;font-size:16px;line-height:24px;">
      <p style="margin:0 0 12px;">Hi ${e(firstName)},</p>
      <p style="margin:0;">You're in! Show this QR code at the door, on your phone or printed.</p>
    </td></tr>
    <tr><td align="center" style="padding:20px 32px 8px;">
      <table role="presentation" cellpadding="0" cellspacing="0" style="border:1px solid #E2E8F0;border-radius:10px;">
        <tr><td align="center" style="padding:20px 20px 8px;">
          <img src="cid:${QR_CID}" alt="QR code for ticket ${e(ticket.ticket_code)}" width="220" height="220" style="display:block;width:220px;height:220px;border:0;">
        </td></tr>
        <tr><td align="center" style="padding:0 20px 4px;font-size:11px;font-weight:bold;letter-spacing:1px;color:#5B6678;">TICKET CODE</td></tr>
        <tr><td align="center" style="padding:0 20px 20px;font-family:'Courier New',Courier,monospace;font-size:22px;font-weight:bold;letter-spacing:2px;">${e(ticket.ticket_code)}</td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:24px 32px 8px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC;border-radius:8px;">
        <tr>
          <td valign="top" style="padding:16px 12px 16px 20px;"><div style="font-size:11px;font-weight:bold;color:#5B6678;">DATE</div><div style="margin-top:4px;font-size:15px;font-weight:bold;">${e(date)}</div></td>
          <td valign="top" style="padding:16px 12px;"><div style="font-size:11px;font-weight:bold;color:#5B6678;">TIME</div><div style="margin-top:4px;font-size:15px;font-weight:bold;">${e(time)}</div></td>
          <td valign="top" style="padding:16px 20px 16px 12px;"><div style="font-size:11px;font-weight:bold;color:#5B6678;">VENUE</div><div style="margin-top:4px;font-size:15px;font-weight:bold;"><a href="${e(mapsUrl(ticket.venue))}" style="color:#0F172A;">${e(ticket.venue)}</a></div></td>
        </tr>
      </table>
    </td></tr>
    <tr><td style="padding:20px 32px 28px;">
      <table role="presentation" cellpadding="0" cellspacing="0"><tr>
        <td style="background:#2878BD;border-radius:6px;"><a href="${e(calUrl)}" style="display:inline-block;padding:14px 24px;font-size:16px;font-weight:bold;color:#FFFFFF;text-decoration:none;">Add to calendar</a></td>
        <td style="padding-left:16px;"><a href="${e(ticketUrl)}" style="font-size:15px;font-weight:bold;color:#185A8C;">View ticket online</a></td>
      </tr></table>
    </td></tr>
  </table>
  <p style="margin:20px 0 0;font-size:12px;line-height:18px;color:#5B6678;">You received this because you registered for a DevOps Workshop session.</p>
</td></tr>
</table>
</body>
</html>`;

  return {
    from: config.smtp.from,
    to: `"${ticket.name.replaceAll('"', '')}" <${ticket.email}>`,
    subject: `Your ticket: ${ticket.title}`,
    text,
    html,
    attachments: [
      { filename: 'qr.png', content: qr, contentType: 'image/png', cid: QR_CID, contentDisposition: 'inline' },
      { filename: `ticket-${ticket.ticket_code}.png`, content: qr, contentType: 'image/png' },
    ],
  };
}
