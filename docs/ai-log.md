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

Implement Build 7 with FIFO waitlist promotion, refund lifecycle transitions (`REFUNDED`), organizer event summary metrics in whole cents, REST routes, `node:test` tests, a React.js + Tailwind CSS panel, and a `docs/ai-log.md` entry while keeping `src/domain/` free of HTTP, I/O, database, or React code.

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

New bookings had been stored as `CONFIRMED` even though the state machine requires `HELD`; aligning the application lifecycle with `bookingStateMachine.js` allows expiry to transition through the state machine. Expired bookings persist their released-seat state so a repository reload does not allocate those seats again.

### What I Changed

Updated the application service, access control, inventory store, and in-memory/file repositories; added `PATCH /api/tiers/:tierId`, `POST /api/admin/holds/expire`, request logging and `x-request-id`; added the React operations panel and Build 8 integration tests on branch `build-8`.

## Build 9 — Final Capstone Integration & Verification

### What I Asked

Integrate the Builds 1–8 capabilities into a role-aware React + Tailwind console, verify the full persisted booking lifecycle over HTTP, document the production runbook and architecture, and keep `src/domain/` free of HTTP, filesystem, SQL, and React dependencies while preserving whole-cent money rules.

### What Came Back

The console now shares a configurable API base URL and role/actor/assigned-event/idempotency context across the panels. The server/application flow supports expiring holds, FIFO waitlist promotion, assigned staff scans, partial or full whole-cent refunds, revenue summaries, and audit inspection. The file repository restores public event, tier, and booking IDs and lifecycle state across restarts. Added `test/e2eCapstone.test.js`, a full README runbook, and the final architecture/lifecycle diagrams.

### What Was Wrong (or "Nothing")

- Mutations without an idempotency key returned a different shape than keyed mutations, causing missing event/booking response values. Both paths now return the same `{ value, replayed }` result.
- File hydration regenerated public IDs and did not retain booking lifecycle details. The repository now maps stored public IDs to pure-domain IDs and rehydrates terminal seat releases and waitlist state.
- Existing server tests did not await the asynchronous server factory or close each test server; their setup and cleanup now match the factory contract and avoid leaked listeners.

### What I Changed

Integrated `src/App.jsx` and the ticketing panels, added shared API header/request helpers and waitlist/operations panels, completed the application and repository lifecycle operations, added the `/api/revenue`, `/api/audit`, and hold-expiration endpoints, and configured Vite's API proxy plus `npm run server` / `npm start`. Added the Build 9 HTTP lifecycle/restart test and updated runbook and architecture documentation. Verified with `npm test` (16 passing), `npm run test:e2e`, `npm run lint`, and `npm run build` on branch `build-9`.

## Organizer “My events” — Drafts, Tiers, Publication & Pagination

### What I Asked

Add the Organizer event-management flow to the existing JSON-backed Build 9 app: create an unpublished draft without tiers, manage tiers inline with whole-kobo prices and sold counts, publish/unpublish events, paginate the organizer catalog, and keep public attendee discovery limited to published events.

### What Came Back

Added a dedicated `My events` dashboard and top bar, organizer-scoped paginated event APIs, tier and publication endpoints, repository persistence for city/publication/organizer metadata, and HTTP coverage for drafts, sold counts, visibility, pagination, and restart recovery.

### What Was Wrong (or “Nothing”)

- The original service required no event city or start time and had no publication state. Event creation now validates the organizer form's required fields and defaults to unpublished, while the domain remains independent of transport and persistence.
- Tier availability was present but there was no serialized sold count or organizer ownership filter. The service now derives `soldCount` from integer seat capacity and availability, and organizer reads are scoped to their actor ID.

### What I Changed

Implemented `src/pages/OrganizerEventsPage.jsx`, `src/components/Navbar.jsx`, and organizer API client methods; updated the domain event metadata, both repositories, service authorization/serialization, and HTTP routes; added `test/organizerEvents.test.js`; and updated the README and architecture guide. Verified the full test suite, lint, and production build.

## EventPulse.ng — Public Front Page and Local Account Login

### What I Asked

Add a formal public front page and real login to the existing EventPulse.ng application. Use local email/password accounts, keep public registration at Attendee privilege, and bootstrap the first Operator from deployment environment values so elevated roles are granted intentionally.

### What Came Back

Added a public event landing page, dedicated `/login` sign-in/sign-up experience, scrypt password hashes, persisted revocable HttpOnly sessions, authenticated account role management, and an Operator account console. The server now derives role, actor ID, and Staff assignments from the stored account session rather than trusting request headers.

### What Was Wrong (or “Nothing”)

- The previous UI let a caller select `x-role` directly and had no accounts or session persistence. Normal server requests now require a verified account session for protected APIs; role headers are ignored unless the explicit test-only `allowRoleHeaders` option is enabled.
- The production static server did not serve client-side routes directly. Extensionless paths such as `/login` now fall back to the built app entry point.

### What I Changed

Added `src/application/authService.js`, `src/infrastructure/fileAuthRepository.js`, the landing/login pages, and the Operator account management panel. Added registration, login, session, logout, and role-assignment API routes; documented the bootstrap/HTTPS settings; ignored local auth data; and added auth and login-route tests.

## EventPulse.ng — Customer-Facing Navigation and Demo Catalog

### What I Asked

Replace build-oriented labels and technical health details in the signed-in experience with clear event discovery, booking, organizer, and staff actions. Provide event and ticket choices for testing.

### What Came Back

The attendee experience now opens on event discovery with prices in Naira and a clear “Choose tickets” action. Build badges, raw health data, and the organizer API URL field were removed from normal screens. Added an idempotent `npm run seed:demo` command that creates 100 clearly labeled, published local demo events with multiple ticket tiers, while refusing to mix sample data into a non-demo catalog.

### What Was Wrong (or “Nothing”)

The live API catalog contained zero published events, so the booking dropdowns had no options. The booking screen now explains the empty state, and the demo seed is explicit rather than inserting fictitious events automatically into a real catalog.

### What I Changed

Updated the role-aware app shell and customer-facing event, booking, waitlist, and operations panels; added `scripts/seedDemoData.js` and focused seed tests; documented how to seed and restart the API; and verified tests, lint, production build, and the signed-in UI.

## EventPulse.ng — Role-Specific Registration and Workspaces

### What I Asked

Use the role guidance in `Software development.pdf` to give Attendees, Organizers, Staff, and Operators separate account-creation and sign-in paths, distinct workspaces, and access limited to the data and actions each role needs.

### What Came Back

Attendees can register and immediately browse, book, and view their own tickets. Organizer and Staff registrations are held for Operator approval; Organizer registration records an organization name, and Staff activation requires at least one assigned event. Organizers can view bookings only for events they own, while Staff see a dedicated assigned-event ticket scanner.

### What Was Wrong (or “Nothing”)

- Elevated roles could not submit their own account requests. Public registration now rejects Operator requests, records Organizer/Staff requests as pending, and issues no session until approval.
- Attendee booking references were private, but there was no personal ticket list. Added an account-scoped ticket endpoint and a “My tickets” view that never returns another attendee's bookings.
- Staff saw event refresh controls despite being restricted to door scanning. Removed event/tier loading and general controls from the Staff workspace.

### What I Changed

Added role-specific registration forms and pending approval states, Operator approval UI and Staff assignment validation, Organizer-owned event booking lists, and an Attendee-only ticket history. Updated role access checks, API routes, focused registration/privacy tests, the runbook, and architecture documentation.


## Final Submission — Capstone Verification, Documentation & Production Polish

### What I Asked

Prepare the EventPulse.ng capstone for final project submission: audit test coverage, verify all 28 automated test suites, fix any assertion mismatches in the demo seed test, update the root README.md with comprehensive group, architectural, algorithmic, and runbook documentation, update user stories for all builds, verify build and linting pipelines, and prepare a clean git commit.

### What Came Back

- Corrected the demo seed assertion in `test/demoSeed.test.js` to match the 200 published events across 20 Nigerian cities generated by `scripts/seedDemoData.js`.
- Verified 100% test pass rate across all 28 test suites (`node --test`), the end-to-end lifecycle test (`npm run test:e2e`), the 5-minute interactive presentation script (`npm run demo:5min`), the Build 1 domain demo (`npm run demo`), and the Map vs Array performance benchmark (`npm run benchmark`).
- Verified zero ESLint errors (`npm run lint`) and clean Vite client production build (`npm run build`).
- Expanded `README.md` to provide full capstone documentation: group attribution (Group 152), architectural layer separation, pure domain invariants, data structure & algorithmic complexity analysis ($O(1)$ linked-list queue, $O(n \log n)$ stable merge sort, $O(1)$ reference map), complete REST API reference, RBAC permission matrix, 5-minute presentation guide, and verification runbooks.
- Expanded `docs/user-stories.md` with complete user stories and acceptance criteria spanning Builds 1 through 9.

### What Was Wrong (or “Nothing”)

- `test/demoSeed.test.js` was asserting `events.length === 100` from an earlier 10-city iteration, but `scripts/seedDemoData.js` had been expanded to 20 cities (200 events). Corrected the expected assertion to 200, matching the implementation and documentation.
- Ignored environment files (`.env*`) in `.gitignore` to prevent secret leaks during evaluation.

### What I Changed

Updated `test/demoSeed.test.js`, `.gitignore`, `README.md`, `docs/user-stories.md`, and this `docs/ai-log.md`. Verified all test, benchmark, demo, lint, and build commands before final submission.
