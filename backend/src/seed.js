import { pathToFileURL } from 'node:url';
import { config } from './config.js';
import { pool } from './db.js';
import { logger } from './logger.js';
import { migrate } from './migrate.js';

const SAMPLE_EVENTS = [
  {
    title: 'Kubernetes in Production: Hands-on Lab',
    description:
      'Deploy, scale and debug a real workload on a cluster. We cover rollouts, health probes, ' +
      'resource limits and reading the signals when things go wrong. Bring a laptop with kubectl installed.',
    venue: 'Innovation Hall, Level 4',
    daysFromNow: 14,
    capacity: 200,
  },
  {
    title: 'CI/CD Pipelines with GitLab Runners',
    description:
      'Build a pipeline from scratch: lint, test, build images with Kaniko and push to a registry. ' +
      'Ends with a deploy to Kubernetes.',
    venue: 'Lab 2, Tech Park Block B',
    daysFromNow: 21,
    capacity: 60,
  },
];

// Inserts the sample events only when the events table is empty, so it is safe to run on every start.
export async function seed() {
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM events');
  if (rows[0].n > 0) {
    logger.info('events already exist, skipping seed');
    return;
  }
  for (const e of SAMPLE_EVENTS) {
    await pool.query(
      `INSERT INTO events (title, description, venue, starts_at, capacity)
       -- 10:00 local time (DISPLAY_TIMEZONE), N days from today
       VALUES ($1, $2, $3,
               (date_trunc('day', now() AT TIME ZONE $6) + make_interval(days => $4, hours => 10)) AT TIME ZONE $6,
               $5)`,
      [e.title, e.description, e.venue, e.daysFromNow, e.capacity, config.displayTimezone],
    );
  }
  logger.info({ count: SAMPLE_EVENTS.length }, 'sample events inserted');
}

// `npm run seed`
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  migrate()
    .then(seed)
    .then(() => pool.end())
    .catch((err) => {
      logger.error({ err }, 'seed failed');
      process.exit(1);
    });
}
