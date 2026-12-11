# RapidDispatch — Emergency Ambulance Booking & Dispatch System

End-to-end ambulance booking, concurrency-safe dispatch, and trip lifecycle tracking built in strict TypeScript for the **RED.Health SDE 1 Full Stack Take-Home Assignment**.

## Tech Stack

- **Frontend (`red-health-fe/`)**: Next.js 16 (App Router), TypeScript (`"strict": true`), Tailwind CSS, Axios
- **Backend (`red-health-be/`)**: NestJS 11, TypeScript (`"strict": true`), TypeORM, `class-validator` / `class-transformer`, Swagger (`/docs`)
- **Database**: PostgreSQL 16 (normalized schema, migrations, partial unique index, pessimistic row locking)
- **Notifications**: `NotificationQueue` port with `InMemoryNotificationQueue` default + swappable `SqsNotificationQueue` (`@aws-sdk/client-sqs`)
- **Infra**: Docker Compose (`postgres`, `api`, `web`)

---

## Quick Start (One Command)

Start PostgreSQL, run migrations + idempotent Hyderabad ambulance seed (12 units across `ALS` and `BLS`), launch the NestJS API, and serve the Next.js Dispatcher Console:

```bash
docker compose up --build
```

- **Dispatcher Console**: http://localhost:3000
- **Backend API**: http://localhost:3001
- **Swagger / OpenAPI Docs**: http://localhost:3001/docs

To reset the database completely and boot fresh:

```bash
docker compose down -v && docker compose up --build
```

---

## Local Development & Tests (Without Full Docker Stack)

### 1. Database & Backend (`red-health-be`)

```bash
cd red-health-be
cp .env.example .env   # Adjust DATABASE_URL / DB_SSL if using local Postgres instead of Docker
npm install
npm run migration:run
npm run seed
npm run start:dev      # Runs on http://localhost:3001
```

Run tests:

```bash
cd red-health-be
npm run build
npm run lint
npm test               # Unit tests (status state machine, ALS dispatch rules, notifications, service)
npm run test:e2e       # Real PostgreSQL E2E + concurrent dispatch race-condition tests
```

> Note: `npm run test:e2e` requires a running PostgreSQL instance matching `DATABASE_URL` (e.g. `postgresql://postgres:postgres@localhost:5432/rapiddispatch`) with migrations applied.

### 2. Frontend (`red-health-fe`)

```bash
cd red-health-fe
cp .env.example .env.local   # NEXT_PUBLIC_API_URL=http://localhost:3001
npm install
npm run dev                  # Runs on http://localhost:3000
```

Typecheck, lint, and production build:

```bash
cd red-health-fe
npx tsc --noEmit && npm run lint && npm run build
```

---

## REST API Contract

| Method | Path | Behavior |
|---|---|---|
| `POST` | `/bookings` | Create a booking in `requested` state + initial status history (`201 Created`, `400` on validation failure) |
| `GET` | `/bookings` | List bookings filtered by `status` / `priority`, paginated (`page`, `limit`), sorted `critical` first |
| `GET` | `/bookings/summary` | *(Bonus)* Daily counts per status + average minutes from `requested` to `at_pickup` |
| `GET` | `/bookings/:id` | Single booking with assigned ambulance details and ordered `statusHistory[]` (`400` invalid UUID, `404` missing) |
| `POST` | `/bookings/:id/assign` | Atomically assign nearest eligible available ambulance + calculate ETA (`200 OK`, `409 Conflict` if invalid state or none available) |
| `PATCH` | `/bookings/:id/status` | Advance to next linear status or cancel before `to_hospital` (`200 OK`, `409 Conflict` on invalid transition); releases ambulance on `completed`/`cancelled` |
| `GET` | `/ambulances` | List all ambulances with type (`ALS`/`BLS`), coordinates, and current status (`available`/`busy`) |

---

## Design Choices & Trade-Offs

1. **Concurrency-Safe Assignment (`FOR UPDATE` + Partial Unique Index)**
   - Inside `DataSource.transaction`, `POST /bookings/:id/assign` acquires a `pessimistic_write` (`SELECT ... FOR UPDATE`) lock on the booking row first, then locks candidate `available` ambulances ordered deterministically by `id ASC` to prevent lock-order deadlocks.
   - A PostgreSQL partial unique index (`uq_bookings_active_ambulance` on `bookings(assigned_ambulance_id) WHERE assigned_ambulance_id IS NOT NULL AND status NOT IN ('completed', 'cancelled')`) acts as a database-level guarantee against double-booking an ambulance even under contention.
   - **Trade-off**: Locking candidate available ambulances serializes simultaneous assignments for a few milliseconds; for a single-city fleet (tens to hundreds of vehicles), this is fast, simple, and strongly consistent without optimistic-retry loops.

2. **Queue Interface (`InMemoryNotificationQueue` vs. SQS)**
   - `BookingService` depends on an abstract `NOTIFICATION_QUEUE` token (`NotificationQueue` port) and emits `booking.assigned` and `booking.completed` events **only after** the database transaction commits.
   - `QUEUE_DRIVER=memory` uses `InMemoryNotificationQueue` (FIFO queue draining asynchronously via `setImmediate` to `NotificationConsumer`, which logs formatted `[SMS -> <phone>]` messages).
   - `QUEUE_DRIVER=sqs` swaps in `SqsNotificationQueue` (`@aws-sdk/client-sqs` polling loop compatible with AWS SQS or LocalStack).
   - **Why**: Defaulting to an in-memory implementation behind an explicit queue interface keeps `docker compose up --build` fast and dependency-free for reviewers while making the SQS/Lambda migration a config change.

3. **Client Polling (3.5s) vs. WebSockets / SSE**
   - The Next.js dashboard polls `GET /bookings`, `GET /ambulances`, and `GET /bookings/summary` every 3.5 seconds via Axios (with pause/resume and manual refresh controls).
   - **Trade-off**: Polling avoids WebSocket connection state, sticky sessions, and reconnect edge cases for a single-city dispatcher board, at the cost of a small ~3.5s freshness window.

4. **Pure Domain Rules & Bonus Features**
   - Status progression rules, Haversine straight-line distance, ETA calculation (assuming 30 km/h city speed), and ALS-first selection live in pure TypeScript helpers (`src/booking/domain/dispatch-rules.ts`), making them trivial to unit-test and extend during live pairing.
   - Implemented both the **ETA estimate on assignment** and **`GET /bookings/summary`** bonus features.

---

## Known Gaps & What I Would Improve Next

- **Transactional Outbox Pattern**: Publishing to SQS immediately after `transaction` commit has a narrow failure window if the process crashes right after DB commit; adding an `outbox_events` table inside the same transaction with a relay worker guarantees at-least-once delivery.
- **Road-Network Routing & Live GPS**: Replace Haversine straight-line distance and static 30 km/h ETA with OSRM / Google Distance Matrix routing and real-time ambulance coordinate ingestion.
- **Authentication & Role Separation**: Add JWT auth + RBAC separating call-center intake, dispatchers, and ambulance driver status updates, plus API rate limiting.
- **Real-Time Push & Map View**: Upgrade polling to Server-Sent Events (SSE) or WebSockets and plot live ambulance pins and pickup markers on a Hyderabad map (Leaflet / Mapbox).
- **Frontend Automated Tests & Cloud Deployment**: Add React Testing Library / Playwright E2E coverage for the dashboard and deploy `red-health-fe` on Vercel + `NotificationConsumer` as an SQS-triggered AWS Lambda.

---

## Note on AI Tools Usage

I used an AI coding agent in an interactive, phased workflow (documented in `AGENTS.md`) to plan the commit structure, scaffold DTOs/entities/components, generate comprehensive unit and concurrency test cases, and write the Docker/README setup. Along the way I reviewed and corrected several issues the scaffold/AI introduced: enabling TypeScript `"strict": true` on the NestJS backend (removing `noImplicitAny: false` and `strictBindCallApply: false`), switching the database config from hardcoded Neon SSL to `DATABASE_URL` with conditional `DB_SSL` for local Docker Postgres, moving the API default port from Chrome-blocked `6000` (`ERR_UNSAFE_PORT`) to `3001`, fixing `booking-status-history.ts` naming so TypeORM entity globs discovered it, fixing `class-transformer` turning `null`/empty coordinate inputs into `0`, placing `GET /bookings/summary` before `GET /bookings/:id` to avoid UUID route shadowing, and resolving React 19 `set-state-in-effect` lint constraints in the polling dashboard.
