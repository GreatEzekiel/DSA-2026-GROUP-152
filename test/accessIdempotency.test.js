import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createAppServer } from "../src/server/createAppServer.js";

describe("Build 6: Role-Based Access Control & Idempotency", () => {
  let server;
  let baseUrl;

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("enforces role permissions and staff event assignment", async () => {
    server = await createAppServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    /* Attendee cannot create an event */
    const forbiddenEvRes = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-role": "ATTENDEE",
        "x-actor-id": "att_1",
      },
      body: JSON.stringify({ title: "Blocked Event", venue: "Lagos" }),
    });
    assert.equal(forbiddenEvRes.status, 403);

    /* Organizer creates event and tier */
    const evRes = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-role": "ORGANIZER",
        "x-actor-id": "org_1",
      },
      body: JSON.stringify({ title: "Operations Forum", venue: "Yaba, Lagos" }),
    });
    assert.equal(evRes.status, 201);
    const { event } = await evRes.json();

    const tierRes = await fetch(`${baseUrl}/api/events/${event.id}/tiers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-role": "ORGANIZER",
        "x-actor-id": "org_1",
      },
      body: JSON.stringify({ name: "General", priceCents: 150000, capacity: 4 }),
    });
    assert.equal(tierRes.status, 201);
    const { tier } = await tierRes.json();

    const bookRes = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-role": "ATTENDEE",
        "x-actor-id": "att_1",
      },
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "att_1",
        quantity: 1,
      }),
    });
    assert.equal(bookRes.status, 201);
    const { booking } = await bookRes.json();

    /* Unassigned staff gets 403 */
    const unassignedScanRes = await fetch(
      `${baseUrl}/api/bookings/${encodeURIComponent(booking.reference)}/scan`,
      {
        method: "POST",
        headers: {
          "x-role": "STAFF",
          "x-actor-id": "staff_1",
          "x-assigned-events": "evt_other",
        },
      }
    );
    assert.equal(unassignedScanRes.status, 403);

    /* Assigned staff gets 200 */
    const assignedScanRes = await fetch(
      `${baseUrl}/api/bookings/${encodeURIComponent(booking.reference)}/scan`,
      {
        method: "POST",
        headers: {
          "x-role": "STAFF",
          "x-actor-id": "staff_1",
          "x-assigned-events": event.id,
        },
      }
    );
    assert.equal(assignedScanRes.status, 200);
  });

  it("replays identical idempotent booking requests and rejects conflicting payloads with 409", async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    server = await createAppServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const evRes = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-role": "ORGANIZER",
        "x-actor-id": "org_1",
      },
      body: JSON.stringify({ title: "Idempotency Event", venue: "Ikeja" }),
    });
    const { event } = await evRes.json();

    const tierRes = await fetch(`${baseUrl}/api/events/${event.id}/tiers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-role": "ORGANIZER",
        "x-actor-id": "org_1",
      },
      body: JSON.stringify({ name: "Standard", priceCents: 100000, capacity: 5 }),
    });
    const { tier } = await tierRes.json();

    const idemKey = "booking-retry-abc-123";
    const payload = {
      eventId: event.id,
      tierId: tier.id,
      attendeeName: "Ada",
      quantity: 2,
    };

    const firstRes = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-role": "ATTENDEE",
        "x-actor-id": "Ada",
        "Idempotency-Key": idemKey,
      },
      body: JSON.stringify(payload),
    });
    assert.equal(firstRes.status, 201);
    const firstData = await firstRes.json();

    /* Retry with identical payload returns the same booking without consuming extra seats */
    const retryRes = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-role": "ATTENDEE",
        "x-actor-id": "Ada",
        "Idempotency-Key": idemKey,
      },
      body: JSON.stringify(payload),
    });
    assert.equal(retryRes.status, 201);
    const retryData = await retryRes.json();
    assert.equal(retryData.booking.reference, firstData.booking.reference);

    /* Reusing same Idempotency-Key with different payload throws 409 */
    const conflictRes = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-role": "ATTENDEE",
        "x-actor-id": "Ada",
        "Idempotency-Key": idemKey,
      },
      body: JSON.stringify({ ...payload, quantity: 3 }),
    });
    assert.equal(conflictRes.status, 409);
  });
});