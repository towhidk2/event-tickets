// All configuration comes from environment variables (12-factor style).
// See .env.example in the repository root for the full list.

const bool = (value, fallback = false) =>
  value === undefined || value === '' ? fallback : ['1', 'true', 'yes'].includes(value.toLowerCase());

const int = (value, fallback) => (value === undefined || value === '' ? fallback : Number.parseInt(value, 10));

export const config = {
  port: int(process.env.PORT, 3000),
  logLevel: process.env.LOG_LEVEL || 'info',
  // How many reverse proxies sit in front of the backend. Client IPs (used for
  // rate limiting) are read from that many X-Forwarded-For entries from the
  // right; anything further left was sent by the client and can't be trusted.
  // Docker Compose: 1 (frontend nginx). Kubernetes: 2 (ingress + frontend nginx).
  trustProxyHops: int(process.env.TRUST_PROXY_HOPS, 1),
  databaseUrl: process.env.DATABASE_URL || 'postgres://tickets:tickets@localhost:5432/tickets',

  // Secret used to sign QR payloads so tickets can't be forged.
  ticketSecret: process.env.TICKET_HMAC_SECRET,
  // Optional: the secret used before the last rotation. QR codes signed with it
  // are still accepted at check-in; new tickets use ticketSecret.
  ticketSecretPrevious: process.env.TICKET_HMAC_SECRET_PREVIOUS || '',
  // Single shared password for admin + door staff (see README: Keycloak exercise).
  adminPassword: process.env.ADMIN_PASSWORD,

  // Base URL of the frontend, used for links inside emails.
  publicUrl: (process.env.PUBLIC_URL || 'http://localhost:8080').replace(/\/$/, ''),
  // Timezone used when formatting event dates in emails.
  displayTimezone: process.env.DISPLAY_TIMEZONE || 'UTC',

  seedSampleData: bool(process.env.SEED_SAMPLE_DATA),
  resendCooldownSeconds: int(process.env.RESEND_COOLDOWN_SECONDS, 60),
  // Unknown or malformed ticket codes allowed per client IP per window on the
  // public ticket endpoints, before they answer 429.
  ticketLookupMaxMisses: int(process.env.TICKET_LOOKUP_MAX_MISSES, 20),
  ticketLookupWindowSeconds: int(process.env.TICKET_LOOKUP_WINDOW_SECONDS, 600),

  smtp: {
    host: process.env.SMTP_HOST || 'localhost',
    port: int(process.env.SMTP_PORT, 1025),
    secure: bool(process.env.SMTP_SECURE), // true = implicit TLS (port 465)
    requireTls: bool(process.env.SMTP_REQUIRE_TLS), // true = STARTTLS required
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: process.env.SMTP_FROM || 'DevOps Workshop <tickets@example.com>',
  },

  worker: {
    port: int(process.env.WORKER_PORT, 9100),
    pollIntervalMs: int(process.env.WORKER_POLL_INTERVAL_MS, 2000),
    batchSize: int(process.env.WORKER_BATCH_SIZE, 20),
    maxAttempts: int(process.env.EMAIL_MAX_ATTEMPTS, 5),
    backoffBaseSeconds: int(process.env.EMAIL_BACKOFF_BASE_SECONDS, 30),
  },
};

// Fail fast on startup instead of failing on the first request.
export function assertConfig() {
  const missing = [];
  if (!config.ticketSecret) missing.push('TICKET_HMAC_SECRET');
  if (!config.adminPassword) missing.push('ADMIN_PASSWORD');
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}
