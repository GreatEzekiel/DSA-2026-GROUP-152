import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Roles } from "../src/application/accessControl.js";
import { createTicketingService } from "../src/application/ticketingService.js";
import { createAppServer } from "../src/server/createAppServer.js";
import { seedDemoAccounts } from "../scripts/seedDemoAccounts.js";
import { createFileRepository } from "../src/infrastructure/fileRepository.js";

describe("Local demo accounts", () => {
  const tempDirs = [];
  let server;
  let sockets = new Set();
  let baseUrl;

  async function startServer(options) {
    server = await createAppServer(options);
    sockets = new Set();
    server.on("connection", (socket) => {
      sockets.add(socket);
      socket.on("close", () => sockets.delete(socket));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  }

  async function stopServer() {
    if (!server) return;
    const serverToClose = server;
    const closing = new Promise((resolve, reject) => {
      serverToClose.close((error) => (error ? reject(error) : resolve()));
    });
    serverToClose.closeAllConnections();
    for (const socket of sockets) socket.destroy();
    await closing;
    server = null;
    sockets.clear();
  }

  async function api(endpoint, { cookie, ...options } = {}) {
    const response = await fetch(`${baseUrl}${endpoint}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
        ...options.headers,
      },
    });
    return {
      response,
      data: await response.json(),
      setCookie: response.headers.get("set-cookie"),
    };
  }

  after(async () => {
    await stopServer();
    for (const tempDir of tempDirs) {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  });

  it("creates distinct local logins that work for each role", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "eventpulse-demo-"));
    tempDirs.push(tempDir);
    const dataFile = path.join(tempDir, "store.json");
    const authFile = path.join(tempDir, "auth.json");
    const repository = createFileRepository({ filePath: dataFile });
    await repository.load();
    const service = createTicketingService({ repository });
    const event = await service.createEvent(
      {
        title: "Local Demo Check-in",
        city: "Lagos",
        startsAt: "2031-06-15T10:00:00.000Z",
        published: true,
      },
      { actor: { role: Roles.OPERATOR, actorId: "demo-fixture" } }
    );
    const tier = await service.addTier(
      {
        eventId: event.id,
        name: "General",
        priceCents: 5000,
        capacity: 5,
      },
      { actor: { role: Roles.OPERATOR, actorId: "demo-fixture" } }
    );

    await assert.rejects(
      seedDemoAccounts({
        dataFile,
        authFile,
        allowDemoAccounts: true,
        nodeEnv: "production",
      }),
      /local-only/
    );
    await assert.rejects(
      seedDemoAccounts({
        dataFile,
        authFile,
        allowDemoAccounts: false,
        nodeEnv: "test",
      }),
      /local-only/
    );

    const seeded = await seedDemoAccounts({
      dataFile,
      authFile,
      allowDemoAccounts: true,
      nodeEnv: "test",
    });
    assert.equal(seeded.credentials.length, 4);
    assert.equal(seeded.assignedEvent.id, event.id);
    assert.equal(
      seeded.users.find((user) => user.role === Roles.ORGANIZER).organizationName,
      "EventPulse Demo Events"
    );
    assert.deepEqual(
      seeded.users.find((user) => user.role === Roles.STAFF).assignedEventIds,
      [event.id]
    );

    const repeatedSeed = await seedDemoAccounts({
      dataFile,
      authFile,
      allowDemoAccounts: true,
      nodeEnv: "test",
    });
    assert.equal(repeatedSeed.credentials.length, 4);

    await startServer({ dataFile, authFile });
    const credentials = Object.fromEntries(
      seeded.credentials.map((item) => [item.role, item])
    );
    const cookies = {};
    for (const role of Object.values(Roles)) {
      const login = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: credentials[role].email,
          password: credentials[role].password,
          expectedRole: role,
        }),
      });
      assert.equal(login.response.status, 200);
      assert.equal(login.data.user.role, role);
      cookies[role] = login.setCookie.split(";")[0];
    }

    const booking = await api("/api/bookings", {
      cookie: cookies.ATTENDEE,
      method: "POST",
      headers: { "Idempotency-Key": "demo-attendee-booking" },
      body: JSON.stringify({
        eventId: event.id,
        tierId: tier.id,
        attendeeName: "Demo Attendee",
        quantity: 1,
      }),
    });
    assert.equal(booking.response.status, 201);

    const ownTickets = await api("/api/bookings", {
      cookie: cookies.ATTENDEE,
    });
    assert.deepEqual(
      ownTickets.data.bookings.map((item) => item.reference),
      [booking.data.booking.reference]
    );

    const staffScan = await api(
      `/api/bookings/${booking.data.booking.reference}/scan`,
      { cookie: cookies.STAFF, method: "POST" }
    );
    assert.equal(staffScan.response.status, 200);

    const staffEventCatalog = await api("/api/events", {
      cookie: cookies.STAFF,
    });
    assert.equal(staffEventCatalog.response.status, 403);

    const operatorAccounts = await api("/api/auth/users", {
      cookie: cookies.OPERATOR,
    });
    assert.equal(operatorAccounts.response.status, 200);
    assert.equal(operatorAccounts.data.users.length, 4);
  });
});
