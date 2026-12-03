import { Router } from 'express';
import { requireAdmin } from '../auth.js';
import { pool } from '../db.js';
import { checkinsTotal } from '../metrics.js';
import { normalizeTicketCode, verifyQrPayload } from '../tickets.js';

export const checkinRouter = Router();

// Body: { payload: "<QR content>" } from the camera, or { code: "K7QP-3MXA" }
// typed by staff. Optional eventId rejects tickets for a different event.
// Always answers 200 with result = valid | already_checked_in | invalid.
checkinRouter.post('/checkin', requireAdmin, async (req, res) => {
  const { payload, code: typedCode, eventId } = req.body || {};
  const scanned = payload ? verifyQrPayload(payload) : null;
  const code = payload ? scanned?.code : normalizeTicketCode(typedCode);

  const reply = (result, extra = {}) => {
    checkinsTotal.inc({ result });
    req.log.info({ result, reason: extra.reason, ticketCode: code }, 'check-in');
    res.json({ result, ...extra });
  };

  if (!code) return reply('invalid', { reason: payload ? 'bad_signature' : 'bad_code' });

  const found = await pool.query(
    `SELECT r.id, r.name, r.ticket_code, r.event_id, e.title, e.capacity
       FROM registrations r JOIN events e ON e.id = r.event_id
      WHERE r.ticket_code = $1`,
    [code],
  );
  if (!found.rows.length) return reply('invalid', { reason: 'unknown_ticket' });
  const ticket = found.rows[0];
  // The QR's event id is signed, so a mismatch means the payload doesn't belong
  // to this ticket. Treat it like a forged code.
  if (scanned?.eventId && scanned.eventId !== ticket.event_id) {
    return reply('invalid', { reason: 'bad_signature' });
  }
  if (eventId && Number(eventId) !== ticket.event_id) {
    return reply('invalid', { reason: 'wrong_event', event: { id: ticket.event_id, title: ticket.title } });
  }

  // Atomic: only the first scan flips checked_in_at from NULL.
  const updated = await pool.query(
    'UPDATE registrations SET checked_in_at = now() WHERE id = $1 AND checked_in_at IS NULL RETURNING checked_in_at',
    [ticket.id],
  );
  const current = updated.rows.length
    ? updated.rows[0]
    : (await pool.query('SELECT checked_in_at FROM registrations WHERE id = $1', [ticket.id])).rows[0];
  const stats = await pool.query(
    'SELECT count(checked_in_at)::int AS checked_in FROM registrations WHERE event_id = $1',
    [ticket.event_id],
  );

  reply(updated.rows.length ? 'valid' : 'already_checked_in', {
    attendee: { name: ticket.name, ticketCode: ticket.ticket_code },
    event: { id: ticket.event_id, title: ticket.title },
    checkedInAt: current.checked_in_at,
    stats: { checkedIn: stats.rows[0].checked_in, capacity: ticket.capacity },
  });
});
