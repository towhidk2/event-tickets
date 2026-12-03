import client from 'prom-client';
import { pool } from './db.js';

export const register = new client.Registry();
client.collectDefaultMetrics({ register });

export const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'HTTP requests handled',
  labelNames: ['method', 'route', 'status'],
  registers: [register],
});

export const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'HTTP request latency',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register],
});

export const registrationsTotal = new client.Counter({
  name: 'registrations_total',
  help: 'Successful registrations',
  registers: [register],
});

export const checkinsTotal = new client.Counter({
  name: 'checkins_total',
  help: 'Check-in attempts by result (valid, already_checked_in, invalid)',
  labelNames: ['result'],
  registers: [register],
});

export const emailsSentTotal = new client.Counter({
  name: 'emails_sent_total',
  help: 'Ticket emails delivered to the SMTP server',
  registers: [register],
});

export const emailsFailedTotal = new client.Counter({
  name: 'emails_failed_total',
  help: 'Failed send attempts; final="true" when the email was given up on',
  labelNames: ['final'],
  registers: [register],
});

// Read from the database on every scrape, so every replica reports the same value.
export const outboxPending = new client.Gauge({
  name: 'outbox_pending',
  help: 'Emails waiting in the outbox',
  registers: [register],
  async collect() {
    try {
      const { rows } = await pool.query("SELECT count(*)::int AS n FROM email_outbox WHERE status = 'pending'");
      this.set(rows[0].n);
    } catch {
      // Database unavailable: keep the last value rather than failing the scrape.
    }
  },
});

// Express middleware recording count + latency per route template (e.g. /api/events/:id).
export function httpMetrics(req, res, next) {
  const stop = httpRequestDuration.startTimer();
  res.on('finish', () => {
    const route = req.route ? `${req.baseUrl}${req.route.path}` : 'unmatched';
    const labels = { method: req.method, route, status: String(res.statusCode) };
    httpRequestsTotal.inc(labels);
    stop(labels);
  });
  next();
}

export async function metricsHandler(_req, res) {
  res.set('Content-Type', register.contentType);
  res.send(await register.metrics());
}
