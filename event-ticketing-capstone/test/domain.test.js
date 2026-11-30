import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../src/domain/inventory.js";
import { DomainError, ErrorCodes } from "../src/domain/errors.js";
import { Queue } from "../src/domain/waitlistQueue.js";
import {
  mergeSort,
  comparators,
  searchEvents,
  filterEvents,
} from "../src/domain/searchSort.js";

/* Test suite covering Build 2 search, filtering, and merge sort behavior */
describe("Build 2: mergeSort, searchEvents, and filterEvents", () => {
  it("sorts numbers ascending and preserves stability on ties without mutating input", () => {
    /* Items deliberately share scores ("20" and "10") in a known arrival order */
    const items = [
      { id: "a", score: 20, order: 1 },
      { id: "b", score: 10, order: 2 },
      { id: "c", score: 20, order: 3 },
      { id: "d", score: 10, order: 4 },
      { id: "e", score: 5, order: 5 },
    ];
    /* Snapshot input before sorting so we can prove zero mutation */
    const snapshot = structuredClone(items);

    const sorted = mergeSort(items, (x, y) => x.score - y.score);

    /* Original array must remain untouched */
    assert.deepEqual(items, snapshot);
    /* `b` must appear before `d`, and `a` before `c`, proving tie stability */
    assert.deepEqual(
      sorted.map((x) => x.id),
      ["e", "b", "d", "a", "c"]
    );
  });

  it("handles empty and single-element arrays cleanly", () => {
    /* Empty list returns an empty array */
    assert.deepEqual(mergeSort([], comparators.byPriceCentsAsc), []);
    /* Single-item list returns a distinct shallow copy with matching content */
    const single = [{ id: "only", priceCents: 5000 }];
    const result = mergeSort(single, comparators.byPriceCentsAsc);
    assert.deepEqual(result, single);
    assert.notEqual(result, single);
  });

  it("searches events case-insensitively across title, venue, and description", () => {
    const events = [
      {
        id: "1",
        title: "Lagos Operations Workshop",
        venue: "Yaba Tech Hub",
        description: "Linear programming & queueing",
      },
      {
        id: "2",
        title: "Product Design Meetup",
        venue: "Victoria Island",
        description: "UI systems",
      },
      {
        id: "3",
        title: "Data & Analytics Night",
        venue: "Ikeja City",
        description: "Operations research in practice",
      },
    ];

    /* Trims whitespace and matches "operations" across title and description */
    const matches = searchEvents(events, "  OPERATIONS ");
    assert.deepEqual(
      matches.map((e) => e.id),
      ["1", "3"]
    );
  });

  it("filters by whole-cent price range and seat availability", () => {
    const events = [
      {
        id: "e1",
        title: "Workshop A",
        venue: "Lagos",
        tiers: [{ priceCents: 500000, availableSeats: 4 }],
      },
      {
        id: "e2",
        title: "Workshop B",
        venue: "Lagos",
        tiers: [{ priceCents: 1500000, availableSeats: 0 }],
      },
      {
        id: "e3",
        title: "Workshop C",
        venue: "Abuja",
        tiers: [{ priceCents: 2500000, availableSeats: 12 }],
      },
    ];

    /* Only `e1` has seats available and sits inside [400000, 2000000] whole cents */
    const filtered = filterEvents(events, {
      availableOnly: true,
      minPriceCents: 400000,
      maxPriceCents: 2000000,
    });

    assert.deepEqual(
      filtered.map((e) => e.id),
      ["e1"]
    );
  });

  it("throws DomainError with VALIDATION on invalid filter or sort inputs", () => {
    /* Inverted price range must fail with VALIDATION */
    assert.throws(
      () => filterEvents([], { minPriceCents: 900, maxPriceCents: 500 }),
      (err) => err instanceof DomainError && err.code === ErrorCodes.VALIDATION
    );

    /* Non-array input to mergeSort must fail with VALIDATION */
    assert.throws(
      () => mergeSort("not-an-array", (a, b) => a - b),
      (err) => err instanceof DomainError && err.code === ErrorCodes.VALIDATION
    );
  });
});

/* Regression tests ensuring Build 1 domain rules stay intact during Build 2 */
describe("Build 1 regression checks: Queue & Inventory rules", () => {
  it("enqueues and dequeues in strict FIFO order", () => {
    const q = new Queue();
    q.enqueue("first");
    q.enqueue("second");
    q.enqueue("third");

    assert.equal(q.size, 3);
    assert.equal(q.peek(), "first");
    assert.equal(q.dequeue(), "first");
    assert.equal(q.dequeue(), "second");
    assert.equal(q.size, 1);
  });

  it("rejects over-capacity bookings with SOLD_OUT and leaves state unchanged", () => {
    const store = createStore();
    const ev = store.createEvent({ title: "Test Event", venue: "Lagos" });
    const tier = store.addTier({
      eventId: ev.id,
      name: "General",
      priceCents: 100000,
      capacity: 2,
    });

    /* Requesting 3 seats when only 2 exist must throw SOLD_OUT */
    assert.throws(
      () =>
        store.bookTickets({
          eventId: ev.id,
          tierId: tier.id,
          attendeeName: "Ada",
          quantity: 3,
        }),
      (err) => err instanceof DomainError && err.code === ErrorCodes.SOLD_OUT
    );

    /* Failed booking must leave available seats at full capacity (2) */
    assert.equal(store.getTierAvailability(tier.id).availableSeats, 2);
  });
});