import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { generateTicketCode, qrPayloadFor, verifyQrPayload } from '../src/tickets.js';

describe('QR payload', () => {
  const ticket = { code: 'K7QP-3MXA', eventId: 42 };

  test('format 2 holds only the format, key id, event id, code and signature', () => {
    const payload = qrPayloadFor(ticket);
    assert.match(payload, /^ET2\.[A-Z2-7]{2}\.42\.K7QP3MXA\.[A-Z2-7]{26}$/);
  });

  test('uses only QR alphanumeric-mode characters', () => {
    assert.match(qrPayloadFor(ticket), /^[0-9A-Z .$%*+\-/:]+$/);
  });

  test('verifies to the ticket code and event id', () => {
    assert.deepEqual(verifyQrPayload(qrPayloadFor(ticket)), { code: 'K7QP-3MXA', eventId: 42 });
  });

  test('rejects a changed event id, code or signature', () => {
    const payload = qrPayloadFor(ticket);
    assert.equal(verifyQrPayload(payload.replace('.42.', '.43.')), null);
    assert.equal(verifyQrPayload(payload.replace('K7QP3MXA', 'K7QP3MXB')), null);
    assert.equal(verifyQrPayload(`${payload.slice(0, -1)}${payload.endsWith('A') ? 'B' : 'A'}`), null);
  });

  test('rejects text that is not a ticket', () => {
    for (const text of ['', 'hello', 'https://example.com', 'ET2.AA.1.K7QP3MXA', 'ET2.AA.x.K7QP3MXA.' + 'A'.repeat(26)]) {
      assert.equal(verifyQrPayload(text), null, text);
    }
  });
});

describe('generateTicketCode', () => {
  test('returns XXXX-XXXX from the unambiguous alphabet', () => {
    for (let i = 0; i < 200; i++) assert.match(generateTicketCode(), /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  });
});
