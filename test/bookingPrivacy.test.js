import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createAppServer } from "../src/server/createAppServer.js";

describe("Attendee booking privacy", () => {
  let server;
  let baseUrl;

  async function api(endpoint, {
    role,
    actorId,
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

  afterEach(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
      server = null;
    }
  });

  it("allows attendees to view their own booking but not another attendee's", async () => {
    server = await createAppServer({ allowRoleHeaders: true });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const createdEvent = await api("/api/events", {
      role: "ORGANIZER",
      actorId: "organizer_1",
      method: "POST",
      body: JSON.stringify({
        title: "Private Booking Event",
        city: "Lagos",
        startsAt: "2030-01-01T10:00:00.000Z",
      }),
    });
    const { event } = createdEvent.data;
    const createdTier = await api(`/api/events/${event.id}/tiers`, {
      role: "ORGANIZER",
      actorId: "organizer_1",
      method: "POST",
      body: JSON.stringify({
        name: "General",
        priceCents: 1000,
        capacity: 2,
      }),
    });
    await api(`/api/events/${event.id}/publish`, {
      role: "ORGANIZER",
      actorId: "organizer_1",
      method: "PATCH",
    });
    const createdBooking = await api("/api/bookings", {
      role: "ATTENDEE",
      actorId: "attendee_one",
      method: "POST",
      body: JSON.stringify({
        eventId: event.id,
        tierId: createdTier.data.tier.id,
        attendeeName: "Attendee One",
        quantity: 1,
      }),
    });
    const anotherBooking = await api("/api/bookings", {
      role: "ATTENDEE",
      actorId: "attendee_two",
      method: "POST",
      body: JSON.stringify({
        eventId: event.id,
        tierId: createdTier.data.tier.id,
        attendeeName: "Attendee Two",
        quantity: 1,
      }),
    });
    const bookingUrl = `/api/bookings/${encodeURIComponent(createdBooking.data.booking.reference)}`;

    const ownerLookup = await api(bookingUrl, {
      role: "ATTENDEE",
      actorId: "attendee_one",
    });
    assert.equal(ownerLookup.response.status, 200);
    assert.equal(ownerLookup.data.booking.attendeeName, "Attendee One");

    const otherAttendeeLookup = await api(bookingUrl, {
      role: "ATTENDEE",
      actorId: "attendee_two",
    });
    assert.equal(otherAttendeeLookup.response.status, 403);
    assert.equal(otherAttendeeLookup.data.error, "FORBIDDEN");

    const ownerTicketList = await api("/api/bookings", {
      role: "ATTENDEE",
      actorId: "attendee_one",
    });
    assert.equal(ownerTicketList.response.status, 200);
    assert.deepEqual(
      ownerTicketList.data.bookings.map((booking) => booking.reference),
      [createdBooking.data.booking.reference]
    );

    const anotherTicketList = await api("/api/bookings", {
      role: "ATTENDEE",
      actorId: "attendee_two",
    });
    assert.deepEqual(
      anotherTicketList.data.bookings.map((booking) => booking.reference),
      [anotherBooking.data.booking.reference]
    );

    const ownerEventBookings = await api(`/api/events/${event.id}/bookings`, {
      role: "ORGANIZER",
      actorId: "organizer_1",
    });
    assert.equal(ownerEventBookings.response.status, 200);
    assert.equal(ownerEventBookings.data.bookings.length, 2);

    const otherOrganizerBookings = await api(`/api/events/${event.id}/bookings`, {
      role: "ORGANIZER",
      actorId: "organizer_2",
    });
    assert.equal(otherOrganizerBookings.response.status, 403);

    const staffEventBookings = await api(`/api/events/${event.id}/bookings`, {
      role: "STAFF",
      actorId: "staff_1",
    });
    assert.equal(staffEventBookings.response.status, 403);
  });
});
