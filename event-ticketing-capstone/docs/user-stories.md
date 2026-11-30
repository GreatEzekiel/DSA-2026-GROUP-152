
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
