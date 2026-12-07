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

describe("Build 2: mergeSort, searchEvents, and filterEvents", () => {
  it("preserves stability on ties and never mutates the input array", () => {
    const items = [
      { id: "a", score: 20 },
      { id: "b", score: 10 },
      { id: "c", score: 20 },
      { id: "d", score: 10 },
      { id: "e", score: 5 },
    ];
    const snapshot = structuredClone(items);

    const sorted = mergeSort(items, (x, y) => x.score - y.score);

    assert.deepEqual(items, snapshot);
    assert.deepEqual(
      sorted.map((x) => x.id),
      ["e", "b", "d", "a", "c"]
    );
  });

  it("handles empty and single-item arrays", () => {
    assert.deepEqual(mergeSort([], comparators.byPriceCentsAsc), []);
    const single = [{ id: "only", priceCents: 5000 }];
    const sortedSingle = mergeSort(single, comparators.byPriceCentsAsc);
    assert.deepEqual(sortedSingle, single);
    assert.notEqual(sortedSingle, single);
  });

  it("searches events case-insensitively across title, city, venue, and description", () => {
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
        city: "Abuja",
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

    const matches = searchEvents(events, "  OPERATIONS ");
    assert.deepEqual(
      matches.map((e) => e.id),
      ["1", "3"]
    );
    assert.deepEqual(searchEvents(events, "abuja").map((event) => event.id), ["2"]);
  });

  it("filters by whole-cent price bounds and seat availability", () => {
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

  it("throws DomainError with VALIDATION for invalid filter or sort inputs", () => {
    assert.throws(
      () => filterEvents([], { minPriceCents: 900, maxPriceCents: 500 }),
      (err) => err instanceof DomainError && err.code === ErrorCodes.VALIDATION
    );
    assert.throws(
      () => mergeSort("invalid", (a, b) => a - b),
      (err) => err instanceof DomainError && err.code === ErrorCodes.VALIDATION
    );
  });
});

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

    assert.equal(store.getTierAvailability(tier.id).availableSeats, 2);
  });
});