# AGENTS.md — RapidDispatch (RED.Health Take-Home Assignment)

This repository implements **RapidDispatch**, an end-to-end emergency ambulance booking and dispatch system built for the RED.Health SDE 1 Full Stack Take-Home Assignment.

Agents working in this repository MUST follow the architecture, domain invariants, coding standards, and phased commit workflow below.

---

## 1. Repository Layout & Ports

Target monorepo layout at `/Users/chiragjain/Codes/red-health-task`:

```text
red-health-task/
├── AGENTS.md
├── README.md
├── docker-compose.yml          # One-command startup: postgres + api + web
├── red-health-be/              # NestJS + TypeScript (strict) + TypeORM + PostgreSQL
└── red-health-fe/              # Next.js (App Router) + TypeScript (strict) + Tailwind CSS
```

### Git Discipline (Important)
- Keep **one Git repository at the root** (`red-health-task/`). If a nested `.git/` exists inside `red-health-be/`, consolidate to root so the entire project shares one clean, non-squashed commit history.
- Work **one phase at a time**. Do not squash commits. Each phase ends with a clean, runnable build and a dedicated commit.

### Standard Ports
- **Frontend (`red-health-fe`)**: `3000`
- **Backend (`red-health-be`)**: `3001` (Do **NOT** use `6000` — Chromium/browsers block port `6000` with `ERR_UNSAFE_PORT`.)
- **PostgreSQL**: `5432`

---

## 2. Tech Stack & Architectural Choices

- **Language**: TypeScript with `"strict": true` enabled on **both** backend and frontend.
- **Backend (`red-health-be`)**:
  - **NestJS 11** (modular architecture: `ambulances`, `bookings`, `dispatch`, `notifications`, `health`)
  - **PostgreSQL 16** with **TypeORM** (entities, migrations, pessimistic locking `FOR UPDATE`)
  - **Validation**: `class-validator` + `class-transformer` via global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`
  - **API Docs**: `@nestjs/swagger` at `/docs`
- **Frontend (`red-health-fe`)**:
  - **Next.js (App Router)** + **Tailwind CSS**
  - Client-side polling every **3–4 seconds** (`fetch` + state or TanStack Query / SWR) so dispatcher updates reflect without a full page reload
  - Clean typed API client handling `400`, `404`, and `409` error payloads gracefully
- **Queue / Notifications**:
  - Abstract `NotificationQueue` port/interface (`publish(event)` + separate consumer handler).
  - **Default adapter**: `InMemoryNotificationQueue` (zero external dependencies, works reliably with one-command `docker compose up`).
  - **Swappable adapter**: `SqsNotificationQueue` (AWS SDK v3 / LocalStack-ready, selectable via `QUEUE_DRIVER=memory|sqs`).
  - Consumer logs structured simulated SMS messages when a booking transitions to `assigned` or `completed`.
- **Containerization**:
  - `docker-compose.yml` at repo root starts `postgres`, runs migrations + idempotent seeding, starts `api` and `web` with a single command (`docker compose up --build`).

---

## 3. Domain Model & Non-Negotiable Invariants

### 3.1 Entities

1. **`Ambulance`**
   - `id`: UUID (PK)
   - `vehicleNumber`: string (unique, e.g. `TS-09-EM-1001`)
   - `type`: `'BLS' | 'ALS'`
   - `latitude`: number (`double precision`)
   - `longitude`: number (`double precision`)
   - `status`: `'available' | 'busy'`

2. **`Booking`**
   - `id`: UUID (PK)
   - `patientName`: string
   - `phone`: string
   - `pickupLat`: number (`double precision`)
   - `pickupLng`: number (`double precision`)
   - `destinationHospital`: string
   - `priority`: `'critical' | 'urgent' | 'normal'`
   - `status`: `'requested' | 'assigned' | 'en_route' | 'at_pickup' | 'to_hospital' | 'completed' | 'cancelled'`
   - `assignedAmbulanceId`: UUID | null (FK -> `ambulances.id`)
   - `etaMinutes`: number | null (optional bonus: estimated travel time on assignment)
   - `createdAt`, `updatedAt`: timestamps

3. **`BookingStatusHistory`**
   - `id`: UUID (PK)
   - `bookingId`: UUID (FK -> `bookings.id`, indexed)
   - `fromStatus`: BookingStatus | null
   - `toStatus`: BookingStatus
   - `changedAt`: timestamp (`timestamptz`)

### 3.2 Status State Machine (Strict)

Allowed linear progression:
```text
requested -> assigned -> en_route -> at_pickup -> to_hospital -> completed
```

Cancellation rule:
- `cancelled` is allowed **only** from: `requested`, `assigned`, `en_route`, `at_pickup`.
- `cancelled` is **rejected** from: `to_hospital`, `completed`, `cancelled`.

Error & Side-Effect rules:
- **Any** invalid transition (skipping steps, moving backward, advancing out of `completed`/`cancelled`, or cancelling from `to_hospital` onward) MUST return **`409 Conflict`** with a clear message.
- Note: `PATCH /bookings/:id/status` moves the booking to its next linear status, OR to `cancelled` if requested in the body (e.g. `{ "status": "cancelled" }` or `{ "action": "cancel" }` — support explicit `{ "status": ... }` validation so callers cannot accidentally skip states, while defaulting/validating strictly against the allowed next state or `cancelled`).
- When a booking moves to `completed` or `cancelled`, if it has an `assignedAmbulanceId`, that ambulance MUST atomically become `available` again inside the same DB transaction.

### 3.3 Assignment & Concurrency Rules (`POST /bookings/:id/assign`)

1. **Preconditions**:
   - Booking must exist (`404` if not).
   - Booking must currently be in `requested` status (if already `assigned`, `completed`, `cancelled`, etc., return **`409 Conflict`**).
2. **Ambulance Selection**:
   - Distance metric: Haversine straight-line distance (km) between ambulance `(latitude, longitude)` and booking `(pickupLat, pickupLng)`.
   - If `booking.priority === 'critical'`:
     - Must pick the nearest `available` ambulance of type **`ALS`**.
     - Only if **zero** `ALS` ambulances are available, fall back to the nearest `available` `BLS` ambulance.
   - If `booking.priority` is `'urgent'` or `'normal'`:
     - Pick the nearest `available` ambulance (either `BLS` or `ALS`).
   - If **no** ambulance is available, return **`409 Conflict`** (e.g., `"No available ambulances at the moment"`).
3. **Concurrency Guarantee (Race-Condition Proof)**:
   - Two dispatchers clicking "Assign" simultaneously must **never** assign one ambulance to two active bookings, nor assign two ambulances to the same booking.
   - Enforce this at **both** levels:
     1. **Pessimistic DB Transaction**: Inside `dataSource.transaction(...)`, acquire `FOR UPDATE` row lock on the target booking (`status = 'requested'`) AND lock candidate available ambulances (`ORDER BY ...` or `FOR UPDATE SKIP LOCKED` / `FOR UPDATE`), update booking (`status = 'assigned'`, `assignedAmbulanceId`) + ambulance (`status = 'busy'`), and insert `BookingStatusHistory` (`requested -> assigned`).
     2. **Database Partial Unique Index** on `bookings(assigned_ambulance_id)` `WHERE assigned_ambulance_id IS NOT NULL AND status NOT IN ('completed', 'cancelled')`. Even under edge-case contention, Postgres guarantees uniqueness.
4. **Post-Commit Event**:
   - Publish `booking.assigned` event **after** the transaction commits (never inside an uncommitted transaction).
   - Similarly, publish `booking.completed` **after** the `to_hospital -> completed` transaction commits.

### 3.4 REST API Contract

| Method | Path | Behavior |
|---|---|---|
| `POST` | `/bookings` | Create booking (`status = 'requested'`), record initial history entry, return `201`. Clear `400` validation errors on invalid fields/coords/enums. |
| `GET` | `/bookings` | List bookings. Support query filters `status`, `priority`, and pagination (`page`, `limit`). Default sort: `critical` first (or active priority weight), then newest/oldest consistently. Include `meta` (`total`, `page`, `limit`, `totalPages`). |
| `GET` | `/bookings/:id` | Single booking with assigned ambulance details and ordered `statusHistory[]`. `404` if missing, `400` if invalid UUID. |
| `POST` | `/bookings/:id/assign` | Atomically assign nearest eligible available ambulance (`200 OK`). Returns `404` if missing, `409` if invalid state or no ambulance available. |
| `PATCH` | `/bookings/:id/status` | Advance to next status or cancel (`200 OK`). Returns `409` on disallowed transitions. |
| `GET` | `/ambulances` | List all ambulances with type, coordinates, and current `status`. |
| `GET` | `/bookings/summary` *(Bonus)* | Daily summary: counts per status + average minutes from `requested` to `at_pickup`. |

### 3.5 Hyderabad Seed Data

Seed **at least 12 ambulances** spread across Hyderabad coordinates (mix of `ALS` and `BLS`, all initially `available`), e.g.:
- Banjara Hills, Jubilee Hills, Madhapur / HITEC City, Gachibowli, Kondapur, Kukatpally, Begumpet, Secunderabad, Somajiguda, Uppal, LB Nagar, Malakpet / Charminar.
- Seeding MUST be **idempotent** (safe to run on every container boot without duplicating rows).

---

## 4. Coding Standards & Agent Guardrails

- **Strict TypeScript**:
  - Enable `"strict": true` in `red-health-be/tsconfig.json` (remove `"noImplicitAny": false` and `"strictBindCallApply": false`) and in `red-health-fe/tsconfig.json`.
  - No `any` types, no `@ts-ignore`, no silent catches.
- **NestJS DI Rule**:
  - Never use `import type` for classes injected into constructors (NestJS DI needs runtime metadata).
  - Use `@HttpCode(HttpStatus.OK)` on `POST /bookings/:id/assign` (action endpoint, not creating a new resource).
  - Be careful with `class-validator`: `@IsOptional()` allows `null` unless checked or transformed; ensure DTO fields reject `null` for required/non-nullable fields.
- **Database Config**:
  - Support `DATABASE_URL` in `red-health-be/src/config/database.ts` for Docker Compose local Postgres without forcing SSL (`ssl` only enabled when `DB_SSL=true`).
  - Disable `synchronize: true` once migrations are added (or restrict strictly to explicit test setup); run TypeORM migrations reliably.
- **Clean Boundaries**:
  - Keep controllers thin (HTTP parsing + response codes only).
  - Keep pure domain logic (Haversine distance, ETA calculation, status transition rules, ALS priority selection) in testable functions/services decoupled from HTTP.
- **Environment Files**:
  - Never commit `.env` with real credentials. Always update `.env.example` when adding env vars.

---

## 5. Phased Implementation & Commit Plan

Execute phases sequentially. Complete all checks in a phase before moving to the next.

### Phase 0 — Monorepo Consolidation, Strict TS & Local Infra
**Goal**: Single root Git repo, strict TypeScript, local Postgres via Docker Compose, clean port & DB config.
- Tasks:
  - Move git initialization to root `red-health-task/` (remove nested `red-health-be/.git`), create root `.gitignore`.
  - Update `red-health-be/tsconfig.json` to `"strict": true` (fix any type errors in scaffold).
  - Update `red-health-be/src/config/configuration.ts` & `main.ts` to default API port `3001`, enable CORS for `http://localhost:3000`, and support `DATABASE_URL` + optional `DB_SSL`.
  - Add root `docker-compose.yml` with `postgres:16-alpine` + healthcheck and `.env.example` files.
- Verify: `cd red-health-be && npm run build && npm run lint`, `docker compose up -d postgres`.
- Suggested commit: `chore: initialize monorepo, strict typescript, and postgres docker compose`

### Phase 1 — Data Model, Migrations & Hyderabad Seed
**Goal**: Normalized Postgres schema with concurrency constraints and idempotent seed script.
- Tasks:
  - Create `Ambulance`, `Booking`, and `BookingStatusHistory` TypeORM entities + enums.
  - Add migration creating tables, foreign keys, indexes, and the **partial unique index** on `bookings(assigned_ambulance_id)` for active bookings.
  - Implement idempotent seed script/service with 12 Hyderabad ambulances (mixed `ALS`/`BLS`).
- Verify: Run migration + seed against Docker Postgres twice (confirm idempotency) and `npm run build`.
- Suggested commit: `feat(db): add ambulance, booking, and history entities, migrations, and hyderabad seed`

### Phase 2 — Core REST Endpoints (`bookings` & `ambulances`)
**Goal**: Validated CRUD/query endpoints and Swagger docs.
- Tasks:
  - Implement `AmbulancesModule` (`GET /ambulances`).
  - Implement `BookingsModule`:
    - `POST /bookings` with strict DTO validation (valid lat/lng bounds, valid priority enum, non-empty patient/phone/hospital).
    - `GET /bookings` with `status`, `priority`, `page`, `limit` query DTO + pagination metadata.
    - `GET /bookings/:id` returning booking + assigned ambulance + ordered `statusHistory`.
  - Configure global `ValidationPipe` and clean `4xx` error shapes.
- Verify: `npm run build`, `npm run lint`, manual/curl smoke test against Docker Postgres.
- Suggested commit: `feat(api): add bookings and ambulances REST endpoints with validation and pagination`

### Phase 3 — Status State Machine & Concurrency-Safe Assignment
**Goal**: Bulletproof dispatch rules and race-condition-free assignment.
- Tasks:
  - Implement pure domain helpers for Haversine distance, simple ETA estimate (bonus), and status transition validation (`ALLOWED_NEXT_STATUS`, `CANCELLABLE_STATUSES`).
  - Implement `POST /bookings/:id/assign` inside a PostgreSQL transaction with `FOR UPDATE` row locking on booking and candidate ambulances, enforcing ALS-first for `critical` bookings.
  - Implement `PATCH /bookings/:id/status` enforcing linear order + cancellation before `to_hospital`, returning `409 Conflict` on invalid transitions, and releasing the ambulance to `available` on `completed` or `cancelled`.
- Verify: `npm run build`, test assignment + transitions + `409` cases via HTTP.
- Suggested commit: `feat(dispatch): implement status state machine and concurrency-safe ambulance assignment`

### Phase 4 — Event Queue Abstraction & SMS Notification Consumer
**Goal**: Decoupled async event publishing and patient notification logging.
- Tasks:
  - Define `NotificationQueue` interface and event payloads (`BookingAssignedEvent`, `BookingCompletedEvent`).
  - Implement `InMemoryNotificationQueue` (default) and `SqsNotificationQueue` (LocalStack/AWS-ready via `QUEUE_DRIVER`).
  - Implement separate `NotificationConsumer` service that formats and logs clear SMS messages (`[SMS -> <phone>] ...`).
  - Wire post-commit emission on `assigned` and `completed` transitions.
- Verify: Trigger assign and complete flows and confirm consumer logs SMS messages cleanly after commit.
- Suggested commit: `feat(events): add queue abstraction and notification consumer for booking events`

### Phase 5 — Automated Tests (Unit + Concurrency/Integration)
**Goal**: High-confidence test suite covering all status rules, assignment logic, and concurrent requests.
- Tasks:
  - Unit tests for status state machine (every valid path, every invalid skip/backward move -> `409`, cancel allowed before `to_hospital`, cancel rejected from `to_hospital`/`completed`, ambulance release).
  - Unit tests for assignment selection (nearest distance, `critical` prefers `ALS` even if `BLS` is closer, `critical` falls back to `BLS` when no `ALS` is free, `urgent`/`normal` picks nearest free, no free ambulance -> `409`).
  - Integration / concurrency test (against real Postgres or transactional test harness): fire concurrent `POST /bookings/:id/assign` calls for two bookings with 1 available ambulance (and two concurrent assigns on the same booking) and assert zero double-assignment.
- Verify: `cd red-health-be && npm test` passes 100% with zero skipped tests.
- Suggested commit: `test(api): cover status transitions, assignment rules, and concurrent dispatch`

### Phase 6 — Next.js + Tailwind Dispatcher Dashboard
**Goal**: Clean, high-clarity dispatcher web UI with live polling and error feedback.
- Tasks:
  - Scaffold `red-health-fe` with Next.js (App Router), TypeScript (`"strict": true`), and Tailwind CSS.
  - Build typed API client targeting `NEXT_PUBLIC_API_URL` (`http://localhost:3001`).
  - Build Dispatcher Board:
    - Active bookings grouped or colour-coded by status, with **`critical`** bookings pinned/sorted to the top.
    - Filter controls (status/priority) and quick toggle/view for ambulance fleet status (`GET /ambulances`).
    - Create Booking form with client + server validation error display.
    - Action buttons per booking card: **Assign Ambulance**, **Advance Status** (shows exact next state label), **Cancel** (shown only when cancellable), with clear inline error alert if API returns `409` or `4xx`.
    - Live polling every 3–4 seconds (pause/refresh cleanly without full page reload, plus manual refresh indicator).
- Verify: `cd red-health-fe && npx tsc --noEmit && npm run lint && npm run build`.
- Suggested commit: `feat(web): build nextjs dispatcher dashboard with live polling and booking actions`

### Phase 7 — Full-Stack Docker Compose, Bonus Features & Documentation
**Goal**: One-command reviewer experience and complete submission artifacts.
- Tasks:
  - Add production/dev `Dockerfile`s for `red-health-be` and `red-health-fe` and wire both + `postgres` into root `docker-compose.yml` (with entrypoint running migrations + seed before API starts).
  - (Optional Bonus if time permits) Add `GET /bookings/summary` endpoint (daily counts per status + average `requested -> at_pickup` time) and render summary strip in the UI.
  - Write comprehensive root `README.md`:
    - One-command run instructions (`docker compose up --build`) + local dev instructions.
    - Design choices (NestJS + TypeORM pessimistic locking, queue interface vs SQS trade-off, polling vs WebSockets).
    - Known gaps / what you would improve with more time.
    - Honest 5–10 line note on how AI tools were used and where you corrected/guided them.
- Verify: Clean boot from scratch via `docker compose down -v && docker compose up --build`, verify UI at `http://localhost:3000` and API at `http://localhost:3001`.
- Suggested commit: `docs(infra): complete full-stack docker compose setup and submission readme`

---

## 6. Verification Gate Before Completing Any Phase

1. **Backend**: `cd red-health-be && npm run build && npm run lint && npm test`
2. **Frontend** (Phase 6+): `cd red-health-fe && npx tsc --noEmit && npm run lint && npm run build`
3. **Runtime Check**: Confirm `docker compose` services start cleanly and tested endpoints match the contract in Section 3.4.
