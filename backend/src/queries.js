// SQL shared by several routes.

// Events with live registration counts.
export const EVENTS_WITH_COUNTS = `
  SELECT e.*,
         (SELECT count(*)::int FROM registrations r WHERE r.event_id = e.id) AS registered
    FROM events e`;

// Events with every count the admin dashboard needs.
export const ADMIN_EVENTS_WITH_STATS = `
  SELECT e.*,
         count(r.id)::int                                   AS registered,
         count(r.checked_in_at)::int                        AS checked_in,
         count(*) FILTER (WHERE latest.status = 'failed')::int  AS emails_failed,
         count(*) FILTER (WHERE latest.status = 'pending')::int AS emails_pending
    FROM events e
    LEFT JOIN registrations r ON r.event_id = e.id
    LEFT JOIN LATERAL (
          SELECT status FROM email_outbox o
           WHERE o.registration_id = r.id
           ORDER BY o.created_at DESC, o.id DESC LIMIT 1
         ) latest ON true`;

// Queue another ticket email unless one was queued within the cooldown.
// Returns { queued: true } or { queued: false, retryAfterSeconds }.
export async function queueResend(client, registrationId, cooldownSeconds) {
  if (cooldownSeconds > 0) {
    const { rows } = await client.query(
      `SELECT ceil(extract(epoch FROM (created_at + make_interval(secs => $2) - now())))::int AS wait
         FROM email_outbox
        WHERE registration_id = $1 AND created_at > now() - make_interval(secs => $2)
        ORDER BY created_at DESC LIMIT 1`,
      [registrationId, cooldownSeconds],
    );
    if (rows.length) return { queued: false, retryAfterSeconds: Math.max(rows[0].wait, 1) };
  }
  await client.query('INSERT INTO email_outbox (registration_id) VALUES ($1)', [registrationId]);
  return { queued: true };
}
