import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { config } from './config.js';

// No 0/O, 1/I/L so codes are easy to read out and type in by hand.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
// Largest multiple of the alphabet size that fits in a byte: bytes at or above
// it are skipped so every character is equally likely (no modulo bias).
const UNBIASED_LIMIT = 256 - (256 % ALPHABET.length);

// Random human-friendly ticket code, e.g. "K7QP-3MXA".
export function generateTicketCode() {
  const chars = [];
  while (chars.length < 8) {
    for (const b of crypto.randomBytes(16)) {
      if (b < UNBIASED_LIMIT && chars.length < 8) chars.push(ALPHABET[b % ALPHABET.length]);
    }
  }
  return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}

// Normalises what a staff member types: lower-case, spaces, missing dash.
export function normalizeTicketCode(input) {
  const raw = String(input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (raw.length !== 8) return null;
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

/*
 * What goes inside the QR code (format version 2):
 *
 *   ET2.<kid>.<eventId>.<CODE>.<SIG>      e.g. ET2.QF.1.K7QP3MXA.MZXW6YTBOI...
 *
 *   ET2      Format marker and version: tells our tickets apart from any
 *            other QR code, and lets the format change later.
 *   kid      Which signing key was used (2 chars derived from the secret), so
 *            the secret can be rotated without voiding tickets already emailed.
 *   eventId  The session the ticket is for. Signed, and checked against the
 *            database at the door.
 *   CODE     The 8-character ticket code printed under the QR, without the dash.
 *   SIG      HMAC-SHA256 of "ET2|kid|eventId|CODE", base32, first 26 chars (130 bits).
 *
 * Everything is A-Z, 0-9 and ".", so the QR encoder uses alphanumeric mode,
 * which gives a less dense code that scans faster than byte mode.
 *
 * Deliberately not in the QR: name, email and phone (photos of tickets get
 * shared), event title and date (they can change after the email is sent;
 * the server has them), and check-in state (it changes; the server is the
 * source of truth).
 */
const FORMAT = 'ET2';
const SIG_LENGTH = 26;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32(buffer) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

const keyId = (secret) => base32(crypto.createHash('sha256').update(`ticket-kid|${secret}`).digest()).slice(0, 2);

// Current key first: it signs new tickets. The previous one (if set) is still
// accepted at the door, for rotating the secret before an event.
function signingKeys() {
  return [config.ticketSecret, config.ticketSecretPrevious].filter(Boolean).map((secret) => ({ secret, kid: keyId(secret) }));
}

function signV2(secret, kid, eventId, code) {
  const mac = crypto.createHmac('sha256', secret).update(`${FORMAT}|${kid}|${eventId}|${code}`).digest();
  return base32(mac).slice(0, SIG_LENGTH);
}

function safeEqual(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function qrPayloadFor({ code, eventId }) {
  const [{ secret, kid }] = signingKeys();
  const compact = code.replace('-', '');
  return `${FORMAT}.${kid}.${eventId}.${compact}.${signV2(secret, kid, eventId, compact)}`;
}

function verifyV2(text) {
  const parts = text.split('.');
  if (parts.length !== 5) return null;
  const [, kid, eventIdText, compact, signature] = parts;
  if (!/^\d{1,10}$/.test(eventIdText) || !/^[A-Z0-9]{8}$/.test(compact)) return null;
  const valid = signingKeys().some(
    (key) => key.kid === kid && safeEqual(signV2(key.secret, kid, eventIdText, compact), signature),
  );
  return valid ? { code: normalizeTicketCode(compact), eventId: Number(eventIdText) } : null;
}

// Format 1, "<CODE>.<22-char base64url HMAC of CODE>": tickets emailed before
// format 2. Still accepted so they keep working; it carries no event id.
function verifyV1(text) {
  const [code, signature, extra] = text.split('.');
  if (!code || !signature || extra !== undefined) return null;
  const valid = signingKeys().some((key) =>
    safeEqual(crypto.createHmac('sha256', key.secret).update(code).digest('base64url').slice(0, 22), signature),
  );
  return valid ? { code, eventId: null } : null;
}

// Returns { code, eventId } when the signature is valid, otherwise null.
// eventId is null for format-1 tickets.
export function verifyQrPayload(payload) {
  const text = String(payload || '').trim();
  if (text.toUpperCase().startsWith(`${FORMAT}.`)) return verifyV2(text.toUpperCase());
  return verifyV1(text);
}

const QR_OPTIONS = { errorCorrectionLevel: 'M', margin: 2, width: 480 };

export function qrDataUrl(ticket) {
  return QRCode.toDataURL(qrPayloadFor(ticket), QR_OPTIONS);
}

export function qrPngBuffer(ticket) {
  return QRCode.toBuffer(qrPayloadFor(ticket), { ...QR_OPTIONS, type: 'png' });
}
