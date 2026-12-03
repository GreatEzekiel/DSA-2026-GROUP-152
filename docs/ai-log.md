<!-- Append Build 2 entries under their own heading so team merges stay clean -->

## Build 1 — Domain Core in the Terminal

### What I Asked

Implement the Build 1 domain core in plain JavaScript ES modules (Node 22.13+, zero outside packages, terminal-only) covering:

1. `src/domain/errors.js`: `DomainError` extending `Error` with machine-readable codes (`VALIDATION`, `NOT_FOUND`, `SOLD_OUT`, etc.).
2. `src/domain/ids.js`: `newId()` and readable `newReference()` using `node:crypto` instead of `Math.random()`.
3. `src/domain/waitlistQueue.js`: Linked-list FIFO `Queue` with private fields (`#head`, `#tail`, `#size`) and `O(1)` `enqueue`, `dequeue`, `peek`, and `size` without `Array.shift()`.
4. `src/domain/inventory.js`: `createStore()`, `createEvent`, `addTier`, `bookTickets` (1–10 tickets per tier, atomic `SOLD_OUT` rejection with zero state change), `cancelBooking` (releases seats once, rejects double cancellation), `findBookingByReference` (`O(1)` via `Map`), and `joinWaitlist`.
5. `scripts/demo.js` and `scripts/benchmark-lookup.js` wired to `"demo"` and `"benchmark"` scripts in `package.json`, alongside a clean React.js + Tailwind CSS directory structure (`src/components/ticketing/`).

### What Came Back

Complete ES module implementations for `src/domain/errors.js`, `src/domain/ids.js`, `src/domain/waitlistQueue.js`, and `src/domain/inventory.js`, terminal scripts `scripts/demo.js` and `scripts/benchmark-lookup.js`, `"type": "module"` and scripts in `package.json`, and a React + Tailwind shell (`src/components/ticketing/BuildOneDomainCard.jsx`, `src/App.jsx`, `src/main.jsx`, `src/index.css`) keeping `src/domain/` free of UI, HTTP, or database imports.

### What Was Wrong (or "Nothing")

- Ensured `newReference()` uses rejection sampling over `node:crypto` `randomBytes` to avoid modulo bias and excludes ambiguous characters (`0`, `O`, `1`, `I`, `L`) so booking codes are safe to read aloud.
- Verified `bookTickets()` validates all inputs, tier ownership, `1..10` quantity bounds, and seat capacity before mutating `availableSeats` so failed bookings leave store state completely unchanged.
- Verified `cancelBooking()` blocks duplicate cancellations with `ALREADY_CANCELLED` and previews (`peek()`) the next waitlisted attendee without mutating the FIFO queue prematurely.

### What I Changed

- Added `src/domain/errors.js`, `src/domain/ids.js`, `src/domain/waitlistQueue.js`, `src/domain/inventory.js`, `scripts/demo.js`, and `scripts/benchmark-lookup.js` on branch `build-1`.
- Configured `"type": "module"`, `"demo"`, and `"benchmark"` in `package.json`.
- Placed the starter React + Tailwind shell in `src/components/ticketing/BuildOneDomainCard.jsx` and verified `npm run demo` and `npm run benchmark` in the terminal.

## Build 2 — Search, Sorting & First Tests

<!-- 1. What you asked -->

### Prompt Asked

Implement pure search and filter helpers, a custom stable merge sort with comparator functions, user stories with acceptance criteria in `docs/user-stories.md`, and unit tests using `node:test`[cite: 2].

<!-- 2. What came back -->

### What Came Back

A pure `src/domain/searchSort.js` module with `mergeSort`, `comparators`, `searchEvents`, and `filterEvents`, documented user stories in `docs/user-stories.md`, a `node:test` suite in `test/domain.test.js`, and `"test": "node --test"` in `package.json`[cite: 2].

<!-- 3. What was wrong (or "nothing") -->

### What Was Wrong (or "Nothing")

Ensured merge sort uses `<= 0` when taking from the left sub-array on equal comparator scores so equal-key elements stay in their original order (stability), validated whole-cent price bounds, and avoided mutating input arrays[cite: 2, 4].

<!-- 4. What you changed -->

### What I Changed

Added commented `src/domain/searchSort.js`, `docs/user-stories.md`, and `test/domain.test.js`, ran `node --test`, and prepared the changes on branch `build-2`[cite: 2].

## Build 3 — Architecture, State Machine & Server Skeleton

### What I Asked

Write complete Build 3 with a layered architecture, booking lifecycle state machine and diagram, HTTP server exposing `/health` and static files, `node:test` tests, React.js + Tailwind CSS UI status component, and a `docs/ai-log.md` entry while keeping `src/domain/` free of HTTP/UI imports.

### What Came Back

Added `src/application/bookingStateMachine.js`, `src/server/createAppServer.js`, `public/index.html`, `docs/architecture.md`, `src/components/ticketing/ServerStatusPanel.jsx`, `test/stateServer.test.js`, and `"start"` script in `package.json`.

### What Was Wrong (or "Nothing")

Enforced strict state transition guards (`INVALID_TRANSITION`) on terminal and disallowed transitions, and added directory-boundary checks in static file serving so paths cannot escape `publicDir`.

### What I Changed

Added the Build 3 state machine, HTTP server, static landing page, architecture docs, React status card, `node:test` suite, and `docs/ai-log.md` entry on branch `build-3`.

## Build 4 — In-Memory REST API, Repository & Dependency Injection

### What I Asked

Implement Build 4 with an in-memory repository pattern, dependency injection, REST API endpoints in `createAppServer.js`, `node:test` integration tests, a `docs/ai-log.md` entry, and a React.js + Tailwind CSS UI component while keeping `src/domain/` free of HTTP, I/O, database, or React dependencies.

### What Came Back

Added `src/infrastructure/inMemoryRepository.js`, `src/application/ticketingService.js`, expanded `src/server/createAppServer.js` with `/api/events`, `/api/bookings`, and `/api/events/:id/waitlist` routes, added `src/components/ticketing/RestApiPanel.jsx`, and wrote `test/restApi.test.js`.

### What Was Wrong (or "Nothing")

Mapped `DomainError` codes (`VALIDATION` -> 400, `NOT_FOUND` -> 404, `SOLD_OUT` / `CONFLICT` / `ALREADY_CANCELLED` / `INVALID_TRANSITION` -> 409) consistently and validated JSON request bodies and non-negative integer query parameters.

### What I Changed

Created the repository, application service, REST routes, React REST console panel, `node:test` integration suite, and this `docs/ai-log.md` entry on branch `build-4`.

## Build 5 — Durable File Persistence & Restart Recovery

### What I Asked

Implement Build 5 with file-backed persistence (`createFileRepository`), atomic writes, dependency injection into `createAppServer`, `node:test` restart tests, a `docs/ai-log.md` entry, and a React.js + Tailwind CSS UI panel while keeping `src/domain/` free of I/O, HTTP, SQL, or React dependencies.

### What Came Back

Added `src/infrastructure/fileRepository.js`, updated `src/server/createAppServer.js` with `dataFile` / `repository` injection and `/api/admin/flush`, added `src/components/ticketing/PersistencePanel.jsx`, and wrote `test/persistence.test.js`.

### What Was Wrong (or "Nothing")

Serialized disk writes through a write queue using temp-file write + rename so concurrent operations do not produce partial JSON snapshots, and kept all domain rules inside `src/domain/`.

### What I Changed

Added `src/infrastructure/fileRepository.js`, updated `src/server/createAppServer.js`, added `src/components/ticketing/PersistencePanel.jsx`, added `test/persistence.test.js`, and logged Build 5 in `docs/ai-log.md` on branch `build-5`.



## Build 6 — Role-Based Access Control & Idempotency

### What I Asked

Implement Build 6 with role-based access control (`ORGANIZER`, `ATTENDEE`, `STAFF` with event assignment scoping), idempotency keys for retries/conflicts, server and service enforcement, `node:test` tests, a React.js + Tailwind CSS UI panel, and a `docs/ai-log.md` entry while keeping `src/domain/` free of HTTP, I/O, database, or React code.

### What Came Back

Added `src/application/accessControl.js`, updated `src/domain/errors.js`, `src/application/ticketingService.js`, and `src/server/createAppServer.js`, added `src/components/ticketing/AccessControlPanel.jsx`, and wrote `test/accessIdempotency.test.js`.

### What Was Wrong (or "Nothing")

Scoped `STAFF` ticket scanning strictly to `assignedEventIds` and added payload fingerprinting in `createIdempotencyStore` so identical retries replay safely while conflicting payloads with the same `Idempotency-Key` return `409`.

### What I Changed

Added RBAC and idempotency modules, wired them into the service and HTTP server, added `AccessControlPanel.jsx` and `test/accessIdempotency.test.js`, and logged Build 6 in `docs/ai-log.md` on branch `build-6`.

## Build 7 — Waitlist Promotion, Refunds & Event Summary

### What I Asked
Implement Build 7 with FIFO waitlist promotion, refund lifecycle transitions (`REFUNDED`), organizer event summary metrics in whole cents, REST routes, `node:test` tests, a React.js + Tailwind CSS panel, a `docs/ai-log.md` entry, and GitHub push steps while keeping `src/domain/` free of HTTP, I/O, database, or React code.

### What Came Back
Extended `src/application/ticketingService.js` (`promoteNextWaitlist`, `refundBooking`, `getEventSummary`), added routes in `src/server/createAppServer.js`, added `src/components/ticketing/WaitlistSummaryPanel.jsx`, and wrote `test/waitlistRefundAnalytics.test.js`.

### What Was Wrong (or "Nothing")
Ensured event summary calculations keep all currency totals in whole integer cents (`grossCents`, `refundedCents`, `netCents`) and respect role authorization (`ORGANIZER` ownership check on `/api/events/:eventId/summary`).

### What I Changed
Added waitlist promotion, refund handling, event summary endpoints, React panel, `node:test` suite, and this Build 7 `docs/ai-log.md` entry on branch `build-7`.

## Build 8 — Hold Expiration, Tier Updates & Operations Audit

### What I Asked
Implement stale hold expiration through the booking state machine, safe whole-cent tier pricing and capacity updates, structured request logs and an operational audit endpoint, an operations UI panel, integration tests, and a Build 8 log entry while preserving `src/domain/` layer purity.

### What Came Back
Added `expireStaleHolds`, tier updates with allocated-seat protection, booking seat-release persistence, request IDs and JSON request logs, `GET /api/admin/audit`, `OperationsAuditPanel.jsx`, and `test/operationsAudit.test.js`.

### What Was Wrong (or "Nothing")
New bookings had been stored as `CONFIRMED` even though the state machine requires `HELD`; aligning the application lifecycle with `HELD` allows expiry to transition through `bookingStateMachine.js`. Expired bookings persist their released-seat state so a repository reload does not allocate those seats again.

### What I Changed
Updated the application service, access control, inventory store, and in-memory/file repositories; added `PATCH /api/tiers/:tierId`, `POST /api/admin/holds/expire`, request logging and `x-request-id`; added the React operations panel and Build 8 integration tests on branch `build-8`.