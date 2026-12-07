import { describe, it, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  BookingStatus,
  canTransitionBooking,
  transitionBooking,
} from "../src/application/bookingStateMachine.js";
import { createAppServer } from "../src/server/createAppServer.js";

describe("Build 3: Booking State Machine", () => {
  it("allows valid lifecycle transitions and records timestamps", () => {
    const held = { id: "bkg_1", status: BookingStatus.HELD };
    const paid = transitionBooking(held, BookingStatus.PAID, {
      at: "2026-12-01T10:00:00.000Z",
    });
    assert.equal(paid.status, BookingStatus.PAID);
    assert.equal(paid.paidAt, "2026-12-01T10:00:00.000Z");

    const cancelled = transitionBooking(paid, BookingStatus.CANCELLED, {
      at: "2026-12-01T11:00:00.000Z",
      reason: "Attendee request",
    });
    assert.equal(cancelled.status, BookingStatus.CANCELLED);
    assert.equal(cancelled.cancelReason, "Attendee request");

    const refunded = transitionBooking(cancelled, BookingStatus.REFUNDED, {
      at: "2026-12-01T11:05:00.000Z",
    });
    assert.equal(refunded.status, BookingStatus.REFUNDED);
  });

  it("blocks illegal transitions from terminal or skipped states", () => {
    assert.equal(
      canTransitionBooking(BookingStatus.EXPIRED, BookingStatus.PAID),
      false
    );
    assert.equal(
      canTransitionBooking(BookingStatus.REFUNDED, BookingStatus.CANCELLED),
      false
    );

    assert.throws(
      () =>
        transitionBooking(
          { id: "bkg_2", status: BookingStatus.EXPIRED },
          BookingStatus.PAID
        ),
      (err) => err?.code === "INVALID_TRANSITION"
    );
  });
});

describe("Build 3: HTTP Server (/health & static files)", () => {
  let tempDir;
  let server;
  let baseUrl;

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (tempDir) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("serves /health and static files from publicDir", async () => {
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ticketing-b3-"));
    await fs.writeFile(
      path.join(tempDir, "index.html"),
      "<h1>Hello Static Build 3</h1>",
      "utf8"
    );

    server = await createAppServer({ publicDir: tempDir });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.equal(healthJson.status, "ok");
    assert.equal(healthJson.build, 9);

    const staticRes = await fetch(`${baseUrl}/`);
    assert.equal(staticRes.status, 200);
    const html = await staticRes.text();
    assert.match(html, /Hello Static Build 3/);

    const loginPageRes = await fetch(`${baseUrl}/login`);
    assert.equal(loginPageRes.status, 200);
    assert.match(await loginPageRes.text(), /Hello Static Build 3/);
  });
});