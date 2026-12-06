# Event Registration with QR Tickets

A small 3-tier app for a hands-on DevOps workshop. Attendees register on their phones and get a QR ticket by email. Staff scan tickets at the door.

The code is meant to be read, deployed and extended, so it favours clarity over cleverness.

| Tier     | Tech                                                                    |
| -------- | ----------------------------------------------------------------------- |
| Frontend | React + Vite, served by nginx (nginx also reverse-proxies `/api`)       |
| API      | Node.js 20 + Express 5, stateless REST                                  |
| Worker   | Same backend image, different command: drains the email outbox          |
| Database | PostgreSQL 16                                                           |
| Email    | Nodemailer over SMTP (Mailpit locally, any SMTP provider in production) |
| QR       | `qrcode` on the backend, `html5-qrcode` in the browser for scanning     |

## Architecture

```mermaid
flowchart LR
    phone["Phone / browser"] -->|HTTPS| fe["frontend<br/>nginx + React"]
    fe -->|"/api"| api["backend API<br/>Express (2+ replicas)"]
    api -->|"registration + outbox row<br/>(one transaction)"| db[("PostgreSQL")]
    worker["worker<br/>(same image)"] -->|"SELECT … FOR UPDATE<br/>SKIP LOCKED"| db
    worker -->|SMTP| smtp["Mailpit / SMTP provider"]
    smtp -->|ticket email| phone
    prom["Prometheus"] -.->|/metrics| api
    prom -.->|/metrics :9100| worker
```

### How a registration flows

1. `POST /api/events/:id/register` opens a transaction and locks the event row with `SELECT … FOR UPDATE`. Concurrent registrations for the same event queue up, so seats can't be oversold.
2. In that same transaction it checks for a duplicate email, checks capacity, inserts the registration and inserts an `email_outbox` row. Either both rows exist or neither does.
3. The API answers at once. It never talks to SMTP, so a slow or broken mail server can't break registration.
4. The worker polls for due outbox rows with `FOR UPDATE SKIP LOCKED`, so any number of workers can run without sending the same email twice. It sends the email and marks the row `sent`.
5. If SMTP fails, the worker retries with exponential backoff (30 s, 60 s, 120 s, 240 s). After 5 attempts it marks the row `failed`. Admins see that status and can resend.

### Tickets can't be forged

The QR code contains a signed reference to the ticket, nothing more:

```
ET2.<kid>.<eventId>.<CODE>.<SIG>        e.g. ET2.QF.1.K7QP3MXA.MZXW6YTBOIQGC3TEEBXW4ZJAMV
```

| Part | What it is |
| --- | --- |
| `ET2` | Format marker and version, so the scanner can tell our tickets from other QR codes |
| `kid` | Which signing key was used (derived from the secret), so the secret can be rotated |
| `eventId` | The session the ticket is for. Checked against the database at the door |
| `CODE` | The 8-character ticket code printed under the QR, without the dash |
| `SIG` | HMAC-SHA256 of `ET2\|kid\|eventId\|CODE` with `TICKET_HMAC_SECRET`, base32, 130 bits |

The check-in endpoint recomputes the signature, so a QR made up by someone else, or one with the event or code changed, is rejected as **invalid**. Everything is upper-case letters, digits and dots, so the QR uses alphanumeric mode, which gives a less dense code that scans faster.

The QR code deliberately leaves out:
- **Name, email and phone.** People post photos of their tickets.
- **Event title and date.** They can change after the email is sent, and the server has them.
- **Check-in state.** The server is the source of truth.

Tickets emailed before this format (`<CODE>.<signature>`) are still accepted.

**The ticket page is protected by the code alone,** so:
- **The email is masked** (`to***@gmail.com`) in `/api/tickets/:code`.
- **Guessing is cut off.** Each IP gets `TICKET_LOOKUP_MAX_MISSES` unknown codes per window before `/api/tickets/*` answers `429`. Valid lookups don't count. The client IP comes from the last `TRUST_PROXY_HOPS` entries of `X-Forwarded-For`, so a client can't fake it.

**Rotating the secret:** set `TICKET_HMAC_SECRET_PREVIOUS` to the old value and `TICKET_HMAC_SECRET` to a new one, then restart the backend and worker. New tickets are signed with the new secret, and tickets already emailed keep working. Remove the previous secret once those events are over.

Staff can also type the ticket code by hand. This needs the staff password, and codes are random 8-character strings.

### Ticket email

The email has an HTML part and a plain-text fallback. The QR is embedded inline as a CID attachment (`<img src="cid:…">`), because Gmail and Outlook block `data:` URLs. It is also attached as a normal PNG file.

## Repository layout

```
backend/            API + worker (one image)
  src/server.js     API entrypoint (runs migrations, then listens on :3000)
  src/worker.js     worker entrypoint (/healthz + /metrics on :9100)
  src/routes/       public, check-in and admin routes
  src/outbox.js     transactional outbox + retry/backoff logic
  src/tickets.js    ticket codes, HMAC signing, QR generation
  src/email.js      email template + SMTP transport
  migrations/       plain SQL, applied in order on startup
  tests/            node:test + supertest against a real Postgres
frontend/           React app + nginx config
docker-compose.yml  local stack
.gitlab-ci.yml      lint -> test -> build images with Kaniko -> push
.github/workflows/  GitHub Actions: CI (lint -> test -> push to Docker Hub) and CD (bump deployment repo), per app
.env.example        every setting, documented
```

## Run it locally (Docker Compose)

```bash
cp .env.example .env        # optional: the defaults work for local use
docker compose up --build
```

| What               | Where                                                         |
| ------------------ | ------------------------------------------------------------- |
| App                | http://localhost:8080                                         |
| Staff / admin      | http://localhost:8080/staff/login (password: `ADMIN_PASSWORD`, default `admin`) |
| Door scanner       | http://localhost:8080/staff/checkin                           |
| Mailpit (inbox)    | http://localhost:8025                                         |
| API metrics        | http://localhost:3000/metrics                                 |
| Worker metrics     | http://localhost:9100/metrics                                 |

Two sample events are seeded on first start (`SEED_SAMPLE_DATA=true`). If port 8080 is taken, set `FRONTEND_PORT` in `.env`.

> **Scanning with a phone:** browsers only allow camera access on `https://` or `localhost`. To scan from a phone during local testing, expose the app over HTTPS (for example `ngrok http 8080` or `cloudflared tunnel`). The scanner also has an "Enter code manually" fallback.

### Develop without Docker

```bash
docker compose up -d postgres mailpit          # just the dependencies
cd backend && npm install
DATABASE_URL=postgres://tickets:tickets@localhost:5432/tickets \
TICKET_HMAC_SECRET=dev ADMIN_PASSWORD=admin SEED_SAMPLE_DATA=true npm run dev
# second terminal
cd backend && DATABASE_URL=… TICKET_HMAC_SECRET=dev npm run worker
# third terminal
cd frontend && npm install && npm run dev     # http://localhost:5173, proxies /api to :3000
```

The `postgres` service doesn't publish its port by default. Add `ports: ["5432:5432"]` to it, or run your own Postgres.

### Tests

The backend tests run against a real Postgres, because they exercise transactions, row locks and `SKIP LOCKED`:

```bash
docker run -d --rm --name tickets-test-pg -p 5432:5432 \
  -e POSTGRES_USER=tickets -e POSTGRES_PASSWORD=tickets -e POSTGRES_DB=tickets_test postgres:16-alpine
cd backend && npm test          # uses DATABASE_URL, default postgres://tickets:tickets@localhost:5432/tickets_test
```

They cover:
- **Registration:** success, capacity limit (including 20 concurrent requests for 5 seats), duplicate email, and rolling back when the outbox insert fails.
- **Worker:** sends and marks `sent`, retries with growing backoff, marks `failed` after 5 attempts, and two workers never double-send.
- **Check-in:** valid, already checked in, forged signature, wrong event.
- **Admin:** auth, create/edit validation, CSV export.

## Configuration

Everything is set through environment variables. See [.env.example](.env.example) for the full list with comments. The important ones:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string |
| `TICKET_HMAC_SECRET` | Signs QR payloads. **Required.** To change it without voiding sent tickets, see *Rotating the secret*. |
| `TICKET_HMAC_SECRET_PREVIOUS` | Optional. The secret before the last rotation. QR codes signed with it are still accepted. |
| `ADMIN_PASSWORD` | Shared password for admin and door staff. **Required.** |
| `PUBLIC_URL` | Frontend URL used in email links |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_REQUIRE_TLS`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Mail server |
| `EMAIL_MAX_ATTEMPTS`, `EMAIL_BACKOFF_BASE_SECONDS`, `WORKER_POLL_INTERVAL_MS` | Worker retry behaviour |
| `DISPLAY_TIMEZONE` | Timezone for times printed in emails |
| `TICKET_LOOKUP_MAX_MISSES`, `TICKET_LOOKUP_WINDOW_SECONDS` | Unknown ticket codes allowed per IP (default 20 per 10 min) before `/api/tickets/*` answers `429` |
| `TRUST_PROXY_HOPS` | Reverse proxies in front of the backend, used to find the real client IP: `1` in Compose, `2` in Kubernetes |

## API

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/events` | Upcoming events with `seatsLeft` |
| GET | `/api/events/:id` | One event |
| POST | `/api/events/:id/register` | `{name, email, phone}` → `201 {ticketCode}`; `409 already_registered` / `event_full`; `400` with per-field errors |
| POST | `/api/events/:id/resend` | `{email}`: "already registered? resend my ticket". Always `202`. |
| GET | `/api/tickets/:code` | Ticket details (email masked) + QR as a data URL; `429` after too many unknown codes from one IP |
| POST | `/api/tickets/:code/resend` | Queues a new email; `429` within `RESEND_COOLDOWN_SECONDS` |
| POST | `/api/checkin` 🔒 | `{payload}` (QR content) or `{code}` (typed), optional `eventId`. Returns `result: valid \| already_checked_in \| invalid` |
| POST | `/api/admin/login` 🔒 | `204` if the password is right |
| GET | `/api/admin/events` 🔒 | Events with registered / checked-in / email stats |
| POST | `/api/admin/events` 🔒 | Create `{title, description, venue, startsAt, capacity}` |
| PUT | `/api/admin/events/:id` 🔒 | Edit (capacity can't go below current registrations) |
| GET | `/api/admin/events/:id/attendees` 🔒 | Attendees with email and check-in status |
| GET | `/api/admin/events/:id/export.csv` 🔒 | CSV download |
| POST | `/api/admin/registrations/:id/resend` 🔒 | Queue the ticket email again |
| GET | `/healthz` | Liveness (process is up) |
| GET | `/readyz` | Readiness (database reachable) |
| GET | `/metrics` | Prometheus metrics |

🔒 = needs `Authorization: Bearer <ADMIN_PASSWORD>`.

### Metrics

| Metric | Where |
| --- | --- |
| `http_requests_total{method,route,status}`, `http_request_duration_seconds` | API |
| `registrations_total`, `checkins_total{result}` | API |
| `emails_sent_total`, `emails_failed_total{final}` | worker |
| `outbox_pending` (read from the DB on each scrape) | both |

Logs are JSON, one object per line on stdout (pino), with a `service` field of `api` or `worker`.

## Deploy to Kubernetes

The Kubernetes manifests live in a separate repo:
[towhidk2/event-tickets-k8s-deployment](https://github.com/towhidk2/event-tickets-k8s-deployment).
See its README for how to deploy. CI keeps the image tags there up to date.

Migrations run on API and worker startup behind a Postgres advisory lock, so several replicas starting at once is safe.

To use a real SMTP provider, change `SMTP_*` in the ConfigMap and put `SMTP_USER` and `SMTP_PASSWORD` in the Secret.

## CI/CD (GitLab)

`.gitlab-ci.yml` has three stages:
1. **lint:** ESLint for both apps, plus a frontend build.
2. **test:** backend tests with a `postgres:16` service.
3. **build:** Kaniko builds `backend` and `frontend` and pushes them to `$CI_REGISTRY_IMAGE/<component>:<short sha>`, plus `:latest` on the default branch.

It uses the project's built-in registry credentials, so no extra variables are needed.

## CI/CD (GitHub Actions)

Backend and frontend are released separately, each by its own tag. Each app has a CI
workflow (build and push the image) and a CD workflow (update the deployment repo):

| Tag | CI | CD | Deployment repo files updated |
|---|---|---|---|
| `backend-dev-1.0.0.1` | `backend-ci.yml` | `backend-cd.yml` | `backend/deployment.yaml`, `worker/deployment.yaml` |
| `frontend-dev-1.0.0.1` | `frontend-ci.yml` | `frontend-cd.yml` | `frontend/deployment.yaml` |

1. **CI** (in `.github/workflows/`) runs lint (and tests, for the backend), then pushes
   `towhidk2/event-ticket-<app>` to Docker Hub tagged `<version>-<short sha>`, e.g. `1.0.0.1-a1b2c3d`.
2. **CD** starts automatically when CI succeeds, and commits that image tag to the
   manifests in `towhidk2/event-tickets-k8s-deployment`.

```bash
git tag backend-dev-1.0.0.1  && git push gh backend-dev-1.0.0.1
git tag frontend-dev-1.0.0.1 && git push gh frontend-dev-1.0.0.1
```

To roll back or redeploy, run the CD workflow by hand (Actions -> Backend CD / Frontend CD
-> Run workflow) with an image tag already on Docker Hub, e.g. `1.0.0.1-a1b2c3d`.

Repo secrets needed:
- `DOCKERHUB_TOKEN`: Docker Hub access token with Read & Write scope.
- `DEPLOY_REPO_TOKEN`: fine-grained GitHub token with **Contents: Read and write**
  on `towhidk2/event-tickets-k8s-deployment` only.

## Workshop exercises

1. **Watch the outbox work.**
   - Stop the worker with `docker compose stop worker`.
   - Register for an event. The page succeeds at once and Mailpit stays empty.
   - Check `curl -s localhost:3000/metrics | grep outbox_pending`, and look at the attendee list in admin (email status *Pending*).
   - Start the worker with `docker compose start worker` and watch the queued emails arrive at http://localhost:8025.
   - Bonus: run `docker compose stop mailpit` to see retries and backoff in the worker logs, then `start` it again.
2. **Add a Redis cache for the event list.**
   - Cache `GET /api/events` for a few seconds.
   - Invalidate it on registration and on event create/edit.
   - Add a `redis` service to Compose and a Deployment in the deployment repo.
   - Keep the API stateless: the cache lives in Redis, not in process memory.
3. **Add an HPA for the API tier and load-test registration.**
   - Create a `HorizontalPodAutoscaler` for `deployment/backend` on CPU. You need metrics-server, and the API already has CPU requests set.
   - Load-test `POST /api/events/:id/register` with k6 or hey, using unique emails.
   - Watch the replicas scale, and confirm that seats are never oversold.
4. **Replace the admin password with Keycloak.**
   - Run Keycloak, create a realm and a `staff` role.
   - Have the frontend log in with OIDC (Authorization Code + PKCE).
   - Change `backend/src/auth.js` to verify the JWT against the realm's JWKS and check the role, instead of comparing passwords.
5. **Build a Grafana dashboard from `/metrics`.**
   - Scrape the API (`:3000`) and worker (`:9100`) with Prometheus. The pods carry `prometheus.io/*` annotations.
   - Chart request rate and p95 latency (`histogram_quantile` over `http_request_duration_seconds_bucket`).
   - Add registrations per minute, `checkins_total` by result, `outbox_pending`, and email failures.
