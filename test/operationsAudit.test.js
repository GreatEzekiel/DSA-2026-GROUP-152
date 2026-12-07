import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../src/server/createAppServer.js";

describe("Build 8: Operations, tier updates, and audit trail", () => {
  let server;
  let persistenceServer;
  let tempDir;
  const requestLogs = [];

  after(async () => {
    for (const activeServer of [server, persistenceServer]) {
      if (activeServer) {
        await new Promise((resolve) => activeServer.close(resolve));
      }
    }
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("expires stale holds, safely updates tiers, and returns structured audit data", async () => {
    server = await createAppServer({
      logger: (entry) => requestLogs.push(entry),
      allowRoleHeaders: true,
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const organizerHeaders = {
      "Content-Type": "application/json",
      "x-role": "ORGANIZER",
      "x-actor-id": "org_ops",
    };
    const operatorHeaders = {
      ...organizerHeaders,
      "x-role": "OPERATOR",
      "x-actor-id": "operator_ops",
    };

    const healthResponse = await fetch(`${baseUrl}/health`, {
      headers: { "x-request-id": "build8-check-1" },
    });
    assert.equal(healthResponse.headers.get("x-request-id"), "build8-check-1");

    const eventResponse = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: organizerHeaders,
      body: JSON.stringify({
        title: "Operations Summit",
        city: "Lagos",
        venue: "Hall A",
        startsAt: "2030-01-01T10:00:00.000Z",
      }),
    });
    assert.equal(eventResponse.status, 201);
    const { event } = await eventResponse.json();

    const publishResponse = await fetch(
      `${baseUrl}/api/events/${event.id}/publish`,
      { method: "PATCH", headers: organizerHeaders }
    );
    assert.equal(publishResponse.status, 200);

    const tierResponse = await fetch(`${baseUrl}/api/events/${event.id}/tiers`, {
      method: "POST",
      headers: organizerHeaders,
      body: JSON.stringify({
        name: "Standard",
        priceCents: 2500,
        capacity: 4,
      }),
    });
    assert.equal(tierResponse.status, 201);
    const { tier } = await tierResponse.json();

    const bookingResponse = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: {
        ...organizerHeaders,
        "x-role": "ATTENDEE",
        "x-actor-id": "att_1",
      },
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "Attendee One",
        quantity: 2,
      }),
    });
    assert.equal(bookingResponse.status, 201);
    const { booking } = await bookingResponse.json();
    assert.equal(booking.status, "HELD");

    const updateResponse = await fetch(`${baseUrl}/api/tiers/${tier.id}`, {
      method: "PATCH",
      headers: organizerHeaders,
      body: JSON.stringify({
        name: "Early Entry",
        priceCents: 3750,
        capacity: 5,
      }),
    });
    assert.equal(updateResponse.status, 200);
    const { tier: updatedTier } = await updateResponse.json();
    assert.equal(updatedTier.name, "Early Entry");
    assert.equal(updatedTier.priceCents, 3750);
    assert.equal(updatedTier.capacity, 5);
    assert.equal(updatedTier.availableSeats, 3);

    const overallocatedResponse = await fetch(
      `${baseUrl}/api/tiers/${tier.id}`,
      {
        method: "PATCH",
        headers: organizerHeaders,
        body: JSON.stringify({ capacity: 1 }),
      }
    );
    assert.equal(overallocatedResponse.status, 409);

    const invalidBodyResponse = await fetch(
      `${baseUrl}/api/tiers/${tier.id}`,
      {
        method: "PATCH",
        headers: organizerHeaders,
        body: JSON.stringify(null),
      }
    );
    assert.equal(invalidBodyResponse.status, 400);

    const fractionalPriceResponse = await fetch(
      `${baseUrl}/api/tiers/${tier.id}`,
      {
        method: "PATCH",
        headers: organizerHeaders,
        body: JSON.stringify({ priceCents: 3.75 }),
      }
    );
    assert.equal(fractionalPriceResponse.status, 400);

    const defaultSweepResponse = await fetch(
      `${baseUrl}/api/admin/holds/expire`,
      { method: "POST", headers: operatorHeaders, body: JSON.stringify({}) }
    );
    assert.equal(defaultSweepResponse.status, 200);
    assert.equal((await defaultSweepResponse.json()).expiredCount, 0);

    await new Promise((resolve) => setTimeout(resolve, 10));
    const sweepResponse = await fetch(
      `${baseUrl}/api/admin/holds/expire`,
      {
        method: "POST",
        headers: operatorHeaders,
        body: JSON.stringify({ olderThanMs: 1 }),
      }
    );
    assert.equal(sweepResponse.status, 200);
    const sweep = await sweepResponse.json();
    assert.equal(sweep.expiredCount, 1);
    assert.equal(sweep.releasedSeats, 2);
    assert.equal(sweep.bookings[0].status, "EXPIRED");

    const tiersResponse = await fetch(
      `${baseUrl}/api/events/${event.id}/tiers`,
      { headers: organizerHeaders }
    );
    const { tiers } = await tiersResponse.json();
    assert.equal(tiers[0].availableSeats, 5);

    const auditResponse = await fetch(`${baseUrl}/api/admin/audit`, {
      headers: operatorHeaders,
    });
    assert.equal(auditResponse.status, 200);
    const { events } = await auditResponse.json();
    assert.ok(events.some((entry) => entry.type === "BOOKING_HELD"));
    assert.ok(events.some((entry) => entry.type === "TIER_UPDATED"));
    assert.ok(events.some((entry) => entry.type === "STALE_HOLDS_EXPIRED"));

    const expiredLookupResponse = await fetch(
      `${baseUrl}/api/bookings/${encodeURIComponent(booking.reference)}`,
      { headers: operatorHeaders }
    );
    assert.equal((await expiredLookupResponse.json()).booking.status, "EXPIRED");

    const requestLog = requestLogs.find(
      (entry) => entry.reqId === "build8-check-1"
    );
    assert.deepEqual(
      Object.keys(requestLog).filter((key) =>
        ["reqId", "method", "path", "status", "durationMs"].includes(key)
      ).sort(),
      ["durationMs", "method", "path", "reqId", "status"]
    );
    assert.equal(requestLog.method, "GET");
    assert.equal(requestLog.path, "/health");
    assert.equal(requestLog.status, 200);
    assert.equal(typeof requestLog.durationMs, "number");
    const errorLog = requestLogs.find((entry) => entry.status === 409);
    assert.equal(errorLog.level, "warn");
    assert.equal(typeof errorLog.reqId, "string");
    assert.equal(typeof errorLog.durationMs, "number");
  });

  it("keeps expired inventory released after a file-backed restart", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ticketing-b8-"));
    const dataFile = path.join(tempDir, "state.json");
    const headers = {
      "Content-Type": "application/json",
      "x-role": "ORGANIZER",
      "x-actor-id": "org_restart",
    };

    persistenceServer = await createAppServer({
      dataFile,
      logger: () => {},
      allowRoleHeaders: true,
    });
    await new Promise((resolve) =>
      persistenceServer.listen(0, "127.0.0.1", resolve)
    );
    const firstUrl = `http://127.0.0.1:${persistenceServer.address().port}`;

    const eventResponse = await fetch(`${firstUrl}/api/events`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        title: "Restart Check",
        city: "Lagos",
        venue: "Hall B",
        startsAt: "2030-01-01T10:00:00.000Z",
      }),
    });
    const { event } = await eventResponse.json();
    const publishResponse = await fetch(
      `${firstUrl}/api/events/${event.id}/publish`,
      { method: "PATCH", headers }
    );
    assert.equal(publishResponse.status, 200);

    const tierResponse = await fetch(
      `${firstUrl}/api/events/${event.id}/tiers`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ name: "Standard", priceCents: 500, capacity: 2 }),
      }
    );
    const { tier } = await tierResponse.json();
    const tierUpdateResponse = await fetch(
      `${firstUrl}/api/tiers/${tier.id}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({ priceCents: 600, capacity: 3 }),
      }
    );
    assert.equal(tierUpdateResponse.status, 200);

    const bookingResponse = await fetch(`${firstUrl}/api/bookings`, {
      method: "POST",
      headers: { ...headers, "x-role": "ATTENDEE", "x-actor-id": "att_restart" },
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "Attendee Restart",
        quantity: 1,
      }),
    });
    assert.equal(bookingResponse.status, 201);

    const operatorHeaders = {
      ...headers,
      "x-role": "OPERATOR",
      "x-actor-id": "operator_restart",
    };
    await new Promise((resolve) => setTimeout(resolve, 5));
    const expireResponse = await fetch(
      `${firstUrl}/api/admin/holds/expire`,
      {
        method: "POST",
        headers: operatorHeaders,
        body: JSON.stringify({ olderThanMs: 0 }),
      }
    );
    assert.equal(expireResponse.status, 200);
    await fetch(`${firstUrl}/api/admin/flush`, {
      method: "POST",
      headers: operatorHeaders,
    });
    await new Promise((resolve) => persistenceServer.close(resolve));
    persistenceServer = null;

    persistenceServer = await createAppServer({
      dataFile,
      logger: () => {},
    });
    await new Promise((resolve) =>
      persistenceServer.listen(0, "127.0.0.1", resolve)
    );
    const restartedUrl = `http://127.0.0.1:${persistenceServer.address().port}`;
    const eventsResponse = await fetch(`${restartedUrl}/api/events`, {
      headers,
    });
    const { events: persistedEvents } = await eventsResponse.json();
    assert.equal(persistedEvents[0].tiers[0].availableSeats, 3);
  });
});
