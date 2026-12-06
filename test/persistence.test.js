import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../src/server/createAppServer.js";

describe("Build 5: File-backed persistence across restarts", () => {
  let tempDir;
  let storeFile;
  let server1;
  let server2;

  after(async () => {
    if (server1) {
      await new Promise((resolve) => server1.close(resolve));
    }
    if (server2) {
      await new Promise((resolve) => server2.close(resolve));
    }
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("persists events, tiers, and bookings across server restart", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ticketing-b5-"));
    storeFile = path.join(tempDir, "state.json");

    server1 = await createAppServer({
      dataFile: storeFile,
      allowRoleHeaders: true,
    });
    await new Promise((resolve) => server1.listen(0, "127.0.0.1", resolve));
    const url1 = `http://127.0.0.1:${server1.address().port}`;

    const evRes = await fetch(`${url1}/api/events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-role": "ORGANIZER",
      },
      body: JSON.stringify({
        title: "Persisted Summit",
        city: "Lagos",
        venue: "Lagos",
        startsAt: "2030-01-01T10:00:00.000Z",
      }),
    });
    assert.equal(evRes.status, 201);
    const { event } = await evRes.json();

    const publishRes = await fetch(`${url1}/api/events/${event.id}/publish`, {
      method: "PATCH",
      headers: { "x-role": "ORGANIZER" },
    });
    assert.equal(publishRes.status, 200);

    const tierRes = await fetch(`${url1}/api/events/${event.id}/tiers`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-role": "ORGANIZER",
      },
      body: JSON.stringify({ name: "Standard", priceCents: 200000, capacity: 4 }),
    });
    assert.equal(tierRes.status, 201);
    const { tier } = await tierRes.json();

    const bookRes = await fetch(`${url1}/api/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "Sanyaolu",
        quantity: 2,
      }),
    });
    assert.equal(bookRes.status, 201);
    const { booking } = await bookRes.json();

    await fetch(`${url1}/api/admin/flush`, {
      method: "POST",
      headers: { "x-role": "OPERATOR", "x-actor-id": "operator_1" },
    });
    await new Promise((resolve) => server1.close(resolve));
    server1 = null;

    server2 = await createAppServer({
      dataFile: storeFile,
      allowRoleHeaders: true,
    });
    await new Promise((resolve) => server2.listen(0, "127.0.0.1", resolve));
    const url2 = `http://127.0.0.1:${server2.address().port}`;

    const lookupRes = await fetch(
      `${url2}/api/bookings/${encodeURIComponent(booking.reference)}`
    );
    assert.equal(lookupRes.status, 200);
    const reloaded = await lookupRes.json();
    assert.equal(reloaded.booking.attendeeName, "Sanyaolu");
    assert.equal(reloaded.booking.quantity, 2);
  });
});