import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { qrPayloadFor } from '../src/tickets.js';
import { ADMIN, attendee, createEvent, resetDb } from './helpers.js';

const app = createApp();
beforeEach(resetDb);
after(() => pool.end());

async function registerOne() {
  const event = await createEvent();
  const res = await request(app).post(`/api/events/${event.id}/register`).send(attendee());
  return { event, code: res.body.ticketCode };
}

const checkin = (body) => request(app).post('/api/checkin').set(ADMIN).send(body);

describe('POST /api/checkin', () => {
  test('valid ticket is checked in with a timestamp', async () => {
    const { event, code } = await registerOne();
    const res = await checkin({ payload: qrPayloadFor({ code, eventId: event.id }), eventId: event.id });

    assert.equal(res.status, 200);
    assert.equal(res.body.result, 'valid');
    assert.equal(res.body.attendee.name, 'Attendee 1');
    assert.ok(res.body.checkedInAt);
    assert.deepEqual(res.body.stats, { checkedIn: 1, capacity: 10 });
  });

  test('second scan reports already checked in, with the original time', async () => {
    const { event, code } = await registerOne();
    const first = await checkin({ payload: qrPayloadFor({ code, eventId: event.id }) });
    const second = await checkin({ payload: qrPayloadFor({ code, eventId: event.id }) });

    assert.equal(second.body.result, 'already_checked_in');
    assert.equal(second.body.checkedInAt, first.body.checkedInAt);
  });

  test('a forged signature is invalid and does not check anyone in', async () => {
    const { event, code } = await registerOne();
    const real = qrPayloadFor({ code, eventId: event.id });
    const res = await checkin({ payload: `${real.slice(0, -4)}AAAA` });

    assert.equal(res.body.result, 'invalid');
    assert.equal(res.body.reason, 'bad_signature');
    const { rows } = await pool.query('SELECT checked_in_at FROM registrations');
    assert.equal(rows[0].checked_in_at, null);
  });

  test('a ticket for another event is invalid', async () => {
    const { event, code } = await registerOne();
    const other = await createEvent({ title: 'Other' });
    const res = await checkin({ payload: qrPayloadFor({ code, eventId: event.id }), eventId: other.id });
    assert.equal(res.body.result, 'invalid');
    assert.equal(res.body.reason, 'wrong_event');
  });

  test('a QR signed for a different event than the ticket is invalid', async () => {
    const { code } = await registerOne();
    const other = await createEvent({ title: 'Other' });
    const res = await checkin({ payload: qrPayloadFor({ code, eventId: other.id }) });
    assert.equal(res.body.result, 'invalid');
    assert.equal(res.body.reason, 'bad_signature');
  });

  test('format-1 QR codes from tickets emailed earlier still work', async () => {
    const { code } = await registerOne();
    const sig = crypto.createHmac('sha256', config.ticketSecret).update(code).digest('base64url').slice(0, 22);
    const res = await checkin({ payload: `${code}.${sig}` });
    assert.equal(res.body.result, 'valid');
  });

  test('after rotating the secret, tickets signed with the previous one still work', async () => {
    const { event, code } = await registerOne();
    const oldTicket = qrPayloadFor({ code, eventId: event.id });
    const original = config.ticketSecret;
    try {
      config.ticketSecretPrevious = original;
      config.ticketSecret = 'rotated-secret';
      assert.equal((await checkin({ payload: oldTicket })).body.result, 'valid');

      config.ticketSecretPrevious = '';
      const again = await checkin({ payload: oldTicket });
      assert.equal(again.body.reason, 'bad_signature');
    } finally {
      config.ticketSecret = original;
      config.ticketSecretPrevious = '';
    }
  });

  test('staff can check in by typing the ticket code', async () => {
    const { code } = await registerOne();
    const res = await checkin({ code: code.toLowerCase().replace('-', ' ') });
    assert.equal(res.body.result, 'valid');
  });

  test('requires the admin password', async () => {
    const res = await request(app).post('/api/checkin').send({ payload: 'x.y' });
    assert.equal(res.status, 401);
  });
});
