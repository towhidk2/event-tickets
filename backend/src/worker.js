import http from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { config } from './config.js';
import { pool } from './db.js';
import { createTransport } from './email.js';
import { logger } from './logger.js';
import { metricsHandler } from './metrics.js';
import { migrate } from './migrate.js';
import { drainOutbox } from './outbox.js';

// Separate process (same image as the API, different command) that drains
// the email outbox. Run as many replicas as you like: SKIP LOCKED keeps
// them from sending the same email twice.

let running = true;
let lastLoopAt = Date.now();

async function loop(transport) {
  while (running) {
    try {
      const handled = await drainOutbox(transport);
      if (handled) logger.debug({ handled }, 'outbox batch processed');
    } catch (err) {
      logger.error({ err }, 'outbox loop error');
    }
    lastLoopAt = Date.now();
    await sleep(config.worker.pollIntervalMs);
  }
}

// Small HTTP server just for probes and Prometheus.
function startHttp() {
  const server = http.createServer(async (req, res) => {
    if (req.url === '/healthz') {
      // Unhealthy if the loop has been stuck for a long time.
      const stuck = Date.now() - lastLoopAt > Math.max(config.worker.pollIntervalMs * 10, 120_000);
      res.writeHead(stuck ? 503 : 200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ status: stuck ? 'stuck' : 'ok' }));
    }
    if (req.url === '/metrics') {
      const shim = { set: (k, v) => res.setHeader(k, v), send: (body) => res.end(body) };
      return metricsHandler(req, shim);
    }
    res.writeHead(404).end();
  });
  server.listen(config.worker.port, () => logger.info({ port: config.worker.port }, 'worker http listening'));
  return server;
}

async function main() {
  if (!config.ticketSecret) throw new Error('Missing required environment variable: TICKET_HMAC_SECRET');
  await migrate();
  const server = startHttp();
  const transport = createTransport();
  logger.info({ smtpHost: config.smtp.host, smtpPort: config.smtp.port }, 'worker started');

  const shutdown = (signal) => {
    logger.info({ signal }, 'worker shutting down');
    running = false;
    server.close();
    setTimeout(() => pool.end().then(() => process.exit(0)), config.worker.pollIntervalMs + 500);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  await loop(transport);
}

main().catch((err) => {
  logger.fatal({ err }, 'worker failed to start');
  process.exit(1);
});
