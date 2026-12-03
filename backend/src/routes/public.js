import { Router } from 'express';
import { config } from '../config.js';
import { pool, withTransaction } from '../db.js';
import { maskEmail } from '../format.js';
import { registrationsTotal } from '../metrics.js';
import { createMissLimiter } from '../rateLimit.js';
import { enqueueTicketEmail } from '../outbox.js';
import { EVENTS_WITH_COUNTS, queueResend } from '../queries.js';
import { toEvent } from '../serializers.js';
import { generateTicketCode, normalizeTicketCode, qrDataUrl } from '../tickets.js';
import { isEmpty, validateRegistration } from '../validation.js';

export const publicRouter = Router();

// Ticket codes are the only thing protecting a ticket page, so guessing them
// in bulk is cut off after a few misses per IP.
export const ticketLookupLimiter = createMissLimiter({
  max: config.ticketLookupMaxMisses,
  windowSeconds: config.ticketLookupWindowSeconds,
});

const eventId = (req) => {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
};

// Upcoming events (anything that started in the last 24 hours still shows).
publicRouter.get('/events', async (_req, res) => {
  const { rows } = await pool.query(
    `${EVENTS_WITH_COUNTS} WHERE e.starts_at > now() - interval '1 day' ORDER BY e.starts_at`,
  );
  res.json(rows.map(toEvent));
});

publicRouter.get('/events/:id', async (req, res) => {
  const { rows } = await pool.query(`${EVENTS_WITH_COUNTS} WHERE e.id = $1`, [eventId(req)]);
  if (!rows.length) return res.status(404).json({ error: 'not_found' });
  res.json(toEvent(rows[0]));
});

publicRouter.post('/events/:id/register', async (req, res) => {
  const { values, errors } = validateRegistration(req.body);
  if (!isEmpty(errors)) return res.status(400).json({ error: 'validation', fields: errors });

  const result = await withTransaction(async (client) => {
    // Lock the event row: concurrent registrations for the same event queue up
    // here, so the seat count below can't be oversold.
    const event = await client.query('SELECT capacity FROM events WHERE id = $1 FOR UPDATE', [eventId(req)]);
    if (!event.rows.length) return { status: 404, body: { error: 'not_found' } };

    const duplicate = await client.query('SELECT 1 FROM registrations WHERE event_id = $1 AND email = $2', [
      eventId(req),
      values.email,
    ]);
    if (duplicate.rows.length) return { status: 409, body: { error: 'already_registered' } };

    const taken = await client.query('SELECT count(*)::int AS n FROM registrations WHERE event_id = $1', [
      eventId(req),
    ]);
    if (taken.rows[0].n >= event.rows[0].capacity) return { status: 409, body: { error: 'event_full' } };

    const ticketCode = generateTicketCode();
    const inserted = await client.query(
      `INSERT INTO registrations (event_id, name, email, phone, ticket_code)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [eventId(req), values.name, values.email, values.phone, ticketCode],
    );
    // Same transaction: the email is queued if and only if the registration exists.
    await enqueueTicketEmail(client, inserted.rows[0].id);
    return { status: 201, body: { ticketCode } };
  });

  if (result.status === 201) {
    registrationsTotal.inc();
    req.log.info({ eventId: eventId(req), ticketCode: result.body.ticketCode }, 'registration created');
  }
  res.status(result.status).json(result.body);
});

// "Already registered? Resend my ticket" from the registration form.
// Always answers 202 so it can't be used to discover who registered.
publicRouter.post('/events/:id/resend', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const { rows } = await pool.query('SELECT id FROM registrations WHERE event_id = $1 AND email = $2', [
    eventId(req),
    email,
  ]);
  if (rows.length) await queueResend(pool, rows[0].id, config.resendCooldownSeconds);
  res.status(202).json({ queued: true });
});

publicRouter.get('/tickets/:code', ticketLookupLimiter.guard, async (req, res) => {
  const code = normalizeTicketCode(req.params.code);
  if (!code) {
    ticketLookupLimiter.miss(req);
    return res.status(404).json({ error: 'not_found' });
  }
  const { rows } = await pool.query(
    `SELECT r.*, e.title, e.description, e.venue, e.starts_at,
            (SELECT status FROM email_outbox o WHERE o.registration_id = r.id
              ORDER BY o.created_at DESC, o.id DESC LIMIT 1) AS email_status
       FROM registrations r JOIN events e ON e.id = r.event_id
      WHERE r.ticket_code = $1`,
    [code],
  );
  if (!rows.length) {
    ticketLookupLimiter.miss(req);
    return res.status(404).json({ error: 'not_found' });
  }
  const t = rows[0];
  res.json({
    ticketCode: t.ticket_code,
    name: t.name,
    // Masked: anyone with the ticket link (or a photo of the code) can open this.
    email: maskEmail(t.email),
    checkedInAt: t.checked_in_at,
    emailStatus: t.email_status,
    qrDataUrl: await qrDataUrl({ code: t.ticket_code, eventId: t.event_id }),
    event: { id: t.event_id, title: t.title, description: t.description, venue: t.venue, startsAt: t.starts_at },
  });
});

publicRouter.post('/tickets/:code/resend', ticketLookupLimiter.guard, async (req, res) => {
  const code = normalizeTicketCode(req.params.code);
  const { rows } = code ? await pool.query('SELECT id FROM registrations WHERE ticket_code = $1', [code]) : { rows: [] };
  if (!rows.length) {
    ticketLookupLimiter.miss(req);
    return res.status(404).json({ error: 'not_found' });
  }

  const result = await queueResend(pool, rows[0].id, config.resendCooldownSeconds);
  if (!result.queued) {
    res.set('Retry-After', String(result.retryAfterSeconds));
    return res.status(429).json({ error: 'rate_limited', retryAfterSeconds: result.retryAfterSeconds });
  }
  res.status(202).json({ queued: true });
});
