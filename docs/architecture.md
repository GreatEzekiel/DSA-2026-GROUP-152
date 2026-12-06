# Build 9 Architecture & Lifecycle

## System boundary

```mermaid
flowchart TD
  UI[React + Tailwind capstone console]
  VITE[Vite dev server and API proxy]
  HTTP[Node HTTP server]
  AUTH[Local auth service]
  AUTHFILE[Private auth JSON store]
  APP[Ticketing application service]
  RBAC[RBAC and idempotency]
  LIFECYCLE[Booking lifecycle, hold sweep, waitlist promotion]
  OPS[Audit and whole-cent revenue summary]
  REPO[Repository interface]
  MEM[In-memory repository]
  FILE[Atomic JSON file repository]
  DOMAIN[Pure domain modules]
  STORE[Inventory, tiers, bookings, FIFO queue]

  UI --> VITE
  VITE --> HTTP
  HTTP --> AUTH
  HTTP --> APP
  AUTH --> AUTHFILE
  APP --> RBAC
  APP --> LIFECYCLE
  APP --> OPS
  APP --> REPO
  REPO --> MEM
  REPO --> FILE
  MEM --> DOMAIN
  FILE --> DOMAIN
  DOMAIN --> STORE
```

In development, Vite forwards `/api` and `/health` to the HTTP server. In production, the server serves the Vite build from `dist/` and handles the API on the same origin. The console keeps one configurable API base URL and one actor context for every panel.

## Layers

1. **Domain (`src/domain/`)** — Pure ES modules for event inventory, integer-cent validation, IDs, queue operations, and search/sort. It has no HTTP, filesystem, SQL, or React imports.
2. **Application (`src/application/`)** — Enforces role permissions and idempotency, coordinates repositories, manages booking transitions, sweeps expired holds, promotes FIFO waitlist entries, and computes audit/revenue views.
3. **Infrastructure (`src/infrastructure/`)** — In-memory and file-backed implementations of the repository contract. The file adapter serializes mutations to an atomic JSON snapshot and preserves public identifiers and lifecycle state across restarts.
4. **Authentication (`src/application/authService.js`, `src/infrastructure/fileAuthRepository.js`)** — Scrypt password verification, role-specific registration, opaque revocable sessions, environment-based first-Operator bootstrap, and protected approval/role assignment. Account and session snapshots are separate from ticketing data and written with restrictive file permissions.
5. **Transport (`src/server/`)** — Node HTTP routing, session-cookie resolution, actor construction from stored account roles, JSON validation, static serving, and domain-error to HTTP status mapping. Caller-supplied role headers are ignored by default.
6. **Presentation (`src/components/`, `src/pages/`, `src/App.jsx`)** — Public EventPulse.ng landing page, separate role portals, role-aware navigation, Organizer “My events” management, Attendee tickets, Staff check-in, and Operator tools.

## Local authentication

The public front page and event catalog do not require a session. Registration creates an Attendee account; sign-in issues a random opaque session token in an `HttpOnly`, `SameSite=Strict` cookie, while only its SHA-256 digest and expiry are persisted. Passwords are stored as salted scrypt hashes. Logout revokes the stored session. When served over HTTPS, set `COOKIE_SECURE=true` so the cookie also requires TLS.

The first Operator is bootstrapped from `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` only when no Operator exists. Those values must be supplied by deployment secret configuration and are never stored as plaintext. Attendee registrations activate immediately. Organizer registrations retain their organization name and await Operator approval; Staff registrations also await approval and cannot activate without at least one assigned event. Pending accounts receive no session. Operators approve pending requests and manage Staff event IDs. Authenticated requests use the account's stored role and assignments; `x-role`, `x-actor-id`, and `x-assigned-events` cannot override them. Header-based actors are available only through the explicit `allowRoleHeaders` server option used by legacy integration tests.

## Organizer event management

The organizer dashboard creates events as unpublished drafts with required title, city, and start time. Ticket tiers can be added later with whole-cent prices; each tier's sold count is derived as `capacity - availableSeats`. Publishing and unpublishing update the repository-backed event, and attendee listing/detail reads omit unpublished events. Organizer event queries are scoped to the active actor and paginated after filtering, so `totalCount` reflects the matching catalog rather than only the current page. Organizer booking lists are available only for events whose `organizerId` matches the authenticated Organizer.

```mermaid
sequenceDiagram
  participant O as Organizer
  participant UI as My events dashboard
  participant API as HTTP + Application
  participant R as JSON Repository
  participant A as Attendee catalog

  O->>UI: Create draft (title, city, venue, startsAt)
  UI->>API: POST /api/events
  API->>R: Persist unpublished event with no tiers
  O->>UI: Add ticket tier (Naira input)
  UI->>API: POST /api/events/:id/tiers (priceCents)
  API->>R: Persist tier with full capacity
  UI-->>O: Show tier sold/capacity count and paginated total
  O->>API: PATCH /api/events/:id/publish
  API->>R: Set published = true
  API-->>A: Include event in public catalog
  O->>API: PATCH /api/events/:id/unpublish
  API->>R: Set published = false
  API-->>A: Exclude event from public catalog
```

## Role-specific data access

- **Attendee:** public event discovery, booking and cancellation, and `GET /api/bookings` for the authenticated account's own tickets. The list is filtered by the server-side account ID; booking references do not reveal another attendee's tickets.
- **Organizer:** event management and `GET /api/events/:eventId/bookings` only for events owned by that Organizer.
- **Staff:** the check-in screen only. Staff cannot browse the general event catalog or access booking lists; ticket scans require a matching persisted event assignment.
- **Operator:** account approval/role assignment and platform operations. Operator accounts are bootstrapped from environment configuration rather than public registration.

## Full booking lifecycle

```mermaid
sequenceDiagram
  participant O as Organizer
  participant A as Attendee
  participant S as Staff
  participant UI as React Console
  participant API as HTTP + Application
  participant R as File Repository

  O->>UI: Create event and whole-cent tier
  UI->>API: POST /api/events, POST /api/events/:id/tiers
  API->>R: Persist event and tier
  A->>UI: Search/sort and create hold with Idempotency-Key
  UI->>API: GET /api/events?q=...
  UI->>API: POST /api/bookings
  API->>R: Reserve inventory; record HELD and expiresAt
  API->>R: Same-key retry returns original booking
  API->>R: Expire stale HELD bookings and release their seats
  A->>API: Cancel booking
  API->>R: Release inventory; promote FIFO waiter when seats fit
  A->>API: Pay promoted hold
  S->>API: Scan ticket with assigned event header
  API-->>S: 403 outside assignment; 200 for assigned event
  O->>API: Refund a paid booking
  API->>R: Persist refund in whole cents
  API-->>UI: grossCents, refundedCents, netCents and audit events
  UI->>API: Restart and load same file-backed state
  API->>R: Restore stable event/tier/booking IDs and states
```

## Booking state machine

```text
                 +--> PAID ------> CANCELLED ----+
                 |                  |            |
HELD ------------+                  +------------+--> REFUNDED
  |              +--> CANCELLED -----------------+
  +--> EXPIRED
```

- `HELD` reserves seats until its `expiresAt`; `POST /api/admin/holds/expire` transitions stale holds to `EXPIRED` and releases their seats.
- `PAID` records a successful payment. A paid booking can be cancelled or refunded.
- Attendees can cancel before the event's UTC calendar date begins. Cancellation releases inventory once, automatically refunds the remaining paid balance in whole cents, and promotes waitlist entries in FIFO order while the head request fits available inventory. A non-fitting head is not skipped.
- Refund amounts are positive integer cents and cannot exceed the remaining refundable balance. Revenue counts captured bookings in `grossCents`, cumulative refunds in `refundedCents`, and their difference in `netCents`.
- `CANCELLED`, `EXPIRED`, and fully `REFUNDED` tickets cannot be scanned.

## Access context

The transport converts a verified session account into an application actor. Supported roles are `OPERATOR`, `ORGANIZER`, `ATTENDEE`, and `STAFF`; staff can scan only tickets for events in their persisted assignment list. Mutation requests may include `Idempotency-Key`; identical retries replay the first result and conflicting payloads are rejected.

## Persistence and operations

The default server repository is file-backed when `DATA_FILE` is supplied (the direct server command supplies `data/store.json`); the HTTP server can also be constructed with an in-memory repository for tests. Local accounts and sessions are stored separately in `AUTH_DATA_FILE` (default `data/auth.json`). Snapshot writes are serialized and use a temporary file followed by rename. Event, tier, booking, waitlist, status, payment, refund, account, and session data survive restart with their public identifiers intact.

Audit events are kept by the running application service and are returned by `GET /api/audit`; this audit feed is intentionally in-memory and starts fresh after a process restart. Revenue is derived from persisted bookings and can be recomputed after restart using `GET /api/revenue`.

## Verification

`test/e2eCapstone.test.js` runs the full lifecycle over a real ephemeral HTTP server and a temporary JSON file, inspects the audit and integer-cent revenue summaries, closes the server, and verifies state after restart. Run it with `npm run test:e2e`; run all tests with `npm test`.
