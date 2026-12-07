import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createAppServer } from "../src/server/createAppServer.js";

describe("Local authentication and sessions", () => {
  const tempDirs = [];
  let server;
  let sockets = new Set();
  let baseUrl;
  let authFile;

  async function startServer(options = {}) {
    server = await createAppServer({ authFile, ...options });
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

  it("registers Attendees, persists secure sessions, and ignores spoofed role headers", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "ticketing-auth-"));
    tempDirs.push(tempDir);
    authFile = path.join(tempDir, "auth.json");
    await startServer();

    const spoofedCreate = await api("/api/events", {
      method: "POST",
      headers: { "x-role": "OPERATOR", "x-actor-id": "forged" },
      body: JSON.stringify({
        title: "Not Authorized",
        city: "Lagos",
        startsAt: "2030-10-12T10:00:00.000Z",
      }),
    });
    assert.equal(spoofedCreate.response.status, 401);

    const weakPassword = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Weak Password",
        email: "weak@example.test",
        password: "too short",
      }),
    });
    assert.equal(weakPassword.response.status, 400);

    const registration = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Ada Lovelace",
        email: "ADA@example.test",
        password: "correct horse battery",
      }),
    });
    assert.equal(registration.response.status, 201);
    assert.equal(registration.data.user.role, "ATTENDEE");
    assert.equal(registration.data.user.email, "ada@example.test");
    assert.equal("passwordHash" in registration.data.user, false);
    assert.match(registration.setCookie, /HttpOnly/);
    assert.match(registration.setCookie, /SameSite=Strict/);
    const attendeeCookie = registration.setCookie.split(";")[0];

    for (const expectedRole of ["ORGANIZER", "STAFF", "OPERATOR"]) {
      const wrongPortalLogin = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: "ada@example.test",
          password: "correct horse battery",
          expectedRole,
        }),
      });
      assert.equal(wrongPortalLogin.response.status, 401);
      assert.equal(wrongPortalLogin.setCookie, null);
      assert.match(wrongPortalLogin.data.message, /different EventPulse portal/);
    }

    const forbiddenCreate = await api("/api/events", {
      cookie: attendeeCookie,
      method: "POST",
      headers: { "x-role": "OPERATOR" },
      body: JSON.stringify({
        title: "Still Not Authorized",
        city: "Lagos",
        startsAt: "2030-10-12T10:00:00.000Z",
      }),
    });
    assert.equal(forbiddenCreate.response.status, 403);
    const forbiddenUsers = await api("/api/auth/users", {
      cookie: attendeeCookie,
      headers: { "x-role": "OPERATOR" },
    });
    assert.equal(forbiddenUsers.response.status, 403);

    const persistedAuth = JSON.parse(await fs.readFile(authFile, "utf8"));
    assert.equal(persistedAuth.users.length, 1);
    assert.equal(
      persistedAuth.users[0].passwordHash.includes("correct horse battery"),
      false
    );
    assert.equal(persistedAuth.sessions.length, 1);

    await stopServer();
    await startServer();
    const restoredSession = await api("/api/auth/session", {
      cookie: attendeeCookie,
    });
    assert.equal(restoredSession.data.authenticated, true);
    assert.equal(restoredSession.data.user.id, registration.data.user.id);

    const logout = await api("/api/auth/logout", {
      cookie: attendeeCookie,
      method: "POST",
    });
    assert.equal(logout.data.loggedOut, true);
    const revokedSession = await api("/api/auth/session", {
      cookie: attendeeCookie,
    });
    assert.equal(revokedSession.data.authenticated, false);

    const wrongPassword = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "ada@example.test",
        password: "not the password",
      }),
    });
    assert.equal(wrongPassword.response.status, 401);
    await stopServer();
  });

  it("bootstraps an Operator and lets that Operator grant roles without allowing self-lockout", async () => {
    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "ticketing-admin-auth-")
    );
    tempDirs.push(tempDir);
    authFile = path.join(tempDir, "auth.json");
    await startServer({
      bootstrapAdminEmail: "operator@example.test",
      bootstrapAdminPassword: "a secure operator password",
    });

    const attendee = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Organizer Candidate",
        email: "organizer@example.test",
        password: "a secure attendee password",
      }),
    });
    assert.equal(attendee.response.status, 201);
    const operatorLogin = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "operator@example.test",
        password: "a secure operator password",
        expectedRole: "OPERATOR",
      }),
    });
    assert.equal(operatorLogin.response.status, 200);
    const operatorCookie = operatorLogin.setCookie.split(";")[0];

    const operatorOnStaffPortal = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "operator@example.test",
        password: "a secure operator password",
        expectedRole: "STAFF",
      }),
    });
    assert.equal(operatorOnStaffPortal.response.status, 401);
    assert.equal(operatorOnStaffPortal.setCookie, null);
    assert.match(operatorOnStaffPortal.data.message, /different EventPulse portal/);

    const roleAssignment = await api(
      `/api/auth/users/${attendee.data.user.id}/role`,
      {
        cookie: operatorCookie,
        method: "PATCH",
        body: JSON.stringify({ role: "ORGANIZER" }),
      }
    );
    assert.equal(roleAssignment.response.status, 200);
    assert.equal(roleAssignment.data.user.role, "ORGANIZER");

    const selfDemotion = await api(
      `/api/auth/users/${operatorLogin.data.user.id}/role`,
      {
        cookie: operatorCookie,
        method: "PATCH",
        body: JSON.stringify({ role: "ATTENDEE" }),
      }
    );
    assert.equal(selfDemotion.response.status, 409);

    const organizerLogin = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "organizer@example.test",
        password: "a secure attendee password",
        expectedRole: "ORGANIZER",
      }),
    });
    const organizerOnStaffPortal = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "organizer@example.test",
        password: "a secure attendee password",
        expectedRole: "STAFF",
      }),
    });
    assert.equal(organizerOnStaffPortal.response.status, 401);
    assert.equal(organizerOnStaffPortal.setCookie, null);
    assert.match(organizerOnStaffPortal.data.message, /different EventPulse portal/);
    assert.equal(organizerLogin.data.user.role, "ORGANIZER");
    const users = await api("/api/auth/users", {
      cookie: organizerLogin.setCookie.split(";")[0],
    });
    assert.equal(users.response.status, 403);
    await stopServer();
  });

  it("keeps Organizer and Staff registrations pending until Operator approval", async () => {
    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "ticketing-role-requests-")
    );
    tempDirs.push(tempDir);
    authFile = path.join(tempDir, "auth.json");
    await startServer({
      bootstrapAdminEmail: "operator@example.test",
      bootstrapAdminPassword: "a secure operator password",
    });

    const publicOperatorRequest = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Public Operator",
        email: "public-operator@example.test",
        password: "a secure operator password",
        requestedRole: "OPERATOR",
      }),
    });
    assert.equal(publicOperatorRequest.response.status, 400);

    const organizerWithoutOrganization = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Organizer Contact",
        email: "missing-organization@example.test",
        password: "a secure organizer password",
        requestedRole: "ORGANIZER",
      }),
    });
    assert.equal(organizerWithoutOrganization.response.status, 400);

    const organizer = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Organizer Contact",
        email: "pending-organizer@example.test",
        password: "a secure organizer password",
        requestedRole: "ORGANIZER",
        organizationName: "Lagos Arts Collective",
      }),
    });
    assert.equal(organizer.response.status, 202);
    assert.equal(organizer.setCookie, null);
    assert.equal(organizer.data.pending, true);
    assert.equal(organizer.data.user.accountStatus, "PENDING");
    assert.equal(organizer.data.user.requestedRole, "ORGANIZER");
    assert.equal(organizer.data.user.organizationName, "Lagos Arts Collective");

    const staff = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Door Staff",
        email: "pending-staff@example.test",
        password: "a secure staff password",
        requestedRole: "STAFF",
      }),
    });
    assert.equal(staff.response.status, 202);
    assert.equal(staff.data.user.requestedRole, "STAFF");

    const unapprovedLogin = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "pending-organizer@example.test",
        password: "a secure organizer password",
        expectedRole: "ORGANIZER",
      }),
    });
    assert.equal(unapprovedLogin.response.status, 403);
    assert.equal(unapprovedLogin.setCookie, null);
    assert.match(unapprovedLogin.data.message, /awaiting Platform Operator approval/);

    const operatorLogin = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "operator@example.test",
        password: "a secure operator password",
        expectedRole: "OPERATOR",
      }),
    });
    const operatorCookie = operatorLogin.setCookie.split(";")[0];

    const organizerApproval = await api(
      `/api/auth/users/${organizer.data.user.id}/role`,
      {
        cookie: operatorCookie,
        method: "PATCH",
        body: JSON.stringify({ role: "ORGANIZER" }),
      }
    );
    assert.equal(organizerApproval.response.status, 200);
    assert.equal(organizerApproval.data.user.accountStatus, "ACTIVE");
    assert.equal(organizerApproval.data.user.requestedRole, null);

    const staffWithoutAssignment = await api(
      `/api/auth/users/${staff.data.user.id}/role`,
      {
        cookie: operatorCookie,
        method: "PATCH",
        body: JSON.stringify({ role: "STAFF" }),
      }
    );
    assert.equal(staffWithoutAssignment.response.status, 400);

    const staffApproval = await api(
      `/api/auth/users/${staff.data.user.id}/role`,
      {
        cookie: operatorCookie,
        method: "PATCH",
        body: JSON.stringify({
          role: "STAFF",
          assignedEventIds: ["event_assigned_for_staff"],
        }),
      }
    );
    assert.equal(staffApproval.response.status, 200);
    assert.deepEqual(
      staffApproval.data.user.assignedEventIds,
      ["event_assigned_for_staff"]
    );
    const staffLogin = await api("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "pending-staff@example.test",
        password: "a secure staff password",
        expectedRole: "STAFF",
      }),
    });
    assert.equal(staffLogin.response.status, 200);
    assert.equal(staffLogin.data.user.role, "STAFF");

    const persistedAuth = JSON.parse(await fs.readFile(authFile, "utf8"));
    assert.equal(
      persistedAuth.users.find((user) => user.id === organizer.data.user.id)
        .organizationName,
      "Lagos Arts Collective"
    );
    await stopServer();
  });

  it("does not promote a pre-existing account with a different bootstrap password", async () => {
    const tempDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "ticketing-bootstrap-collision-")
    );
    tempDirs.push(tempDir);
    authFile = path.join(tempDir, "auth.json");
    await startServer();

    const registration = await api("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({
        name: "Pre-existing User",
        email: "operator@example.test",
        password: "a different account password",
      }),
    });
    assert.equal(registration.response.status, 201);
    await stopServer();

    await assert.rejects(
      createAppServer({
        authFile,
        bootstrapAdminEmail: "operator@example.test",
        bootstrapAdminPassword: "bootstrap operator password",
      }),
      /different password/
    );
  });
});
