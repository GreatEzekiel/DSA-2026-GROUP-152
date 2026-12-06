import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createAppServer } from "../src/server/createAppServer.js";

describe("Attendee cancellation and refunds", () => {
  let server;
  let baseUrl;
  let now = Date.parse("2030-01-01T23:59:59.999Z");

  async function startServer() {
    server = await createAppServer({
      allowRoleHeaders: true,
      clock: () => now,
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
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

  async function createBooking(title, { pay = true } = {}) {
    const eventResult = await api("/api/events", {
      role: "ORGANIZER",
      actorId: "organizer_1",
      method: "POST",
      body: JSON.stringify({
        title,
        city: "Lagos",
        startsAt: "2030-01-02T10:00:00.000Z",
      }),
    });
    const { event } = eventResult.data;

    const tierResult = await api(`/api/events/${event.id}/tiers`, {
      role: "ORGANIZER",
      actorId: "organizer_1",
      method: "POST",
      body: JSON.stringify({
        name: "General",
        priceCents: 1250,
        capacity: 1,
      }),
    });
    const { tier } = tierResult.data;
    await api(`/api/events/${event.id}/publish`, {
      role: "ORGANIZER",
      actorId: "organizer_1",
      method: "PATCH",
    });
    const bookingResult = await api("/api/bookings", {
      method: "POST",
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "attendee_1",
        quantity: 1,
      }),
    });

    if (pay) {
      await api(
        `/api/bookings/${encodeURIComponent(bookingResult.data.booking.reference)}/pay`,
        { method: "POST", body: JSON.stringify({}) }
      );
    }

    return { event, tier, booking: bookingResult.data.booking };
  }

  afterEach(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
      server = null;
    }
    now = Date.parse("2030-01-01T23:59:59.999Z");
  });

  it("cancels before event day and refunds the remaining paid balance", async () => {
    await startServer();
    const { event, tier, booking } = await createBooking("Refundable event");
    const partialRefund = await api(
      `/api/bookings/${encodeURIComponent(booking.reference)}/refund`,
      {
        role: "OPERATOR",
        actorId: "operator_1",
        method: "POST",
        body: JSON.stringify({ amountCents: 500 }),
      }
    );
    assert.equal(partialRefund.response.status, 200);

    const cancellation = await api(
      `/api/bookings/${encodeURIComponent(booking.reference)}/cancel`,
      { method: "POST", body: JSON.stringify({}) }
    );
    assert.equal(cancellation.response.status, 200);
    assert.equal(cancellation.data.refundCents, 750);
    assert.equal(cancellation.data.booking.status, "REFUNDED");
    assert.equal(cancellation.data.booking.refundedCents, 1250);

    const tiers = await api(`/api/events/${event.id}/tiers`);
    assert.equal(tiers.data.tiers[0].availableSeats, tier.capacity);
    const revenue = await api("/api/revenue", {
      role: "OPERATOR",
      actorId: "operator_1",
    });
    assert.deepEqual(revenue.data, {
      grossCents: 1250,
      refundedCents: 1250,
      netCents: 0,
    });
  });

  it("rejects cancellation once the event's UTC calendar date begins", async () => {
    await startServer();
    const { event, tier, booking } = await createBooking("Event day cutoff");
    now = Date.parse("2030-01-02T00:00:00.000Z");

    const cancellation = await api(
      `/api/bookings/${encodeURIComponent(booking.reference)}/cancel`,
      { method: "POST", body: JSON.stringify({}) }
    );
    assert.equal(cancellation.response.status, 409);
    assert.equal(cancellation.data.error, "INVALID_TRANSITION");

    const bookingState = await api(
      `/api/bookings/${encodeURIComponent(booking.reference)}`
    );
    assert.equal(bookingState.data.booking.status, "PAID");
    const tiers = await api(`/api/events/${event.id}/tiers`);
    assert.equal(tiers.data.tiers[0].availableSeats, 0);
    assert.equal(tiers.data.tiers[0].capacity, tier.capacity);
  });

  it("cancels an unpaid hold without issuing a refund", async () => {
    await startServer();
    const { booking } = await createBooking("Unpaid hold", { pay: false });

    const cancellation = await api(
      `/api/bookings/${encodeURIComponent(booking.reference)}/cancel`,
      { method: "POST", body: JSON.stringify({}) }
    );
    assert.equal(cancellation.response.status, 200);
    assert.equal(cancellation.data.refundCents, 0);
    assert.equal(cancellation.data.booking.status, "CANCELLED");
  });
});
