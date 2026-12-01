# Build 3 Architecture & Booking State Machine

## Layered Architecture
1. **Domain Layer (`src/domain/`)**: Pure business rules, whole-cent money validation, `DomainError` codes, cryptographic IDs/references, `O(1)` linked-list waitlist queue, `Map` lookups, and search/filter/merge-sort helpers. Zero I/O, HTTP, SQL, or React dependencies.
2. **Application Layer (`src/application/`)**: Orchestrates lifecycle transitions (`bookingStateMachine.js`).
3. **Transport Layer (`src/server/`)**: HTTP server (`createAppServer.js`) handling `/health`, static files, and consistent status code mapping.
4. **Presentation Layer (`src/components/ticketing/`)**: React.js + Tailwind CSS UI components consuming domain and server layers cleanly.

---

## Booking State Machine

### States
- `HELD`: Seats reserved temporarily before payment completes.
- `PAID`: Payment recorded (mock/simulated in early builds); booking active.
- `CANCELLED`: Booking cancelled; seats released once.
- `REFUNDED`: Refund issued for an eligible booking.
- `EXPIRED`: Unpaid hold expired before payment completed.

### State Transition Diagram
```text
              +---> [PAID] ----+---> [CANCELLED] ---+
              |                |                    |
[HELD] -------+---> [CANCELLED]+                    +---> [REFUNDED]
              |                                     |
              +---> [EXPIRED]  (terminal)           +---> (terminal)