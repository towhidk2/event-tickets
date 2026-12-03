import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { ADMIN, attendee, createEvent, resetDb } from './helpers.js';

const app = createApp();
beforeEach(resetDb);
after(() => pool.end());

describe('admin API', () => {
  test('rejects requests without the password', async () => {
    assert.equal((await request(app).get('/api/admin/events')).status, 401);
    assert.equal((await request(app).get('/api/admin/events').set('Authorization', 'Bearer wrong')).status, 401);
  });

  test('creates an event', async () => {
    const res = await request(app)
      .post('/api/admin/events')
      .set(ADMIN)
      .send({ title: 'Helm Basics', venue: 'Room 2', startsAt: '2030-01-10T04:00:00Z', capacity: 30 });

    assert.equal(res.status, 201);
    assert.equal(res.body.title, 'Helm Basics');
    assert.equal(res.body.seatsLeft, 30);
  });

  test('validates event fields', async () => {
    const res = await request(app).post('/api/admin/events').set(ADMIN).send({ title: '', capacity: 0 });
    assert.equal(res.status, 400);
    assert.ok(res.body.fields.title && res.body.fields.capacity && res.body.fields.startsAt);
  });

  test('cannot lower capacity below current registrations', async () => {
    const event = await createEvent();
    await request(app).post(`/api/events/${event.id}/register`).send(attendee(1));
    await request(app).post(`/api/events/${event.id}/register`).send(attendee(2));
    const res = await request(app)
      .put(`/api/admin/events/${event.id}`)
      .set(ADMIN)
      .send({ title: event.title, venue: event.venue, startsAt: event.starts_at, capacity: 1 });
    assert.equal(res.status, 400);
    assert.match(res.body.fields.capacity, /\(2\)/);
  });

  test('lists attendees with email and check-in status, and resends', async () => {
    const event = await createEvent();
    await request(app).post(`/api/events/${event.id}/register`).send(attendee());
    const res = await request(app).get(`/api/admin/events/${event.id}/attendees`).set(ADMIN);

    assert.equal(res.status, 200);
    assert.equal(res.body.event.registered, 1);
    assert.equal(res.body.attendees[0].emailStatus, 'pending');
    assert.equal(res.body.attendees[0].checkedInAt, null);

    const resend = await request(app)
      .post(`/api/admin/registrations/${res.body.attendees[0].id}/resend`)
      .set(ADMIN);
    assert.equal(resend.status, 202);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM email_outbox');
    assert.equal(rows[0].n, 2);
  });

  test('exports attendees as CSV', async () => {
    const event = await createEvent();
    await request(app).post(`/api/events/${event.id}/register`).send({ ...attendee(), name: '=HYPERLINK("x")' });
    const res = await request(app).get(`/api/admin/events/${event.id}/export.csv`).set(ADMIN);

    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /text\/csv/);
    const [header, row] = res.text.trim().split('\r\n');
    assert.equal(header, 'name,email,phone,ticket_code,registered_at,email_status,checked_in_at');
    assert.ok(row.startsWith(`"'=HYPERLINK(""x"")"`), 'formula is neutralised and quotes escaped');
    assert.ok(row.includes('"+880 1712 345678"'), 'phone numbers are not mangled');
  });
});

describe('health endpoints', () => {
  test('/healthz, /readyz and /metrics respond', async () => {
    assert.equal((await request(app).get('/healthz')).status, 200);
    assert.equal((await request(app).get('/readyz')).status, 200);
    const metrics = await request(app).get('/metrics');
    assert.match(metrics.text, /outbox_pending/);
    assert.match(metrics.text, /registrations_total/);
  });
});
