import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { ticketLookupLimiter } from '../src/routes/public.js';
import { attendee, createEvent, resetDb } from './helpers.js';

const app = createApp();
beforeEach(async () => {
  ticketLookupLimiter.reset();
  await resetDb();
});
after(() => pool.end());

describe('POST /api/events/:id/register', () => {
  test('creates a registration and returns a ticket code', async () => {
    const event = await createEvent();
    const res = await request(app).post(`/api/events/${event.id}/register`).send(attendee());

    assert.equal(res.status, 201);
    assert.match(res.body.ticketCode, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    const { rows } = await pool.query('SELECT * FROM registrations WHERE ticket_code = $1', [res.body.ticketCode]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].email, 'attendee1@example.com');
  });

  test('rejects invalid input with per-field errors', async () => {
    const event = await createEvent();
    const res = await request(app)
      .post(`/api/events/${event.id}/register`)
      .send({ name: 'A', email: 'nope', phone: '' });

    assert.equal(res.status, 400);
    assert.deepEqual(Object.keys(res.body.fields).sort(), ['email', 'name', 'phone']);
  });

  test('rejects registration when the event is full', async () => {
    const event = await createEvent({ capacity: 2 });
    for (const n of [1, 2]) {
      assert.equal((await request(app).post(`/api/events/${event.id}/register`).send(attendee(n))).status, 201);
    }
    const res = await request(app).post(`/api/events/${event.id}/register`).send(attendee(3));

    assert.equal(res.status, 409);
    assert.equal(res.body.error, 'event_full');
  });

  test('never oversells under concurrent requests', async () => {
    const event = await createEvent({ capacity: 5 });
    const responses = await Promise.all(
      Array.from({ length: 20 }, (_, i) => request(app).post(`/api/events/${event.id}/register`).send(attendee(i))),
    );

    assert.equal(responses.filter((r) => r.status === 201).length, 5);
    assert.equal(responses.filter((r) => r.body.error === 'event_full').length, 15);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM registrations WHERE event_id = $1', [event.id]);
    assert.equal(rows[0].n, 5);
  });

  test('blocks a duplicate email for the same event (case-insensitive)', async () => {
    const event = await createEvent();
    await request(app).post(`/api/events/${event.id}/register`).send(attendee());
    const res = await request(app)
      .post(`/api/events/${event.id}/register`)
      .send({ ...attendee(), email: 'ATTENDEE1@Example.com' });

    assert.equal(res.status, 409);
    assert.equal(res.body.error, 'already_registered');
  });

  test('allows the same email for a different event', async () => {
    const first = await createEvent();
    const second = await createEvent({ title: 'Another' });
    await request(app).post(`/api/events/${first.id}/register`).send(attendee());
    const res = await request(app).post(`/api/events/${second.id}/register`).send(attendee());
    assert.equal(res.status, 201);
  });
});

describe('transactional outbox', () => {
  test('queues a pending email together with the registration', async () => {
    const event = await createEvent();
    const res = await request(app).post(`/api/events/${event.id}/register`).send(attendee());

    const { rows } = await pool.query(
      `SELECT o.status, o.attempts FROM email_outbox o
         JOIN registrations r ON r.id = o.registration_id WHERE r.ticket_code = $1`,
      [res.body.ticketCode],
    );
    assert.deepEqual(rows, [{ status: 'pending', attempts: 0 }]);
  });

  test('rolls back the registration if the outbox insert fails', async () => {
    const event = await createEvent();
    // Make every new outbox insert fail (NOT VALID still checks new rows).
    await pool.query('ALTER TABLE email_outbox ADD CONSTRAINT test_block CHECK (false) NOT VALID');
    try {
      const res = await request(app).post(`/api/events/${event.id}/register`).send(attendee());
      assert.equal(res.status, 500);
    } finally {
      await pool.query('ALTER TABLE email_outbox DROP CONSTRAINT test_block');
    }
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM registrations');
    assert.equal(rows[0].n, 0, 'registration must not exist without its outbox row');
  });
});

describe('tickets', () => {
  test('GET /api/tickets/:code returns details and a QR data URL', async () => {
    const event = await createEvent();
    const { body } = await request(app).post(`/api/events/${event.id}/register`).send(attendee());
    const res = await request(app).get(`/api/tickets/${body.ticketCode}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.name, 'Attendee 1');
    assert.equal(res.body.event.id, event.id);
    assert.match(res.body.qrDataUrl, /^data:image\/png;base64,/);
  });

  test('the ticket page shows a masked email, never the full address', async () => {
    const event = await createEvent();
    const { body } = await request(app).post(`/api/events/${event.id}/register`).send(attendee());
    const res = await request(app).get(`/api/tickets/${body.ticketCode}`);
    assert.equal(res.body.email, 'at***@example.com');
    assert.ok(!JSON.stringify(res.body).includes('attendee1@'));
  });

  test('guessing ticket codes is cut off after a few misses per IP', async () => {
    const event = await createEvent();
    const { body } = await request(app).post(`/api/events/${event.id}/register`).send(attendee());
    const lookup = (code) => request(app).get(`/api/tickets/${code}`);

    // A valid code doesn't use up the allowance.
    assert.equal((await lookup(body.ticketCode)).status, 200);
    for (const code of ['AAAA-AAAA', 'BBBB-BBBB', 'not-a-code']) assert.equal((await lookup(code)).status, 404);

    const blocked = await lookup(body.ticketCode);
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error, 'too_many_attempts');
    assert.ok(Number(blocked.headers['retry-after']) > 0);
    assert.equal((await request(app).post(`/api/tickets/${body.ticketCode}/resend`)).status, 429);
  });

  test('a spoofed X-Forwarded-For does not get around the limit', async () => {
    // nginx appends the real client IP, so only the rightmost entry is trusted.
    const lookup = (fake) =>
      request(app).get('/api/tickets/AAAA-AAAA').set('X-Forwarded-For', `${fake}, 203.0.113.7`);
    for (let i = 1; i <= 3; i++) assert.equal((await lookup(`10.0.0.${i}`)).status, 404);
    assert.equal((await lookup('10.0.0.99')).status, 429);

    const otherClient = await request(app).get('/api/tickets/AAAA-AAAA').set('X-Forwarded-For', '203.0.113.8');
    assert.equal(otherClient.status, 404);
  });

  test('resend is rate limited', async () => {
    const event = await createEvent();
    const { body } = await request(app).post(`/api/events/${event.id}/register`).send(attendee());
    // The registration itself just queued an email, so an immediate resend is throttled.
    const res = await request(app).post(`/api/tickets/${body.ticketCode}/resend`);
    assert.equal(res.status, 429);
    assert.ok(res.body.retryAfterSeconds > 0);

    await pool.query("UPDATE email_outbox SET created_at = now() - interval '2 minutes'");
    assert.equal((await request(app).post(`/api/tickets/${body.ticketCode}/resend`)).status, 202);
  });
});
