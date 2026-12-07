import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import { createAppServer } from "../src/server/createAppServer.js";

describe("Build 7: Waitlist Promotion, Refunds & Event Summary", () => {
  let server;
  let baseUrl;

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("promotes waitlisted attendee after cancellation, processes refunds, and reports summary", async () => {
    server = await createAppServer({ allowRoleHeaders: true });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;

    const orgHeaders = {
      "Content-Type": "application/json",
      "x-role": "ORGANIZER",
      "x-actor-id": "org_1",
    };
    const attHeaders = {
      "Content-Type": "application/json",
      "x-role": "ATTENDEE",
      "x-actor-id": "ada",
    };

    const evRes = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: orgHeaders,
      body: JSON.stringify({
        title: "Queueing Symposium",
        city: "Lagos",
        venue: "Lagos",
        startsAt: "2030-01-01T10:00:00.000Z",
      }),
    });
    assert.equal(evRes.status, 201);
    const { event } = await evRes.json();

    const publishRes = await fetch(
      `${baseUrl}/api/events/${event.id}/publish`,
      { method: "PATCH", headers: orgHeaders }
    );
    assert.equal(publishRes.status, 200);

    const tierRes = await fetch(`${baseUrl}/api/events/${event.id}/tiers`, {
      method: "POST",
      headers: orgHeaders,
      body: JSON.stringify({ name: "Standard", priceCents: 200000, capacity: 2 }),
    });
    assert.equal(tierRes.status, 201);
    const { tier } = await tierRes.json();

    const b1Res = await fetch(`${baseUrl}/api/bookings`, {
      method: "POST",
      headers: attHeaders,
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "ada",
        quantity: 2,
      }),
    });
    assert.equal(b1Res.status, 201);
    const { booking: b1 } = await b1Res.json();

    const payRes = await fetch(
      `${baseUrl}/api/bookings/${encodeURIComponent(b1.reference)}/pay`,
      { method: "POST", headers: attHeaders, body: JSON.stringify({}) }
    );
    assert.equal(payRes.status, 200);

    const wlRes = await fetch(`${baseUrl}/api/events/${event.id}/waitlist`, {
      method: "POST",
      headers: attHeaders,
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "tunde",
        quantity: 2,
      }),
    });
    assert.equal(wlRes.status, 201);

    const cancelRes = await fetch(
      `${baseUrl}/api/bookings/${encodeURIComponent(b1.reference)}/cancel`,
      { method: "POST", headers: attHeaders }
    );
    assert.equal(cancelRes.status, 200);
    const cancelData = await cancelRes.json();
    assert.equal(cancelData.booking.status, "REFUNDED");
    assert.equal(cancelData.refundCents, 400000);
    assert.equal(cancelData.promotions[0].entry.attendeeName, "tunde");
    assert.equal(cancelData.promotions[0].booking.quantity, 2);

    const summaryRes = await fetch(
      `${baseUrl}/api/events/${event.id}/summary`,
      { headers: orgHeaders }
    );
    assert.equal(summaryRes.status, 200);
    const { summary } = await summaryRes.json();
    assert.equal(summary.grossCents, 400000);
    assert.equal(summary.refundedCents, 400000);
    assert.equal(summary.netCents, 0);

    const manualEventResponse = await fetch(`${baseUrl}/api/events`, {
      method: "POST",
      headers: orgHeaders,
      body: JSON.stringify({
        title: "Manual Promotion Check",
        city: "Lagos",
        venue: "Lagos",
        startsAt: "2030-01-02T10:00:00.000Z",
      }),
    });
    const { event: manualEvent } = await manualEventResponse.json();
    const manualPublishResponse = await fetch(
      `${baseUrl}/api/events/${manualEvent.id}/publish`,
      { method: "PATCH", headers: orgHeaders }
    );
    assert.equal(manualPublishResponse.status, 200);
    const manualTierResponse = await fetch(
      `${baseUrl}/api/events/${manualEvent.id}/tiers`,
      {
        method: "POST",
        headers: orgHeaders,
        body: JSON.stringify({
          name: "Standard",
          priceCents: 500,
          capacity: 1,
        }),
      }
    );
    const { tier: manualTier } = await manualTierResponse.json();
    const manualWaitlistResponse = await fetch(
      `${baseUrl}/api/events/${manualEvent.id}/waitlist`,
      {
        method: "POST",
        headers: attHeaders,
        body: JSON.stringify({
          tierId: manualTier.id,
          attendeeName: "manual attendee",
          quantity: 1,
        }),
      }
    );
    assert.equal(manualWaitlistResponse.status, 201);
    const manualPromotionResponse = await fetch(
      `${baseUrl}/api/events/${manualEvent.id}/waitlist/promote`,
      {
        method: "POST",
        headers: orgHeaders,
        body: JSON.stringify({}),
      }
    );
    assert.equal(manualPromotionResponse.status, 201);
    const manualPromotion = await manualPromotionResponse.json();
    assert.equal(
      manualPromotion.promotedEntry.attendeeName,
      "manual attendee"
    );
    assert.equal(manualPromotion.booking.status, "HELD");
  });
});