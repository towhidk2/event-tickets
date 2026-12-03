import { createApp } from './app.js';
import { assertConfig, config } from './config.js';
import { pool } from './db.js';
import { logger } from './logger.js';
import { migrate } from './migrate.js';
import { seed } from './seed.js';

async function main() {
  assertConfig();
  await migrate();
  if (config.seedSampleData) await seed();

  const server = createApp().listen(config.port, () => logger.info({ port: config.port }, 'API listening'));

  // Kubernetes sends SIGTERM before stopping a pod: finish in-flight requests, then exit.
  const shutdown = (signal) => {
    logger.info({ signal }, 'shutting down');
    server.close(() => pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((err) => {
  logger.fatal({ err }, 'API failed to start');
  process.exit(1);
});
