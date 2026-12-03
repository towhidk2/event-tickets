-- Events attendees can register for.
CREATE TABLE events (
  id          SERIAL PRIMARY KEY,
  title       TEXT        NOT NULL,
  description TEXT        NOT NULL DEFAULT '',
  venue       TEXT        NOT NULL,
  starts_at   TIMESTAMPTZ NOT NULL,
  capacity    INTEGER     NOT NULL CHECK (capacity > 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per ticket. Emails are stored lower-case so the unique
-- constraint blocks "Alice@x.com" and "alice@x.com" both registering.
CREATE TABLE registrations (
  id            SERIAL PRIMARY KEY,
  event_id      INTEGER     NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  name          TEXT        NOT NULL,
  email         TEXT        NOT NULL,
  phone         TEXT        NOT NULL,
  ticket_code   TEXT        NOT NULL UNIQUE,
  checked_in_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (event_id, email)
);

-- Transactional outbox: written in the same transaction as the
-- registration, drained by the worker process.
CREATE TABLE email_outbox (
  id              SERIAL PRIMARY KEY,
  registration_id INTEGER     NOT NULL REFERENCES registrations (id) ON DELETE CASCADE,
  status          TEXT        NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'sent', 'failed')),
  attempts        INTEGER     NOT NULL DEFAULT 0,
  last_error      TEXT,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at         TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX email_outbox_due_idx ON email_outbox (next_attempt_at) WHERE status = 'pending';
CREATE INDEX email_outbox_registration_idx ON email_outbox (registration_id, created_at DESC);
CREATE INDEX registrations_event_idx ON registrations (event_id);
