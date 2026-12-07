# EventPulse.ng — Event Ticketing & Booking Platform

> **DSA 2026 Capstone Project — Group 152**  
> **Course:** Data Structures & Algorithms Capstone  
> **Stack:** Node.js `>=22.13.0` (ES Modules) · React 19 · Tailwind CSS 4 · Vite 8 · Pure Domain Core (Zero External Dependencies)

---

## Group 152 Team Members & Contributors

| # | Full Name | Email Address | LMS Status |
| :-: | :-- | :-- | :-- |
| 1 | Abdulrasheed Mobolaji Idowu Oyeleke | `ibrahidowu@gmail.com` | Not on LMS |
| 2 | Adejare Ezekiel Hands in | `greatezekiels@gmail.com` | Not on LMS |
| 3 | Ayomide Olasehinde | `ayomideolasehinde807@gmail.com` | Not on LMS |
| 4 | BABALOLA JOSHUA | `joshuataiwo361@gmail.com` | Not on LMS |
| 5 | Balogun Elizabeth | `elizabethifeoluwa890@gmail.com` | Not on LMS |
| 6 | Ebenezer Favour Oladoyin | `favouroladoyin497@gmail.com` | Not on LMS |
| 7 | EMMA-EGBUMOKEI ONYINYE | `emmanuelonyi2k6@gmail.com` | Not on LMS |
| 8 | EriJesu Awokoya | `erijesusod@gmail.com` | Not on LMS |
| 9 | Esther Adegoke | `estheromotolaniade@gmail.com` | Not on LMS |
| 10 | Falegan Dare Abraham | `abrahamdarefalegan@gmail.com` | Not on LMS |
| 11 | Favour Taiwo | `favtai11@gmail.com` | Not on LMS |
| 12 | Godswill Etokebe | `etoksmercy@gmail.com` | Not on LMS |
| 13 | Henry Anomah Yeboah | `yeboaha.henry@gmail.com` | Not on LMS |
| 14 | Idowu Daniel Taiwo | `amethystemerald97@gmail.com` | Not on LMS |
| 15 | Jacob Patience Chijioke | `chijiokejacob622@gmail.com` | Not on LMS |
| 16 | Miracle Abidemi Samuel | `miracles096@gmail.com` | Not on LMS |
| 17 | Mohammed Rishaalatu | `mohammedishaalatu@gmail.com` | Not on LMS |
| 18 | Odobi Kingsley | `kingsleyodobi@gmail.com` | Not on LMS |
| 19 | Onwuachu Martha Oluomachi | `marthaonwuachu743@gmail.com` | Not on LMS |
| 20 | Oyetunji Temitope | `tseyi1796@gmail.com` | - |

---

## Table of Contents

1. [Group 152 Team Members & Contributors](#group-152-team-members--contributors)
2. [Executive Summary](#executive-summary)
3. [Data Structures & Algorithmic Complexity](#data-structures--algorithmic-complexity)
4. [Architecture & Pure Domain Boundaries](#architecture--pure-domain-boundaries)
5. [Role-Based Workspaces & Permissions (RBAC)](#role-based-workspaces--permissions-rbac)
6. [System Requirements](#system-requirements)
7. [Quick Start](#quick-start)
8. [Local Demo Seed & Credentials](#local-demo-seed--credentials)
9. [5-Minute Evaluation Walkthrough](#5-minute-evaluation-walkthrough)
10. [REST API Reference](#rest-api-reference)
11. [Persistence & Concurrency Guarantees](#persistence--concurrency-guarantees)
12. [Verification & Test Commands](#verification--test-commands)
13. [Environment Configuration](#environment-configuration)
14. [Render Deployment](#render-deployment)
15. [Project Layout](#project-layout)

---

## Executive Summary

**EventPulse.ng** is an end-to-end, production-ready event ticketing, capacity management, door check-in, and operations platform tailored for the Nigerian event ecosystem. The platform integrates:

- **Public Event Discovery:** Case-insensitive search across titles, venues, and descriptions, multi-parameter filtering, and custom stable merge sorting.
- **Pure Domain Engine:** Strictly isolated from HTTP, UI, and database frameworks, enforcing atomic ticket reservations, FIFO waitlists, and whole-kobo financial calculations without floating-point rounding errors.
- **Organizer Workspace ("My events"):** Private drafts, inline multi-tier ticket creation with Naira/kobo conversion, real-time sold count and capacity tracking, publishing controls, and organizer-scoped attendee booking inspection.
- **Attendee Experience ("My tickets"):** Self-service ticket booking (1–10 seats per tier), instant mock checkout, personal ticket passes with generated QR codes, pre-event cancellation with automatic refunds, and FIFO waitlist enrollment.
- **Staff Gate Check-in:** Dedicated QR code and reference scanner enforcing strict event-assignment scoping ($403$ Forbidden for unassigned events) and preventing duplicate scans.
- **Platform Operator Governance:** Administrative account approvals, Staff event scoping, hold expiration sweeps, manual/operator refunds, net whole-cent revenue reporting, and an append-only operations audit trail.

---

## Data Structures & Algorithmic Complexity

| Feature | Data Structure / Algorithm | Time Complexity | Space Complexity | Implementation Location |
| :-- | :-- | :-- | :-- | :-- |
| **Event Sorting** | Custom Stable Merge Sort | $\mathcal{O}(n \log n)$ | $\mathcal{O}(n)$ | `src/domain/searchSort.js` |
| **Waitlist Queue** | Doubly-Linked FIFO Queue | $\mathcal{O}(1)$ enqueue, dequeue, peek, size | $\mathcal{O}(w)$ | `src/domain/waitlistQueue.js` |
| **Booking Reference Index** | In-Memory Hash Map (`Map`) | $\mathcal{O}(1)$ average lookup | $\mathcal{O}(b)$ | `src/domain/inventory.js` |
| **Event Catalog Search** | Linear Substring Filter | $\mathcal{O}(n \cdot m)$ | $\mathcal{O}(k)$ | `src/domain/searchSort.js` |
| **Hold Expiration Sweeps** | Linear Array Filtering | $\mathcal{O}(b)$ | $\mathcal{O}(1)$ | `src/application/ticketingService.js` |

### 1. Custom Stable Merge Sort ($\mathcal{O}(n \log n)$)
- **Why Merge Sort?** The capstone requires deterministic sorting where ties (e.g., events occurring on the same date or having identical starting prices) preserve their original catalog insertion order (stability).
- **Implementation Guarantee:** Implemented recursively in `mergeSort()` with comparator logic using `<= 0` when taking from the left sub-array. The function operates immutably and never mutates caller arrays.
- **Comparators Provided:** `compareByDateAsc`, `compareByDateDesc`, `compareByPriceAsc`, `compareByPriceDesc`, `compareByTitleAsc`.

### 2. Doubly-Linked FIFO Waitlist Queue ($\mathcal{O}(1)$)
- **Why Linked List?** JavaScript arrays using `Array.prototype.shift()` incur an $\mathcal{O}(n)$ memory-shift penalty on every dequeue operation.
- **Implementation Guarantee:** `src/domain/waitlistQueue.js` implements a pure linked list with private fields (`#head`, `#tail`, `#size`), guaranteeing $\mathcal{O}(1)$ `enqueue()`, `dequeue()`, `peek()`, and `size`.
- **Automatic Promotion:** When an attendee cancels a booking or a hold expires, the service inspects the tier's FIFO queue and promotes the head entrant automatically.

### 3. Hash Map Lookup Benchmark ($\mathcal{O}(1)$ vs $\mathcal{O}(n)$)
- **Benchmark Script:** Run `npm run benchmark` (`scripts/benchmark-lookup.js`).
- **Results:** Over 100,000 bookings and 500 lookups, `Map.get()` executes in **~0.29 ms** compared to **~403 ms** for `Array.find()`, achieving a **~1,400× speedup**.

### 4. Whole-Cent Integer Currency Rules
- All prices, payments, refunds, and revenue totals are computed and stored as **integer cents/kobo** (`priceCents`, `grossCents`, `refundedCents`, `netCents`).
- Floating-point arithmetic (`0.1 + 0.2 !== 0.3`) is strictly prohibited in the domain layer. The UI handles Naira-to-kobo formatting ($1\text{ NGN} = 100\text{ kobo}$).

### 5. Finite State Machine Booking Lifecycle
Strict lifecycle guards govern booking status:
```text
[DRAFT] ──► [HELD] ──► [PAID] ──► [SCANNED] (Terminal)
              │          │
              │          ▼
              │     [CANCELLED] (Refund issued; waitlist promoted)
              ▼
         [EXPIRED] (Hold window elapsed; capacity returned)
```
Transitions directly to illegal states (e.g. attempting to pay for an already cancelled or expired hold) throw `DomainError` with code `INVALID_TRANSITION`.

---

## Architecture & Pure Domain Boundaries

```text
React 19 + Tailwind CSS Console
        │ (Shared API Base URL, Secure Session Cookies, Idempotency-Key)
        ▼
Vite Dev Proxy (Development) ──► Node.js HTTP Server (`src/server/createAppServer.js`)
                                          │
                                          ▼
                             Local Authentication Service
                     (Salted Scrypt Hashing, Opaque Sessions)
                                          │
                                          ▼
                            Ticketing Application Service
              (RBAC Authorization · Idempotency Store · Hold Sweeps · Audit)
                                          │
                                          ▼
                               Repository Boundary Interface
                             (In-Memory / Atomic JSON File)
                                          │
                                          ▼
                               Pure Domain Core (`src/domain/`)
               - Errors: DomainError with machine-readable codes
               - IDs & Refs: crypto-secure random references (TIX-XXXX-XXXX)
               - Inventory: Multi-tier capacity, atomic over-capacity checks
               - Waitlist: FIFO linked-list queue (O(1))
               - Search & Sort: Stable Merge Sort (O(n log n))
```

### Invariant Rules
1. **Domain Isolation:** `src/domain/` contains zero imports from `node:http`, `node:fs`, external npm packages, React, or databases.
2. **Deterministic State:** Domain functions take state and parameters and return validated mutations; state cannot be modified through partial operations.
3. **Session-Driven Security:** Authenticated user identity, roles, and Staff assigned-event scopes are resolved exclusively from verified server-side sessions, never from spoofable client headers.

---

## Role-Based Workspaces & Permissions (RBAC)

| Role | Discovery & Booking | My Tickets | Organizer Dashboard | Door Check-in | Accounts & Operations |
| :-- | :---: | :---: | :---: | :---: | :---: |
| **Public / Guest** | Read-Only | ❌ | ❌ | ❌ | ❌ |
| **Attendee** | Browse, Book, Pay, Waitlist | View own passes & QR | ❌ | ❌ | ❌ |
| **Organizer** | Published Events | ❌ | Create drafts, tiers, publish, view bookings | ❌ | ❌ |
| **Staff** | ❌ (Focused Gate View) | ❌ | ❌ | Scan assigned events | ❌ |
| **Operator** | Full Access | Full Access | Full Access | Full Access | Approve accounts, hold sweeps, refunds, audit |

---

## System Requirements

- **Node.js:** `>=22.13.0` (required for native `node:test`, `node:crypto`, and modern ES modules)
- **npm:** `>=10.0.0`
- **Operating System:** macOS, Linux, or Windows (PowerShell/WSL)

---

## Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Seed Demo Data & Launch Full Stack (Recommended)
Run the automated seeders and launch both backend (port 3000) and frontend (port 5173) in one command:
```bash
npm run seed:demo
ALLOW_DEMO_ACCOUNTS=true npm run seed:demo:accounts
npm run dev:all
```
Open **`http://localhost:5173`** in your browser.

---

### Alternative: Two-Terminal Development Launch

**Terminal 1 — API Server:**
```bash
npm run server
```
*API runs at `http://127.0.0.1:3000` with health check at `http://127.0.0.1:3000/health`.*

**Terminal 2 — React Client:**
```bash
npm run dev
```
*Vite dev server starts at `http://localhost:5173` and proxies `/api` and `/health` requests to port 3000.*

---

### Alternative: Single Production Process
```bash
npm run build
npm start
```
*Builds the React client into `dist/` and launches the Node server, serving both the API and client from `http://127.0.0.1:3000`.*

---

### Root Workspace Delegation (`package.json`)

When working from the workspace root directory, `package.json` delegates all commands directly to the core package:

```json
{
  "name": "dsa-2026-group-152-root",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "npm --prefix DSA-2026-GROUP-152 test",
    "test:e2e": "npm --prefix DSA-2026-GROUP-152 run test:e2e",
    "demo": "npm --prefix DSA-2026-GROUP-152 run demo",
    "demo:5min": "npm --prefix DSA-2026-GROUP-152 run demo:5min",
    "benchmark": "npm --prefix DSA-2026-GROUP-152 run benchmark",
    "lint": "npm --prefix DSA-2026-GROUP-152 run lint",
    "build": "npm --prefix DSA-2026-GROUP-152 run build",
    "dev": "npm --prefix DSA-2026-GROUP-152 run dev",
    "dev:all": "npm --prefix DSA-2026-GROUP-152 run dev:all",
    "server": "npm --prefix DSA-2026-GROUP-152 run server",
    "start": "npm --prefix DSA-2026-GROUP-152 start",
    "seed:demo": "npm --prefix DSA-2026-GROUP-152 run seed:demo",
    "seed:demo:accounts": "npm --prefix DSA-2026-GROUP-152 run seed:demo:accounts"
  },
  "dependencies": {
    "server": "^1.0.42"
  }
}
```

---

## Local Demo Seed & Credentials

Running `ALLOW_DEMO_ACCOUNTS=true npm run seed:demo:accounts` provisions four ready-to-use local accounts:

| Role | Portal URL | Email | Password | Assigned Scope / Permissions |
| :-- | :-- | :-- | :-- | :-- |
| **Attendee** | `/login/attendee` | `attendeedemo@example.test` | `Attendee-Demo-2026!N7` | Instant registration, ticket booking, personal passes |
| **Organizer** | `/login/organizer` | `organizerdemo@example.test` | `Organizer-Demo-2026!R4` | Pre-approved organizer, drafts, tiers, owned bookings |
| **Staff** | `/login/staff` | `staffdemo@example.test` | `Staff-Demo-2026!T9` | Door check-in scanner scoped to assigned event |
| **Operator** | `/login/operator` | `operatordemo@example.test` | `Operator-Demo-2026!K2` | Full platform governance, role approvals, audit, refunds |

*(Note: On the login screen, click the **Use demo** button to automatically populate credentials.)*

---

## 5-Minute Evaluation Walkthrough

Follow this structured presentation path (see [`docs/5-minute-demo-guide.md`](docs/5-minute-demo-guide.md) for full script):

- **Minute 1 (0:00–1:00) — Architecture & Governance:**
  - Show public landing page.
  - Explain Clean Architecture layer separation (Pure Domain → Application → Repo → HTTP → React).
  - Highlight security: Salted Scrypt hashes, HttpOnly session cookies, bootstrap Operator governance.
- **Minute 2 (1:00–2:00) — Organizer Portal:**
  - Sign in as **Organizer** (`/login/organizer`).
  - Open **My events** → Create unpublished draft: *"Lagos Tech & Operations Summit"*.
  - Add ticket tiers: VIP Pass (₦25,000, capacity 2) and Regular Pass (₦5,000, capacity 5).
  - Point out whole-kobo conversion and publish the event to attendee discovery.
- **Minute 3 (2:00–3:00) — Attendee Discovery & Booking:**
  - Sign in as **Attendee** (`/login/attendee`).
  - Filter catalog by city (*Lagos*) and sort using custom Stable Merge Sort.
  - Book 2 VIP tickets → Show reservation hold (`HELD`) → Complete payment → Status updates to `PAID`.
  - Open **My tickets** → View pass with generated QR code.
- **Minute 4 (3:00–4:00) — FIFO Waitlist & Capacity Limits:**
  - Attempt to book another VIP ticket → Demonstrates atomic `SOLD_OUT` rejection with zero state change.
  - Join FIFO Waitlist Queue → Show linked-list queue ordering.
- **Minute 5 (4:00–5:00) — Door Check-in & Cancellation/Refunds:**
  - Sign in as **Staff** (`/login/staff`) → Scan attendee's booking reference → Valid entry recorded.
  - Sign in as **Attendee** → Cancel eligible regular ticket before event date → Show released seats and automated refund.
  - Sign in as **Operator** (`/login/operator`) → Review audit trail, hold sweep controls, and net revenue reporting.

*To run this lifecycle automatically in your terminal:*
```bash
npm run demo:5min
```

---

## REST API Reference

All JSON endpoints return monetary values as integer kobo/cents.

| Method | Endpoint | Access / Role | Description |
| :-- | :-- | :-- | :-- |
| `GET` | `/health` | Public | Returns server health, uptime, and persistence status. |
| `POST` | `/api/auth/register` | Public | Registers Attendee (active immediately) or Organizer/Staff (pending approval). |
| `POST` | `/api/auth/login` | Public | Validates credentials; sets `HttpOnly` session cookie. |
| `POST` | `/api/auth/logout` | Authenticated | Revokes current session token and clears session cookie. |
| `GET` | `/api/auth/session` | Authenticated | Returns current authenticated user profile and permissions. |
| `GET` | `/api/auth/users` | Operator | Lists all platform accounts and approval statuses. |
| `PATCH` | `/api/auth/users/:id/role`| Operator | Approves accounts, assigns roles, and configures Staff event IDs. |
| `GET` | `/api/events` | Public | Paginated event search and filter (`query`, `minPriceCents`, `sort`). |
| `POST` | `/api/events` | Organizer / Admin | Creates a new unpublished event draft. |
| `GET` | `/api/events/:id` | Public | Returns full event details, venue, dates, and active tiers. |
| `GET` | `/api/events/:id/tiers` | Public | Lists all ticket tiers with real-time seat availability. |
| `POST` | `/api/events/:id/tiers` | Organizer / Admin | Creates a new ticket tier with whole-cent pricing and capacity. |
| `PATCH`| `/api/events/:id/publish`| Organizer / Admin | Publishes an event to the public attendee catalog. |
| `PATCH`| `/api/events/:id/unpublish`| Organizer / Admin | Unpublishes an event, removing it from public discovery. |
| `POST` | `/api/events/:id/waitlist`| Attendee | Enrolls an attendee into the tier's FIFO waitlist queue. |
| `GET` | `/api/events/:id/waitlist`| Authenticated | Returns current waitlist queue status. |
| `POST` | `/api/bookings` | Attendee | Reserves a ticket hold (1–10 seats); supports `Idempotency-Key`. |
| `GET` | `/api/bookings` | Attendee | Returns the authenticated Attendee's tickets only (owner-scoped). |
| `GET` | `/api/bookings/:ref` | Attendee / Admin | Looks up booking by reference; attendees can only read their own. |
| `GET` | `/api/events/:id/bookings`| Organizer / Admin| Lists bookings for an event owned by the authenticated Organizer. |
| `POST` | `/api/bookings/:ref/pay` | Attendee / Admin | Confirms payment for a hold, transitioning status to `PAID`. |
| `POST` | `/api/bookings/:ref/cancel`| Attendee / Admin | Cancels booking, releases seats, refunds balance, and promotes waitlist. |
| `POST` | `/api/bookings/:ref/scan` | Staff / Admin | Check-in scan; restricted to Staff's assigned event IDs. |
| `POST` | `/api/bookings/:ref/refund`| Operator | Issues full or partial whole-cent refund on a paid booking. |
| `POST` | `/api/admin/holds/expire` | Operator | Sweeps and cancels stale holds; releases seats to waitlist. |
| `POST` | `/api/admin/flush` | Operator | Manually flushes in-memory state snapshot to disk. |
| `GET` | `/api/revenue` | Operator | Returns `grossCents`, `refundedCents`, and `netCents`. |
| `GET` | `/api/audit` | Operator | Returns the append-only in-process audit log. |

---

## Persistence & Concurrency Guarantees

1. **Atomic File Writes:** The file repository (`src/infrastructure/fileRepository.js`) serializes all write operations through a dedicated queue. Changes are written to a temporary snapshot file (`store.json.tmp`) and atomically renamed via `fs.rename()`, preventing corrupt partial snapshots during abrupt server shutdowns.
2. **State Hydration Across Restarts:** On server boot, stored entities (events, tiers, bookings, and FIFO waitlists) are re-hydrated into pure domain data structures while preserving public UUIDs and booking references (`TIX-XXXX-XXXX`).
3. **Idempotency Keys (`Idempotency-Key`):** Mutation endpoints support caller-supplied idempotency keys with SHA-256 payload fingerprinting. Replayed requests return the cached response without duplicate execution; key reuse with conflicting payloads returns `409 Conflict`.
4. **Separate Secure Auth Storage:** User account credentials and active sessions are stored in an isolated data store (`data/auth.json`) with restricted file permissions (`0o600`), completely partitioned from event inventory.

---

## Verification & Test Commands

Every component has been verified using Node's native test runner (`node:test`) with **100% pass rate (28/28 passing)**:

```bash
# 1. Run all 28 automated test suites
npm test

# 2. Run the persisted HTTP end-to-end lifecycle test
npm run test:e2e

# 3. Run the automated 5-minute terminal walkthrough
npm run demo:5min

# 4. Run Build 1 pure domain inventory & waitlist demo
npm run demo

# 5. Run O(1) Map vs O(n) Array lookup performance benchmark
npm run benchmark

# 6. Run ESLint code quality checks
npm run lint

# 7. Compile production client build with Vite
npm run build
```

---

## Environment Configuration

Copy `.env.example` to `.env` or set these in your deployment environment:

| Variable | Default | Purpose |
| :-- | :-- | :-- |
| `PORT` | `3000` | HTTP server listening port |
| `HOST` | `127.0.0.1` | HTTP server binding host |
| `NODE_ENV` | `development` | Application runtime environment |
| `COOKIE_SECURE` | `false` | Set to `true` in production to require HTTPS for session cookies |
| `DATA_FILE` | `./data/store.json` | Path to event, tier, booking, and waitlist JSON snapshot |
| `AUTH_DATA_FILE` | `./data/auth.json` | Path to local account and session JSON snapshot |
| `ALLOW_DEMO_ACCOUNTS` | `false` | Enables local demo account seeder (blocked in production) |
| `BOOTSTRAP_ADMIN_EMAIL` | unset | Initial Platform Operator email on first server launch |
| `BOOTSTRAP_ADMIN_PASSWORD` | unset | Initial Platform Operator password (minimum 12 characters) |
| `API_PROXY_TARGET` | `http://127.0.0.1:3000` | Vite development proxy target for `/api` and `/health` |
| `VITE_API_BASE_URL` | empty | API base URL for standalone client deployments (empty uses same-origin proxy) |

---

## Render Deployment

Use the button below to create the full-stack Node.js service from this GitHub repository:

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/GreatEzekiel/DSA-2026-GROUP-152)

The Render Blueprint is in [`render.yaml`](./render.yaml). It builds the Vite frontend and runs the Node.js API server together on a free Frankfurt web service. During setup, enter a unique `BOOTSTRAP_ADMIN_EMAIL` and strong `BOOTSTRAP_ADMIN_PASSWORD` in Render; do not use the example credentials from `.env.example`.

**Expected app URL after deployment:** [https://eventpulse-ng-dsa-2026-group-152.onrender.com](https://eventpulse-ng-dsa-2026-group-152.onrender.com). This link becomes live only after Render creates and successfully deploys the service. If Render assigns a different URL, use the URL shown in the Render dashboard.

> **Free-plan storage warning:** This deployment writes account and event data to temporary storage. Render's free service filesystem is not persistent, so data can be lost after a restart or redeploy. Use this only for a demo with test data; persistent storage requires a paid service and disk.

---

## Project Layout

```text
DSA-2026-GROUP-152/
├── data/                       # Local JSON snapshot persistence (git-ignored)
│   ├── store.json              # Events, tiers, bookings, waitlists
│   └── auth.json               # Accounts and session store (0600 permissions)
├── docs/                       # Project specifications & logs
│   ├── 5-minute-demo-guide.md  # Step-by-step evaluator presentation runbook
│   ├── ai-log.md               # AI collaboration log across all builds
│   ├── architecture.md         # Layer boundaries, state machine & diagrams
│   └── user-stories.md         # Comprehensive user stories & acceptance criteria
├── public/                     # Static assets & HTML templates
├── render.yaml                 # Render full-stack deployment blueprint
├── scripts/                    # Hand-executable CLI scripts
│   ├── benchmark-lookup.js     # O(1) Map vs O(n) Array lookup benchmark
│   ├── demo.js                 # Build 1 terminal domain verification
│   ├── demo5min.js             # Automated 5-minute capstone lifecycle demo
│   ├── devAll.js               # Concurrently boots API server & Vite client
│   ├── seedDemoAccounts.js     # Seeds local demo accounts with scrypt hashes
│   └── seedDemoData.js         # Seeds 200 demo events across 20 Nigerian cities
├── src/
│   ├── application/            # Application orchestration layer
│   │   ├── accessControl.js    # Roles, permissions, idempotency store
│   │   ├── authService.js      # Scrypt hashing, sessions, Operator bootstrap
│   │   ├── bookingStateMachine.js # Finite state machine transition rules
│   │   └── ticketingService.js # Application coordinator, sweeps, refunds, audit
│   ├── components/             # React 19 UI components
│   │   ├── common/             # Toast alerts, QR code renderer
│   │   ├── ticketing/          # Panels: Discovery, Bookings, Waitlist, Ops, etc.
│   │   ├── AccountManagementPanel.jsx # Operator user management
│   │   └── Navbar.jsx          # Role-aware responsive navigation header
│   ├── domain/                 # Pure domain business rules (Zero I/O or frameworks)
│   │   ├── errors.js           # DomainError class with codes (SOLD_OUT, etc.)
│   │   ├── ids.js              # Crypto IDs and readable booking references
│   │   ├── inventory.js        # Multi-tier capacity, booking, cancel, lookup
│   │   ├── searchSort.js       # Custom stable merge sort, search, filters
│   │   └── waitlistQueue.js    # Linked-list FIFO queue with private fields
│   ├── infrastructure/         # Storage adapters
│   │   ├── fileAuthRepository.js # File-backed scrypt account & session store
│   │   ├── fileRepository.js   # Atomic file persistence with write queue
│   │   └── inMemoryRepository.js # High-speed in-memory repository
│   ├── pages/                  # Top-level route pages (Landing, Login, Organizer)
│   └── server/
│       └── createAppServer.js  # Node.js HTTP server, routing, cookie auth
└── test/                       # Automated test suites (node:test)
    ├── accessIdempotency.test.js
    ├── attendeeCancellation.test.js
    ├── auth.test.js
    ├── bookingPrivacy.test.js
    ├── demoAccounts.test.js
    ├── demoSeed.test.js
    ├── domain.test.js
    ├── e2eCapstone.test.js
    ├── organizerEvents.test.js
    ├── persistence.test.js
    ├── restApi.test.js
    └── stateServer.test.js
```

---

*Submitted for evaluation — Group 152 — DSA Capstone 2026.*
