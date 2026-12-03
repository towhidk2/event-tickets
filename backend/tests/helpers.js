import { pool } from '../src/db.js';
import { migrate } from '../src/migrate.js';

export const ADMIN = { Authorization: `Bearer ${process.env.ADMIN_PASSWORD}` };

// Fresh, empty tables before each test.
export async function resetDb() {
  await migrate();
  await pool.query('TRUNCATE events, registrations, email_outbox RESTART IDENTITY CASCADE');
}

export async function createEvent({ capacity = 10, title = 'Test Workshop' } = {}) {
  const { rows } = await pool.query(
    `INSERT INTO events (title, description, venue, starts_at, capacity)
     VALUES ($1, 'desc', 'Room 1', now() + interval '7 days', $2) RETURNING *`,
    [title, capacity],
  );
  return rows[0];
}

export const attendee = (n = 1) => ({ name: `Attendee ${n}`, email: `attendee${n}@example.com`, phone: '+880 1712 345678' });
