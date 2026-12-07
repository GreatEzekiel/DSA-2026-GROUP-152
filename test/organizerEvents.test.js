import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../src/server/createAppServer.js";

describe("Organizer event management", () => {
  let tempDir;
  let dataFile;
  let server;
  let baseUrl;

  async function startServer() {
    server = await createAppServer({ dataFile, allowRoleHeaders: true });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  }

  async function stopServer() {
    if (!server) return;
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    server = null;
  }

  async function api(endpoint, {
    role = "ATTENDEE",
    actorId = "attendee_1",
    ...options
  } = {}) {
    const response = await fetch(`${baseUrl}${endpoint}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        "x-role": role,
        "x-actor-id": actorId,
        ...options.headers,
      },
    });
    return { response, data: await response.json() };
  }

  async function createDraft(title, actorId = "organizer_1") {
    const result = await api("/api/events", {
      role: "ORGANIZER",
      actorId,
      method: "POST",
      body: JSON.stringify({
        title,
        city: "Lagos",
        venue: "Eko Convention Centre",
        startsAt: "2030-10-12T10:00:00.000Z",
        tiers: [],
      }),
    });
    assert.equal(result.response.status, 201);
    return result.data.event;
  }

  after(async () => {
    await stopServer();
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("creates drafts, manages tiers and publication, paginates, and recovers persisted data", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ticketing-organizer-"));
    dataFile = path.join(tempDir, "events.json");
    await startServer();

    const invalidDraft = await api("/api/events", {
      role: "ORGANIZER",
      actorId: "organizer_1",
      method: "POST",
      body: JSON.stringify({
        title: "Missing City",
        startsAt: "2030-10-12T10:00:00.000Z",
      }),
    });
    assert.equal(invalidDraft.response.status, 400);

    const event = await createDraft("Lagos Product Summit");
    assert.equal(event.published, false);
    assert.deepEqual(event.tiers, []);

    const general = await api(`/api/events/${event.id}/tiers`, {
      role: "ORGANIZER",
      actorId: "organizer_1",
      method: "POST",
      body: JSON.stringify({
        name: "General",
        priceCents: 4700000,
        capacity: 20,
      }),
    });
    assert.equal(general.response.status, 201);
    assert.equal(general.data.event.tiers[0].soldCount, 0);
    const generalTier = general.data.tier;

    const vip = await api(`/api/events/${event.id}/tiers`, {
      role: "ORGANIZER",
      actorId: "organizer_1",
      method: "POST",
      body: JSON.stringify({
        name: "VIP",
        priceCents: 1290000,
        capacity: 500,
      }),
    });
    assert.equal(vip.response.status, 201);
    assert.equal(vip.data.event.tiers.length, 2);

    const hiddenDrafts = await api("/api/events?limit=20&offset=0");
    assert.equal(hiddenDrafts.data.totalCount, 0);
    const publish = await api(`/api/events/${event.id}/publish`, {
      role: "ORGANIZER",
      actorId: "organizer_1",
      method: "PATCH",
    });
    assert.equal(publish.response.status, 200);
    assert.equal(publish.data.event.published, true);

    const visible = await api("/api/events?limit=20&offset=0");
    assert.equal(visible.data.totalCount, 1);
    assert.equal(visible.data.events[0].id, event.id);

    const bookingResult = await api("/api/bookings", {
      actorId: "attendee_1",
      method: "POST",
      body: JSON.stringify({
        eventId: event.id,
        tierId: generalTier.id,
        attendeeName: "Ada",
        quantity: 3,
      }),
    });
    assert.equal(bookingResult.response.status, 201);

    const organizerEvents = await api("/api/events", {
      role: "ORGANIZER",
      actorId: "organizer_1",
    });
    assert.equal(organizerEvents.data.events[0].tiers[0].soldCount, 3);
    assert.equal(organizerEvents.data.events[0].tiers[0].capacity, 20);

    const unpublish = await api(`/api/events/${event.id}/unpublish`, {
      role: "ORGANIZER",
      actorId: "organizer_1",
      method: "PATCH",
    });
    assert.equal(unpublish.response.status, 200);
    assert.equal(unpublish.data.event.published, false);
    assert.equal((await api("/api/events")).data.totalCount, 0);
    assert.equal(
      (await api(`/api/events/${event.id}`)).response.status,
      404
    );

    const secondEvent = await createDraft("Second Organizer Event");
    const thirdEvent = await createDraft("Third Organizer Event");
    const firstPage = await api("/api/events?limit=2&offset=0", {
      role: "ORGANIZER",
      actorId: "organizer_1",
    });
    const secondPage = await api("/api/events?limit=2&offset=2", {
      role: "ORGANIZER",
      actorId: "organizer_1",
    });
    assert.equal(firstPage.data.totalCount, 3);
    assert.equal(firstPage.data.events.length, 2);
    assert.deepEqual(
      new Set(firstPage.data.events.map((item) => item.id)),
      new Set([event.id, secondEvent.id])
    );
    assert.equal(secondPage.data.totalCount, 3);
    assert.equal(secondPage.data.events.length, 1);
    assert.equal(secondPage.data.events[0].id, thirdEvent.id);
    const pageTwo = await api("/api/events?limit=2&page=2", {
      role: "ORGANIZER",
      actorId: "organizer_1",
    });
    assert.equal(pageTwo.data.events[0].id, thirdEvent.id);
    assert.equal(pageTwo.data.totalCount, 3);

    const otherOrganizerEvent = await createDraft(
      "Other Organizer Event",
      "organizer_2"
    );
    const otherOwnerRead = await api(`/api/events/${otherOrganizerEvent.id}`, {
      role: "ORGANIZER",
      actorId: "organizer_1",
    });
    assert.equal(otherOwnerRead.response.status, 403);

    await stopServer();
    await startServer();
    const recovered = await api("/api/events", {
      role: "ORGANIZER",
      actorId: "organizer_1",
    });
    const recoveredEvent = recovered.data.events.find(
      (item) => item.id === event.id
    );
    assert.ok(recoveredEvent);
    assert.equal(recoveredEvent.published, false);
    assert.equal(recoveredEvent.tiers[0].soldCount, 3);
  });
});
