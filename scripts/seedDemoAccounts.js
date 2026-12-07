import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { createAuthService } from "../src/application/authService.js";
import { ErrorCodes } from "../src/domain/errors.js";
import { createFileAuthRepository } from "../src/infrastructure/fileAuthRepository.js";
import { createFileRepository } from "../src/infrastructure/fileRepository.js";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_FILE = path.resolve(scriptDirectory, "../data/store.json");
const DEFAULT_AUTH_FILE = path.resolve(scriptDirectory, "../data/auth.json");
const OPERATOR = {
  name: "Demo Operator",
  email: "operatordemo@example.test",
  password: "Operator-Demo-2026!K2",
};
const DEMO_USERS = [
  {
    role: "ATTENDEE",
    name: "Demo Attendee",
    email: "attendeedemo@example.test",
    password: "Attendee-Demo-2026!N7",
  },
  {
    role: "ORGANIZER",
    name: "Demo Organizer",
    organizationName: "EventPulse Demo Events",
    email: "organizerdemo@example.test",
    password: "Organizer-Demo-2026!R4",
  },
  {
    role: "STAFF",
    name: "Demo Staff",
    email: "staffdemo@example.test",
    password: "Staff-Demo-2026!T9",
  },
];

async function loginAndDiscardSession(authService, credentials, role) {
  const session = await authService.login({
    email: credentials.email,
    password: credentials.password,
    expectedRole: role,
  });
  await authService.logout(session.token);
  return session.user;
}

async function ensureOperator(authRepository, authService) {
  let existing = authRepository.findUserByEmail(OPERATOR.email);
  if (!existing) {
    const legacyOperator = authRepository
      .listUsers()
      .find(
        (user) =>
          user.role === "OPERATOR" &&
          (user.email === "operator.demo@example.test" ||
            user.email === "operator@example.test")
      );
    if (legacyOperator) {
      await authRepository.updateUser(legacyOperator.id, {
        email: OPERATOR.email,
      });
      existing = authRepository.findUserById(legacyOperator.id);
    }
  }

  if (existing) {
    if (existing.role !== "OPERATOR" || existing.accountStatus === "PENDING") {
      throw new Error(
        `The demo Operator email is already used by a non-Operator account: ${OPERATOR.email}`
      );
    }
    return loginAndDiscardSession(authService, OPERATOR, "OPERATOR");
  }

  if (authRepository.listUsers().some((user) => user.role === "OPERATOR")) {
    throw new Error(
      "An Operator already exists. Use a separate local AUTH_DATA_FILE to seed the demo Operator account."
    );
  }

  await authService.bootstrapOperator(OPERATOR.email, OPERATOR.password);
  return loginAndDiscardSession(authService, OPERATOR, "OPERATOR");
}

async function ensureDemoUser(
  account,
  { authRepository, authService, operatorActor, assignedEventIds }
) {
  let existing = authRepository.findUserByEmail(account.email);
  if (!existing) {
    const legacyEmail = account.email.replace("demo@", ".demo@");
    const simpleEmail = account.email.replace("demo@", "@");
    const legacy =
      authRepository.findUserByEmail(legacyEmail) ||
      authRepository.findUserByEmail(simpleEmail);
    if (legacy) {
      await authRepository.updateUser(legacy.id, { email: account.email });
      existing = authRepository.findUserById(legacy.id);
    }
  }
  if (!existing) {
    const registration = await authService.register({
      name: account.name,
      email: account.email,
      password: account.password,
      requestedRole: account.role,
      ...(account.organizationName
        ? { organizationName: account.organizationName }
        : {}),
    });

    if (account.role === "ATTENDEE") {
      await authService.logout(registration.token);
      return registration.user;
    }

    return authService.updateUserRole(
      registration.user.id,
      { role: account.role, assignedEventIds },
      operatorActor
    );
  }

  const isPendingRequest =
    existing.accountStatus === "PENDING" &&
    existing.requestedRole === account.role;
  const isActiveAccount =
    existing.accountStatus !== "PENDING" && existing.role === account.role;
  if (!isPendingRequest && !isActiveAccount) {
    throw new Error(
      `The demo account email is already used by a different account: ${account.email}`
    );
  }

  if (isPendingRequest) {
    try {
      await authService.login({
        email: account.email,
        password: account.password,
        expectedRole: account.role,
      });
      throw new Error(
        `Expected ${account.email} to remain pending before demo approval.`
      );
    } catch (error) {
      if (error.code !== ErrorCodes.FORBIDDEN) throw error;
    }
    return authService.updateUserRole(
      existing.id,
      { role: account.role, assignedEventIds },
      operatorActor
    );
  }

  await loginAndDiscardSession(authService, account, account.role);
  if (
    account.role === "STAFF" &&
    (existing.assignedEventIds ?? []).join(",") !== assignedEventIds.join(",")
  ) {
    return authService.updateUserRole(
      existing.id,
      { role: account.role, assignedEventIds },
      operatorActor
    );
  }
  const publicUser = authService
    .listUsers(operatorActor)
    .find((user) => user.id === existing.id);
  if (!publicUser) {
    throw new Error(`Could not reload demo account: ${account.email}`);
  }
  return publicUser;
}

export async function seedDemoAccounts({
  dataFile = process.env.DATA_FILE ?? DEFAULT_DATA_FILE,
  authFile = process.env.AUTH_DATA_FILE ?? DEFAULT_AUTH_FILE,
  allowDemoAccounts = process.env.ALLOW_DEMO_ACCOUNTS === "true",
  nodeEnv = process.env.NODE_ENV,
} = {}) {
  if (nodeEnv === "production" || !allowDemoAccounts) {
    throw new Error(
      "Demo account seeding is local-only. Set ALLOW_DEMO_ACCOUNTS=true and do not run it in production."
    );
  }

  const eventRepository = createFileRepository({ filePath: dataFile });
  await eventRepository.load();
  const events = eventRepository.listEvents();
  if (events.length === 0) {
    throw new Error("No events found. Run npm run seed:demo before seeding accounts.");
  }
  const assignedEvent = events.find((event) => event.published) ?? events[0];
  const assignedEventIds = [assignedEvent.id];

  const authRepository = createFileAuthRepository({ filePath: authFile });
  await authRepository.load();
  const authService = createAuthService({ repository: authRepository });
  const operator = await ensureOperator(authRepository, authService);
  const operatorActor = { role: "OPERATOR", actorId: operator.id };

  const users = [];
  for (const account of DEMO_USERS) {
    users.push(
      await ensureDemoUser(account, {
        authRepository,
        authService,
        operatorActor,
        assignedEventIds,
      })
    );
  }

  return {
    operator,
    users,
    assignedEvent: { id: assignedEvent.id, title: assignedEvent.title },
    credentials: [
      { role: "OPERATOR", email: OPERATOR.email, password: OPERATOR.password },
      ...DEMO_USERS.map(({ role, email, password }) => ({
        role,
        email,
        password,
      })),
    ],
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await seedDemoAccounts();
    console.log("Local demo accounts are ready:");
    for (const credential of result.credentials) {
      console.log(
        `${credential.role}: ${credential.email} / ${credential.password}`
      );
    }
    console.log(`Staff is assigned to: ${result.assignedEvent.title}`);
    console.log(`Restart the API server to load ${process.env.AUTH_DATA_FILE ?? DEFAULT_AUTH_FILE}.`);
  } catch (error) {
    console.error(`Could not seed demo accounts: ${error.message}`);
    process.exitCode = 1;
  }
}
