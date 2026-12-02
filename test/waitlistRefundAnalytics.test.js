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
    server = await createAppServer();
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
      body: JSON.stringify({ title: "Queueing Symposium", venue: "Lagos" }),
    });
    assert.equal(evRes.status, 201);
    const { event } = await evRes.json();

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

    const promoteRes = await fetch(
      `${baseUrl}/api/events/${event.id}/waitlist/promote`,
      { method: "POST", headers: orgHeaders, body: JSON.stringify({}) }
    );
    assert.equal(promoteRes.status, 201);
    const promotedData = await promoteRes.json();
    assert.equal(promotedData.promotedEntry.attendeeName, "tunde");
    assert.equal(promotedData.booking.quantity, 2);

    const refundRes = await fetch(
      `${baseUrl}/api/bookings/${encodeURIComponent(b1.reference)}/refund`,
      {
        method: "POST",
        headers: orgHeaders,
        body: JSON.stringify({ reason: "Cancelled by attendee" }),
      }
    );
    assert.equal(refundRes.status, 200);
    const refundData = await refundRes.json();
    assert.equal(refundData.booking.status, "REFUNDED");
    assert.equal(refundData.refundCents, 400000);

    const summaryRes = await fetch(
      `${baseUrl}/api/events/${event.id}/summary`,
      { headers: orgHeaders }
    );
    assert.equal(summaryRes.status, 200);
    const { summary } = await summaryRes.json();
    assert.equal(summary.grossCents, 400000);
    assert.equal(summary.refundedCents, 400000);
    assert.equal(summary.netCents, 0);
  });
});