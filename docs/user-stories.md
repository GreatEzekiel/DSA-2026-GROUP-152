
# User Stories & Acceptance Criteria

<!-- Roles define who can perform actions in the ticketing system -->

## Roles

- **Organizer**: Creates, edits, and publishes events and ticket tiers; views bookings only for their own events[cite: 1].
- **Attendee**: Searches and browses events, books tickets (1–10 per tier), uses mock payments, cancels bookings for refunds, joins waitlists, and views their own tickets[cite: 1, 4].
- **Staff**: Scans tickets at the door strictly for events assigned to them[cite: 1].

---

<!-- Stories directly tied to Build 2 deliverables -->

## Build 2 Stories: Search, Filtering & Sorting

### US-2.1: Search Events by Keyword

- **As an** Attendee
- **I want to** search events by keyword across title, venue, and description
- **So that** I can quickly find relevant events.
- **Acceptance Criteria:**
  - Searching is case-insensitive and ignores leading/trailing whitespace.
  - Empty or whitespace-only search queries return a shallow copy of all events without mutating the original array.
  - Invalid non-string queries throw a `DomainError` with code `VALIDATION`.

### US-2.2: Filter Events by Availability, Price (Whole Cents), Venue, and Date

- **As an** Attendee
- **I want to** filter events by seat availability, price range in whole cents, venue, or date window
- **So that** I only see events matching my budget and schedule.
- **Acceptance Criteria:**
  - Prices are filtered using whole integer cents (never floating-point decimals).
  - Setting `availableOnly: true` excludes events with zero available seats.
  - Setting `minPriceCents > maxPriceCents` or invalid types throws a `DomainError` with code `VALIDATION`.
  - Original input arrays are never mutated.

### US-2.3: Sort Events Using a Stable Merge Sort

- **As an** Attendee or Organizer
- **I want to** sort events using a custom merge sort and comparator function
- **So that** results are ordered deterministically while preserving relative order on ties.
- **Acceptance Criteria:**
  - Implemented via a custom merge sort algorithm (not relying on `Array.prototype.sort` for the merge sort itself).
  - Elements with equal comparator keys (`0`) keep their original relative order (stability).
  - Original input arrays are never mutated.

---

<!-- Baseline stories carried forward from Build 1 -->

## Core Domain Stories (Build 1 Baseline)

### US-1.1: Enforce Ticket Quantity & Seat Capacity Rules

- **As an** Attendee
- **I want to** book between 1 and 10 tickets from a tier only when enough seats exist
- **So that** events do not oversell.
- **Acceptance Criteria:**
  - Booking `< 1` or `> 10` tickets throws `DomainError` (`VALIDATION`).
  - Booking more seats than `availableSeats` throws `DomainError` (`SOLD_OUT`) and leaves all store state unchanged.

### US-1.2: FIFO Waitlist & Seat Release on Cancellation

- **As an** Attendee
- **I want to** join a first-in-first-out waitlist when sold out and see seats released when a booking is cancelled
- **So that** waiting attendees are queued fairly in arrival order.
- **Acceptance Criteria:**
  - Waitlist uses a linked-list `Queue` with `O(1)` `enqueue`, `dequeue`, `peek`, and `size` (no `Array.shift()`).
  - Cancelling a booking releases its seats once and throws if cancelled a second time.
  - Booking lookup by reference runs in `O(1)` via `Map`.

---

<!-- Checklist gate required before merging build-2 into main -->

## Definition of Done (Build 2)

- Pure search, filter, and stable merge sort functions implemented in `src/domain/searchSort.js`.
- Automated tests pass with `node --test`[cite: 2, 3].
- `docs/user-stories.md` and `docs/ai-log.md` updated.
- Changes pushed on branch `build-2` and opened as a PR into `main` with no secrets or `.env` files committed[cite: 2, 4].


---

## Build 3 Stories: Architecture & Booking State Machine

### US-3.1: Enforce Booking State Transitions
- **As the** System
- **I want to** validate lifecycle state changes through a finite state machine (`DRAFT` → `HELD` → `PAID` → `SCANNED` or `CANCELLED`/`EXPIRED`)
- **So that** tickets cannot transition illegally (e.g. paying for an already cancelled hold).
- **Acceptance Criteria:**
  - Illegal transitions throw a `DomainError` with code `INVALID_TRANSITION`.
  - State machine transitions record valid ISO timestamp metadata (`heldAt`, `paidAt`, `scannedAt`, `cancelledAt`).
  - Terminal states (`SCANNED`, `CANCELLED`, `EXPIRED`) disallow further transitions.

### US-3.2: HTTP Server & Health Checks
- **As a** Client or Monitoring Agent
- **I want to** query `/health` on the HTTP server
- **So that** I can verify operational uptime and storage availability.
- **Acceptance Criteria:**
  - `GET /health` returns `200 OK` with `{ status: "ok" }`.
  - Static assets are safely served from `publicDir` with boundary protection against path traversal.

---

## Build 4 Stories: REST API & In-Memory Repository

### US-4.1: Decoupled Repository Pattern & Dependency Injection
- **As a** Developer
- **I want to** inject storage repositories into application services
- **So that** the pure domain remains completely independent of transport and storage mechanisms.
- **Acceptance Criteria:**
  - `src/domain/` has zero dependencies on HTTP, database, or filesystem modules.
  - Repository interfaces support `findEventById`, `saveEvent`, `findBookingById`, `saveBooking`, and waitlist access.

### US-4.2: REST Endpoints for Events and Bookings
- **As an** Attendee or Organizer
- **I want to** interact with events and bookings via standard REST endpoints
- **So that** web clients can manage event inventory and tickets seamlessly.
- **Acceptance Criteria:**
  - `GET /api/events` returns published events with active tier pricing and seat availability.
  - `POST /api/bookings` creates a reservation hold and returns unique human-friendly booking references (`TIX-XXXX-XXXX`).
  - `POST /api/bookings/:id/pay` records payment and updates state to `PAID`.

---

## Build 5 Stories: Durable File Persistence & Restart Recovery

### US-5.1: Atomic JSON File-Backed Persistence
- **As a** System Administrator
- **I want** event and booking data to be written atomically to a persistent JSON snapshot
- **So that** data survives unexpected process restarts without corrupting store files.
- **Acceptance Criteria:**
  - File mutations are serialized through temp-file creation and atomic rename (`fs.rename`).
  - Restarting the HTTP server hydrates all events, tiers, bookings, and waitlist queues intact.

---

## Build 6 Stories: Role-Based Access Control & Idempotency

### US-6.1: Role-Based Permission Enforcement (RBAC)
- **As an** Event Administrator
- **I want** endpoint actions restricted by caller role (`ATTENDEE`, `ORGANIZER`, `STAFF`, `OPERATOR`)
- **So that** unauthorized actors cannot perform privileged operations.
- **Acceptance Criteria:**
  - Organizers can only manage events they own.
  - Staff check-in can only scan tickets belonging to events specifically assigned to that Staff member; unassigned scans return `403 Forbidden`.
  - Unauthorized actions throw `DomainError` with code `FORBIDDEN`.

### US-6.2: Idempotent Request Execution
- **As a** Client
- **I want to** supply an `Idempotency-Key` header with mutation requests
- **So that** network retries execute safely without double-charging or duplicate bookings.
- **Acceptance Criteria:**
  - Identical replayed payloads return the original cached response with `replayed: true`.
  - Reusing a key with a conflicting payload returns `409 Conflict`.

---

## Build 7 Stories: Waitlist Promotion & Pre-Event Cancellation

### US-7.1: Automatic FIFO Waitlist Promotion
- **As a** Waitlisted Attendee
- **I want to** be automatically promoted to an active ticket hold when a seat is released
- **So that** ticket reallocation is fair, immediate, and strictly follows arrival order.
- **Acceptance Criteria:**
  - Cancelling a booking inspects the tier's FIFO queue and promotes the head attendee if available seats allow.
  - Promoted entries transition to `HELD` status with a hold expiration window.

### US-7.2: Attendee Cancellation with Automatic Refunds
- **As an** Attendee
- **I want to** cancel my ticket before the calendar day of the event and receive a refund
- **So that** I am not penalized if my plans change ahead of time.
- **Acceptance Criteria:**
  - Cancellations attempted on or after the event's UTC calendar day are rejected with `409 Conflict`.
  - Eligible paid bookings are refunded their remaining balance in whole kobo.

---

## Build 8 Stories: Operations Sweeps, Audit & Revenue Tracking

### US-8.1: Hold Expiration Sweeps
- **As an** Operator
- **I want to** execute hold expiration sweeps (`POST /api/admin/holds/expire`)
- **So that** unpaid holds that exceed their hold window are automatically cancelled and their seats released.
- **Acceptance Criteria:**
  - Sweeps release reserved inventory for stale holds.
  - Released capacity triggers FIFO waitlist promotions for waiting attendees.

### US-8.2: Audit Trail & Whole-Cent Revenue Reporting
- **As an** Operator
- **I want to** view recent lifecycle operations and financial summaries
- **So that** I have full visibility into platform activity and accurate net revenue.
- **Acceptance Criteria:**
  - `GET /api/revenue` returns integer-cent totals: `grossCents`, `refundedCents`, and `netCents` (`gross - refunded`).
  - `GET /api/audit` returns an append-only operations log detailing actor, action, timestamp, and entity references.

---

## Build 9 Stories: Authentication, Workspaces & Final Capstone

### US-9.1: Local Account Authentication & Secure Sessions
- **As an** Attendee, Organizer, Staff member, or Operator
- **I want to** sign in using email and password with secure session cookies
- **So that** my credentials and identity are validated without relying on spoofable request headers.
- **Acceptance Criteria:**
  - Passwords hashed using salted scrypt.
  - Sessions issued as opaque tokens in `HttpOnly`, `SameSite=Strict` cookies.
  - Public registration immediately grants `ATTENDEE` role; elevated roles require Operator approval.

### US-9.2: Dedicated Role Workspaces & Privacy Isolation
- **As a** Registered User
- **I want** my workspace to display only the features and data relevant to my role
- **So that** sensitive attendee bookings and organizer events remain completely private.
- **Acceptance Criteria:**
  - Attendees can view only their own bookings in **My tickets**; querying another attendee's booking returns `404 Not Found`.
  - Organizers view bookings and metrics strictly for events they own.
  - Staff workspace contains only assigned-event QR/reference ticket verification.
  - Operators manage account role approvals, Staff event assignments, hold sweeps, and revenue reports.

---

## Capstone Final Definition of Done

- [x] Pure domain core (`src/domain/`) with zero I/O, zero HTTP, zero DB imports.
- [x] Custom stable merge sort ($O(n \log n)$) and FIFO linked-list queue ($O(1)$) with strict invariants.
- [x] In-memory benchmark demonstrating $>1,000\times$ speedup of Map $O(1)$ lookups over Array $O(n)$ scans.
- [x] Finite state machine governing booking lifecycle (`DRAFT`, `HELD`, `PAID`, `SCANNED`, `CANCELLED`, `EXPIRED`).
- [x] Layered Clean Architecture: Domain → Application → Infrastructure → HTTP Server → React Console.
- [x] File persistence with atomic write-rename guarantees and restart state hydration.
- [x] Role-Based Access Control (`ATTENDEE`, `ORGANIZER`, `STAFF`, `OPERATOR`) with scrypt password hashing and opaque session cookies.
- [x] Staff door scanning restricted to assigned event IDs with QR code pass generation.
- [x] Pre-event cancellation with automatic refunds and FIFO waitlist seat promotion.
- [x] Operator hold sweeps, operations audit trail, and whole-cent financial accounting (`grossCents`, `refundedCents`, `netCents`).
- [x] 100% automated test pass rate across 28 test suites (`node --test`).
- [x] End-to-end integration test (`npm run test:e2e`) verifying the full booking lifecycle across server restart.
- [x] 5-minute evaluation demo script (`npm run demo:5min`) and step-by-step presentation runbook.
- [x] Clean ESLint validation (`npm run lint`) and successful Vite client build (`npm run build`).
- [x] Zero committed secrets, environment files, or unhashed passwords.
