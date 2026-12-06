import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../src/server/createAppServer.js";

describe("Build 9: persisted end-to-end capstone lifecycle", () => {
  let tempDir;
  let dataFile;
  let server;
  let baseUrl;

  async function startServer() {
    server = await createAppServer({
      dataFile,
      holdDurationMs: 60_000,
      allowRoleHeaders: true,
    });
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

  async function api(endpoint, { role = "ATTENDEE", actorId = "attendee_1", ...options } = {}) {
    const response = await fetch(`${baseUrl}${endpoint}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        "x-role": role,
        "x-actor-id": actorId,
        ...options.headers,
      },
    });
    const data = await response.json();
    return { response, data };
  }

  after(async () => {
    await stopServer();
    if (tempDir) await fs.rm(tempDir, { recursive: true, force: true });
  });

  it("integrates discovery, holds, FIFO promotion, door scan, refunds, audit, and restart recovery", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ticketing-b9-"));
    dataFile = path.join(tempDir, "state.json");
    await startServer();

    const eventResult = await api("/api/events", {
      role: "ORGANIZER",
      actorId: "org_1",
      method: "POST",
      body: JSON.stringify({
        title: "Capstone Lifecycle Summit",
        city: "Lagos",
        venue: "Lagos",
        startsAt: "2030-01-01T10:00:00.000Z",
      }),
    });
    assert.equal(eventResult.response.status, 201);
    const { event } = eventResult.data;

    const tierResult = await api(`/api/events/${event.id}/tiers`, {
      role: "ORGANIZER",
      actorId: "org_1",
      method: "POST",
      body: JSON.stringify({
        name: "General",
        priceCents: 1250,
        capacity: 2,
      }),
    });
    assert.equal(tierResult.response.status, 201);
    const { tier } = tierResult.data;

    const published = await api(`/api/events/${event.id}/publish`, {
      role: "ORGANIZER",
      actorId: "org_1",
      method: "PATCH",
    });
    assert.equal(published.response.status, 200);

    const discovery = await api(
      "/api/events?q=Lifecycle&sortBy=byTitleAsc"
    );
    assert.equal(discovery.response.status, 200);
    assert.equal(discovery.data.events[0].id, event.id);

    const staleHoldResult = await api("/api/bookings", {
      actorId: "stale_attendee",
      method: "POST",
      headers: { "Idempotency-Key": "stale-hold-1" },
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "stale_attendee",
        quantity: 1,
      }),
    });
    assert.equal(staleHoldResult.response.status, 201);
    const staleHold = staleHoldResult.data.booking;
    const retriedHold = await api("/api/bookings", {
      actorId: "stale_attendee",
      method: "POST",
      headers: { "Idempotency-Key": "stale-hold-1" },
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "stale_attendee",
        quantity: 1,
      }),
    });
    assert.equal(retriedHold.data.booking.reference, staleHold.reference);

    const expiry = await api("/api/admin/holds/expire", {
      role: "OPERATOR",
      actorId: "operator_1",
      method: "POST",
      body: JSON.stringify({ at: Date.parse(staleHold.expiresAt) }),
    });
    assert.equal(expiry.response.status, 200);
    assert.equal(expiry.data.count, 1);
    assert.equal(expiry.data.expired[0].status, "EXPIRED");

    const firstHold = await api("/api/bookings", {
      actorId: "ada",
      method: "POST",
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "Ada",
        quantity: 1,
      }),
    });
    const blockingHold = await api("/api/bookings", {
      actorId: "bo",
      method: "POST",
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "Bo",
        quantity: 1,
      }),
    });
    assert.equal(firstHold.response.status, 201);
    assert.equal(blockingHold.response.status, 201);

    const queued = await api(`/api/events/${event.id}/waitlist`, {
      actorId: "waitlisted_attendee",
      method: "POST",
      body: JSON.stringify({
        attendeeName: "Waitlisted",
        quantity: 1,
        tierId: tier.id,
      }),
    });
    assert.equal(queued.response.status, 201);

    const queuedNext = await api(`/api/events/${event.id}/waitlist`, {
      actorId: "next_attendee",
      method: "POST",
      body: JSON.stringify({
        attendeeName: "Next",
        quantity: 1,
        tierId: tier.id,
      }),
    });
    assert.equal(queuedNext.response.status, 201);

    const cancelled = await api(
      `/api/bookings/${encodeURIComponent(firstHold.data.booking.reference)}/cancel`,
      {
        actorId: "ada",
        method: "POST",
        body: JSON.stringify({ reason: "Schedule change" }),
      }
    );
    assert.equal(cancelled.response.status, 200);
    assert.equal(cancelled.data.promotions.length, 1);
    const promotedBooking = cancelled.data.promotions[0].booking;
    assert.equal(promotedBooking.attendeeName, "Waitlisted");
    assert.equal(promotedBooking.status, "HELD");
    const remainingWaitlist = await api(`/api/events/${event.id}/waitlist`);
    assert.deepEqual(
      remainingWaitlist.data.entries.map((entry) => entry.attendeeName),
      ["Next"]
    );

    const paid = await api(
      `/api/bookings/${encodeURIComponent(promotedBooking.reference)}/pay`,
      {
        actorId: "Waitlisted",
        method: "POST",
        body: JSON.stringify({}),
      }
    );
    assert.equal(paid.response.status, 200);
    assert.equal(paid.data.booking.status, "PAID");

    const deniedScan = await api(
      `/api/bookings/${encodeURIComponent(promotedBooking.reference)}/scan`,
      {
        role: "STAFF",
        actorId: "staff_1",
        method: "POST",
        headers: { "x-assigned-events": "evt_unassigned" },
      }
    );
    assert.equal(deniedScan.response.status, 403);

    const successfulScan = await api(
      `/api/bookings/${encodeURIComponent(promotedBooking.reference)}/scan`,
      {
        role: "STAFF",
        actorId: "staff_1",
        method: "POST",
        headers: { "x-assigned-events": event.id },
      }
    );
    assert.equal(successfulScan.response.status, 200);
    assert.equal(successfulScan.data.scanned, true);

    const partialRefund = await api(
      `/api/bookings/${encodeURIComponent(promotedBooking.reference)}/refund`,
      {
        role: "OPERATOR",
        actorId: "operator_1",
        method: "POST",
        body: JSON.stringify({ amountCents: 500 }),
      }
    );
    assert.equal(partialRefund.response.status, 200);
    assert.equal(partialRefund.data.refundCents, 500);

    const refund = await api(
      `/api/bookings/${encodeURIComponent(promotedBooking.reference)}/refund`,
      {
        role: "OPERATOR",
        actorId: "operator_1",
        method: "POST",
        body: JSON.stringify({}),
      }
    );
    assert.equal(refund.response.status, 200);
    assert.equal(refund.data.refundCents, 750);
    const revenue = await api("/api/revenue", {
      role: "OPERATOR",
      actorId: "operator_1",
    });
    assert.deepEqual(revenue.data, {
      grossCents: 1250,
      refundedCents: 1250,
      netCents: 0,
    });
    const audit = await api("/api/audit", {
      role: "OPERATOR",
      actorId: "operator_1",
    });
    const auditActions = audit.data.events.map((entry) => entry.action);
    assert.ok(auditActions.includes("HOLD_EXPIRED"));
    assert.ok(auditActions.includes("WAITLIST_PROMOTED"));
    assert.ok(auditActions.includes("TICKET_SCANNED"));
    assert.ok(auditActions.includes("BOOKING_REFUNDED"));

    await api("/api/admin/flush", { role: "OPERATOR", actorId: "operator_1", method: "POST" });
    await stopServer();
    await startServer();

    const recoveredEvent = await api(`/api/events/${event.id}`);
    assert.equal(recoveredEvent.response.status, 200);
    assert.equal(recoveredEvent.data.event.id, event.id);
    const recoveredTiers = await api(`/api/events/${event.id}/tiers`);
    assert.equal(recoveredTiers.data.tiers[0].id, tier.id);
    const recoveredExpiredHold = await api(
      `/api/bookings/${encodeURIComponent(staleHold.reference)}`,
      { role: "OPERATOR", actorId: "operator_1" }
    );
    assert.equal(recoveredExpiredHold.data.booking.status, "EXPIRED");
    const recoveredBooking = await api(
      `/api/bookings/${encodeURIComponent(promotedBooking.reference)}`,
      { role: "OPERATOR", actorId: "operator_1" }
    );
    assert.equal(recoveredBooking.response.status, 200);
    assert.equal(recoveredBooking.data.booking.status, "REFUNDED");
    const recoveredRevenue = await api("/api/revenue", {
      role: "OPERATOR",
      actorId: "operator_1",
    });
    assert.equal(recoveredRevenue.data.netCents, 0);
    const recoveredWaitlist = await api(`/api/events/${event.id}/waitlist`);
    assert.deepEqual(
      recoveredWaitlist.data.entries.map((entry) => entry.attendeeName),
      ["Next"]
    );
  });
});
