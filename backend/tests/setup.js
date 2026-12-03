// Loaded with `node --import` before any test file, so config.js sees these values.
process.env.DATABASE_URL ||= 'postgres://tickets:tickets@localhost:5432/tickets_test';
process.env.TICKET_HMAC_SECRET ||= 'test-secret';
process.env.ADMIN_PASSWORD ||= 'test-admin';
process.env.LOG_LEVEL ||= 'silent';
process.env.EMAIL_BACKOFF_BASE_SECONDS ||= '10';
process.env.EMAIL_MAX_ATTEMPTS ||= '5';
process.env.RESEND_COOLDOWN_SECONDS ||= '60';
process.env.TICKET_LOOKUP_MAX_MISSES ||= '3';
