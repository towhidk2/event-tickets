import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { drainOutbox, processNextEmail } from '../src/outbox.js';
import { attendee, createEvent, resetDb } from './helpers.js';

const app = createApp();
beforeEach(resetDb);
after(() => pool.end());

// Fake SMTP transports.
const okTransport = () => {
  const sent = [];
  return { sent, sendMail: async (msg) => sent.push(msg) };
};
const brokenTransport = { sendMail: async () => { throw new Error('connect ECONNREFUSED'); } };

async function registerOne() {
  const event = await createEvent();
  await request(app).post(`/api/events/${event.id}/register`).send(attendee());
}

const outboxRow = async () => (await pool.query('SELECT * FROM email_outbox')).rows[0];
const makeDue = () => pool.query("UPDATE email_outbox SET next_attempt_at = now() WHERE status = 'pending'");

describe('email worker', () => {
  test('sends the ticket email and marks the outbox row sent', async () => {
    await registerOne();
    const transport = okTransport();

    assert.equal(await processNextEmail(transport), 'sent');

    const row = await outboxRow();
    assert.equal(row.status, 'sent');
    assert.equal(row.attempts, 1);
    assert.ok(row.sent_at);

    const [msg] = transport.sent;
    assert.match(msg.to, /attendee1@example\.com/);
    assert.match(msg.html, /cid:ticket-qr@event-tickets/, 'QR is embedded via CID');
    assert.ok(!msg.html.includes('data:image'), 'no data: URLs in the email');
    assert.equal(msg.attachments.length, 2, 'inline QR + downloadable PNG');
    assert.ok(msg.text.includes('Ticket code'), 'plain-text fallback');
  });

  test('does nothing when the outbox is empty', async () => {
    assert.equal(await processNextEmail(okTransport()), null);
  });

  test('retries with exponential backoff when SMTP fails', async () => {
    await registerOne();

    assert.equal(await processNextEmail(brokenTransport), 'retry');
    let row = await outboxRow();
    assert.equal(row.status, 'pending');
    assert.equal(row.attempts, 1);
    assert.match(row.last_error, /ECONNREFUSED/);
    const firstDelay = (row.next_attempt_at - Date.now()) / 1000;
    assert.ok(firstDelay > 8 && firstDelay <= 10, `first delay ~10s, got ${firstDelay}`);

    // Not due yet, so the worker leaves it alone.
    assert.equal(await processNextEmail(brokenTransport), null);

    await makeDue();
    await processNextEmail(brokenTransport);
    row = await outboxRow();
    const secondDelay = (row.next_attempt_at - Date.now()) / 1000;
    assert.ok(secondDelay > 18 && secondDelay <= 20, `second delay ~20s, got ${secondDelay}`);
  });

  test('marks the email failed after 5 attempts', async () => {
    await registerOne();
    const results = [];
    for (let i = 0; i < 5; i++) {
      results.push(await processNextEmail(brokenTransport));
      await makeDue();
    }
    assert.deepEqual(results, ['retry', 'retry', 'retry', 'retry', 'failed']);

    const row = await outboxRow();
    assert.equal(row.status, 'failed');
    assert.equal(row.attempts, 5);
    assert.equal(await processNextEmail(brokenTransport), null, 'failed rows are not retried');
  });

  test('two workers never send the same email twice', async () => {
    const event = await createEvent({ capacity: 50 });
    for (let i = 0; i < 10; i++) {
      await request(app).post(`/api/events/${event.id}/register`).send(attendee(i));
    }
    const a = okTransport();
    const b = okTransport();
    await Promise.all([drainOutbox(a), drainOutbox(b)]);

    const recipients = [...a.sent, ...b.sent].map((m) => m.to);
    assert.equal(recipients.length, 10);
    assert.equal(new Set(recipients).size, 10);
  });
});
