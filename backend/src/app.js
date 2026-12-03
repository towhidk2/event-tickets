import express from 'express';
import { pinoHttp } from 'pino-http';
import { config } from './config.js';
import { pool } from './db.js';
import { logger } from './logger.js';
import { httpMetrics, metricsHandler } from './metrics.js';
import { adminRouter } from './routes/admin.js';
import { checkinRouter } from './routes/checkin.js';
import { publicRouter } from './routes/public.js';

const QUIET_PATHS = new Set(['/healthz', '/readyz', '/metrics']);

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // Trust only our own proxies; `true` would let clients pick their IP via X-Forwarded-For.
  app.set('trust proxy', config.trustProxyHops);

  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => QUIET_PATHS.has(req.url) },
      serializers: {
        req: (req) => ({ method: req.method, url: req.url }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    }),
  );
  app.use(httpMetrics);
  app.use(express.json({ limit: '20kb' }));

  // Liveness: the process is up. Readiness: it can reach the database.
  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
  app.get('/readyz', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'database unavailable' });
    }
  });
  app.get('/metrics', metricsHandler);

  app.use('/api', publicRouter);
  app.use('/api', checkinRouter);
  app.use('/api/admin', adminRouter);

  app.use('/api', (_req, res) => res.status(404).json({ error: 'not_found' }));

  // Express 5 forwards rejected promises from async handlers here.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid_json' });
    req.log.error({ err }, 'unhandled error');
    res.status(500).json({ error: 'internal_error' });
  });

  return app;
}
