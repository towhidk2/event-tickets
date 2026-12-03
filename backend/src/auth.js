import crypto from 'node:crypto';
import { config } from './config.js';

// Minimal auth for the workshop: every admin/staff request sends the shared
// password as "Authorization: Bearer <password>". Replacing this with
// Keycloak (OIDC) is one of the workshop exercises.
const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();

export function requireAdmin(req, res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (token && crypto.timingSafeEqual(digest(token), digest(config.adminPassword))) return next();
  res.status(401).json({ error: 'unauthorized' });
}
