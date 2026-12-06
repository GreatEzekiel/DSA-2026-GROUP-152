import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createAppServer } from "../src/server/createAppServer.js";

describe("Build 4: In-Memory REST API with DI & Repository", () => {
  let server;
  let baseUrl;

  afterEach(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
      server = null;
    }
  });

  it("supports creating events & tiers, booking tickets, and looking up by reference", async () => {
    server = await createAppServer({ allowRoleHeaders: true });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const createEvRes = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-role": "ORGANIZER" },
      body: JSON.stringify({
        title: "Lagos Optimization Forum",
        city: "Lagos",
        venue: "Victoria Island, Lagos",
        startsAt: "2030-01-01T10:00:00.000Z",
      }),
    });
    assert.equal(createEvRes.status, 201);
    const { event } = await createEvRes.json();

    const createTierRes = await fetch(`${baseUrl}/api/events/${event.id}/tiers`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-role": "ORGANIZER" },
      body: JSON.stringify({
        name: "Regular",
        priceCents: 250000,
        capacity: 5,
      }),
    });
    assert.equal(createTierRes.status, 201);
    const { tier } = await createTierRes.json();

    const publishRes = await fetch(`${baseUrl}/api/events/${event.id}/publish`, {
      method: "PATCH",
      headers: { "x-role": "ORGANIZER" },
    });
    assert.equal(publishRes.status, 200);

    const bookRes = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "Ezekiel",
        quantity: 2,
      }),
    });
    assert.equal(bookRes.status, 201);
    const { booking } = await bookRes.json();
    assert.equal(booking.totalCents, 500000);

    const lookupRes = await fetch(
      `${baseUrl}/api/bookings/${encodeURIComponent(booking.reference)}`
    );
    assert.equal(lookupRes.status, 200);
    const lookedUp = await lookupRes.json();
    assert.equal(lookedUp.booking.attendeeName, "Ezekiel");
  });

  it("returns 409 on SOLD_OUT and 404 on unknown booking reference", async () => {
    server = await createAppServer({ allowRoleHeaders: true });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const evRes = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-role": "ORGANIZER" },
      body: JSON.stringify({
        title: "Sold Out Test",
        city: "Lagos",
        venue: "Ikeja",
        startsAt: "2030-01-01T10:00:00.000Z",
      }),
    });
    const { event } = await evRes.json();

    const publishRes = await fetch(`${baseUrl}/api/events/${event.id}/publish`, {
      method: "PATCH",
      headers: { "x-role": "ORGANIZER" },
    });
    assert.equal(publishRes.status, 200);

    const tierRes = await fetch(`${baseUrl}/api/events/${event.id}/tiers`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-role": "ORGANIZER" },
      body: JSON.stringify({ name: "VIP", priceCents: 100000, capacity: 1 }),
    });
    const { tier } = await tierRes.json();

    const overBookRes = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "Amaka",
        quantity: 2,
      }),
    });
    assert.equal(overBookRes.status, 409);
    const errJson = await overBookRes.json();
    assert.equal(errJson.error, "SOLD_OUT");

    const missingRes = await fetch(`${baseUrl}/api/bookings/TIX-NOPE-0000`);
    assert.equal(missingRes.status, 404);
  });
});