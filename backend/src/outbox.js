import { config } from './config.js';
import { withTransaction } from './db.js';
import { buildTicketEmail } from './email.js';
import { logger } from './logger.js';
import { emailsFailedTotal, emailsSentTotal } from './metrics.js';

// Queue a ticket email. Pass the transaction's client so the outbox row
// commits (or rolls back) together with whatever else the caller wrote.
export async function enqueueTicketEmail(client, registrationId) {
  await client.query('INSERT INTO email_outbox (registration_id) VALUES ($1)', [registrationId]);
}

// Delay before the next try: base, 2x base, 4x base, ...
export function backoffSeconds(attempts) {
  return config.worker.backoffBaseSeconds * 2 ** (attempts - 1);
}

// Claims one due email, sends it and records the outcome.
// FOR UPDATE SKIP LOCKED means several workers never pick the same row.
// Returns 'sent' | 'retry' | 'failed', or null when nothing is due.
export async function processNextEmail(transport) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(`
      SELECT o.id AS outbox_id, o.attempts,
             r.name, r.email, r.ticket_code, r.event_id,
             e.title, e.description, e.venue, e.starts_at
        FROM email_outbox o
        JOIN registrations r ON r.id = o.registration_id
        JOIN events e        ON e.id = r.event_id
       WHERE o.status = 'pending' AND o.next_attempt_at <= now()
       ORDER BY o.next_attempt_at, o.id
       LIMIT 1
         FOR UPDATE OF o SKIP LOCKED`);
    if (rows.length === 0) return null;

    const job = rows[0];
    const log = logger.child({ outboxId: job.outbox_id, ticketCode: job.ticket_code });
    try {
      await transport.sendMail(await buildTicketEmail(job));
      await client.query(
        `UPDATE email_outbox
            SET status = 'sent', attempts = attempts + 1, sent_at = now(), last_error = NULL
          WHERE id = $1`,
        [job.outbox_id],
      );
      emailsSentTotal.inc();
      log.info('ticket email sent');
      return 'sent';
    } catch (err) {
      const attempts = job.attempts + 1;
      const giveUp = attempts >= config.worker.maxAttempts;
      await client.query(
        `UPDATE email_outbox
            SET attempts = $2,
                last_error = $3,
                status = CASE WHEN $4 THEN 'failed' ELSE 'pending' END,
                next_attempt_at = now() + make_interval(secs => $5)
          WHERE id = $1`,
        [job.outbox_id, attempts, String(err.message).slice(0, 500), giveUp, backoffSeconds(attempts)],
      );
      emailsFailedTotal.inc({ final: String(giveUp) });
      log.warn({ err: err.message, attempts }, giveUp ? 'ticket email failed, giving up' : 'ticket email failed, will retry');
      return giveUp ? 'failed' : 'retry';
    }
  });
}

// Processes up to batchSize due emails; returns how many were handled.
export async function drainOutbox(transport, batchSize = config.worker.batchSize) {
  let handled = 0;
  while (handled < batchSize && (await processNextEmail(transport))) handled++;
  return handled;
}
