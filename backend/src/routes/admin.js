import { Router } from 'express';
import { requireAdmin } from '../auth.js';
import { pool } from '../db.js';
import { ADMIN_EVENTS_WITH_STATS, queueResend } from '../queries.js';
import { toAdminEvent, toAttendee } from '../serializers.js';
import { isEmpty, validateEvent } from '../validation.js';

export const adminRouter = Router();
adminRouter.use(requireAdmin);

const eventId = (req) => {
  const id = Number(req.params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
};

async function loadAdminEvent(id) {
  const { rows } = await pool.query(`${ADMIN_EVENTS_WITH_STATS} WHERE e.id = $1 GROUP BY e.id`, [id]);
  return rows[0] ? toAdminEvent(rows[0]) : null;
}

const ATTENDEES_SQL = `
  SELECT r.*, latest.status AS email_status, latest.last_error AS email_error
    FROM registrations r
    LEFT JOIN LATERAL (
          SELECT status, last_error FROM email_outbox o
           WHERE o.registration_id = r.id
           ORDER BY o.created_at DESC, o.id DESC LIMIT 1
         ) latest ON true
   WHERE r.event_id = $1
   ORDER BY r.created_at DESC`;

// The frontend calls this to check the password before storing it.
adminRouter.post('/login', (_req, res) => res.status(204).end());

adminRouter.get('/events', async (_req, res) => {
  const { rows } = await pool.query(`${ADMIN_EVENTS_WITH_STATS} GROUP BY e.id ORDER BY e.starts_at DESC`);
  res.json(rows.map(toAdminEvent));
});

adminRouter.get('/events/:id', async (req, res) => {
  const event = await loadAdminEvent(eventId(req));
  if (!event) return res.status(404).json({ error: 'not_found' });
  res.json(event);
});

adminRouter.post('/events', async (req, res) => {
  const { values, errors } = validateEvent(req.body);
  if (!isEmpty(errors)) return res.status(400).json({ error: 'validation', fields: errors });
  const { rows } = await pool.query(
    `INSERT INTO events (title, description, venue, starts_at, capacity)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [values.title, values.description, values.venue, values.startsAt, values.capacity],
  );
  req.log.info({ eventId: rows[0].id }, 'event created');
  res.status(201).json(await loadAdminEvent(rows[0].id));
});

adminRouter.put('/events/:id', async (req, res) => {
  const { values, errors } = validateEvent(req.body);
  const current = await loadAdminEvent(eventId(req));
  if (!current) return res.status(404).json({ error: 'not_found' });
  if (!errors.capacity && values.capacity < current.registered) {
    errors.capacity = `Can't be lower than current registrations (${current.registered})`;
  }
  if (!isEmpty(errors)) return res.status(400).json({ error: 'validation', fields: errors });
  await pool.query(
    `UPDATE events SET title = $2, description = $3, venue = $4, starts_at = $5, capacity = $6 WHERE id = $1`,
    [current.id, values.title, values.description, values.venue, values.startsAt, values.capacity],
  );
  res.json(await loadAdminEvent(current.id));
});

adminRouter.get('/events/:id/attendees', async (req, res) => {
  const event = await loadAdminEvent(eventId(req));
  if (!event) return res.status(404).json({ error: 'not_found' });
  const { rows } = await pool.query(ATTENDEES_SQL, [event.id]);
  res.json({ event, attendees: rows.map(toAttendee) });
});

const csvCell = (value) => {
  const s = value instanceof Date ? value.toISOString() : String(value ?? '');
  // Quote everything, and stop spreadsheets from running values as formulas
  // (but leave phone numbers like "+880 1712 345678" alone).
  const looksLikeFormula = /^[=@\t\r]/.test(s) || (/^[+-]/.test(s) && !/^[+-][\d\s()-]+$/.test(s));
  const safe = looksLikeFormula ? `'${s}` : s;
  return `"${safe.replaceAll('"', '""')}"`;
};

adminRouter.get('/events/:id/export.csv', async (req, res) => {
  const id = eventId(req);
  const { rows } = await pool.query(ATTENDEES_SQL, [id]);
  const header = ['name', 'email', 'phone', 'ticket_code', 'registered_at', 'email_status', 'checked_in_at'];
  const lines = rows.map((r) =>
    [r.name, r.email, r.phone, r.ticket_code, r.created_at, r.email_status, r.checked_in_at].map(csvCell).join(','),
  );
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="event-${id}-attendees.csv"`);
  res.send([header.join(','), ...lines].join('\r\n') + '\r\n');
});

// Staff resend: no cooldown.
adminRouter.post('/registrations/:id/resend', async (req, res) => {
  const { rows } = await pool.query('SELECT id FROM registrations WHERE id = $1', [eventId(req)]);
  if (!rows.length) return res.status(404).json({ error: 'not_found' });
  await queueResend(pool, rows[0].id, 0);
  res.status(202).json({ queued: true });
});
