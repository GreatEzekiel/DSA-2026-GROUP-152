import http from "node:http";
import { Buffer } from "node:buffer";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createInMemoryRepository } from "../infrastructure/inMemoryRepository.js";
import { createFileRepository } from "../infrastructure/fileRepository.js";
import { createFileAuthRepository } from "../infrastructure/fileAuthRepository.js";
import { createTicketingService } from "../application/ticketingService.js";
import { createAuthService } from "../application/authService.js";
import { Roles } from "../application/accessControl.js";
import { DomainError, ErrorCodes } from "../domain/errors.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_PUBLIC_DIR = path.resolve(__dirname, "../../dist");
const DEFAULT_DATA_FILE = path.resolve(__dirname, "../../data/store.json");
const DEFAULT_AUTH_FILE = path.resolve(__dirname, "../../data/auth.json");
const SESSION_COOKIE_NAME = "eventpulse_session";

const MIME_TYPES = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
});

function mapDomainErrorToHttp(err) {
  if (!(err instanceof DomainError)) {
    return {
      status: 500,
      body: { error: "INTERNAL_ERROR", message: "Unexpected server error" },
    };
  }
  switch (err.code) {
    case ErrorCodes.VALIDATION:
      return { status: 400, body: { error: err.code, message: err.message } };
    case ErrorCodes.FORBIDDEN:
      return { status: 403, body: { error: err.code, message: err.message } };
    case ErrorCodes.UNAUTHENTICATED:
      return { status: 401, body: { error: err.code, message: err.message } };
    case ErrorCodes.NOT_FOUND:
      return { status: 404, body: { error: err.code, message: err.message } };
    case ErrorCodes.SOLD_OUT:
    case ErrorCodes.CONFLICT:
    case ErrorCodes.ALREADY_CANCELLED:
    case ErrorCodes.INVALID_TRANSITION:
    case ErrorCodes.IDEMPOTENCY_CONFLICT:
      return { status: 409, body: { error: err.code, message: err.message } };
    case ErrorCodes.RATE_LIMIT:
      return { status: 429, body: { error: err.code, message: err.message } };
    default:
      return { status: 400, body: { error: err.code, message: err.message } };
  }
}

function sendJson(res, statusCode, payload) {
  const raw = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(raw),
  });
  res.end(raw);
}

function extractActorFromRequest(req, sessionUser, allowRoleHeaders) {
  if (sessionUser) {
    return {
      role: sessionUser.role,
      actorId: sessionUser.id,
      assignedEventIds: sessionUser.assignedEventIds ?? [],
    };
  }
  if (!allowRoleHeaders) {
    return {
      role: Roles.ATTENDEE,
      actorId: "anonymous",
      assignedEventIds: [],
    };
  }
  const roleHeader = req.headers["x-role"];
  const actorIdHeader = req.headers["x-actor-id"];
  const assignedHeader = req.headers["x-assigned-events"];

  const assignedEventIds =
    typeof assignedHeader === "string" && assignedHeader.trim().length > 0
      ? assignedHeader
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  return {
    role: typeof roleHeader === "string" && roleHeader.trim() ? roleHeader.trim() : Roles.ATTENDEE,
    actorId:
      typeof actorIdHeader === "string" && actorIdHeader.trim()
        ? actorIdHeader.trim()
        : "guest",
    assignedEventIds,
  };
}

function getCookie(req, name) {
  const cookies = req.headers.cookie;
  if (typeof cookies !== "string") return null;
  for (const part of cookies.split(";")) {
    const [key, ...valueParts] = part.trim().split("=");
    if (key === name) return valueParts.join("=") || null;
  }
  return null;
}

function setSessionCookie(res, session, cookieSecure) {
  const attributes = [
    `${SESSION_COOKIE_NAME}=${session.token}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    `Max-Age=${session.maxAgeSeconds}`,
  ];
  if (cookieSecure) attributes.push("Secure");
  res.setHeader("Set-Cookie", attributes.join("; "));
}

function clearSessionCookie(res, cookieSecure) {
  const attributes = [
    `${SESSION_COOKIE_NAME}=`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    "Max-Age=0",
  ];
  if (cookieSecure) attributes.push("Secure");
  res.setHeader("Set-Cookie", attributes.join("; "));
}

function isPublicApiRoute(method, pathname) {
  if (
    (method === "POST" &&
      ["/api/auth/register", "/api/auth/login"].includes(pathname)) ||
    (method === "GET" && pathname === "/api/auth/session") ||
    (method === "GET" && pathname === "/api/events")
  ) {
    return true;
  }
  return (
    method === "GET" &&
    /^\/api\/events\/[^/]+(?:\/tiers)?$/.test(pathname)
  );
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  if (chunks.length === 0) return {};
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (raw.length === 0) return {};
  try {
    return JSON.parse(raw);
  } catch {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "Request body must be valid JSON."
    );
  }
}

function parseOptionalIntQuery(url, key) {
  const val = url.searchParams.get(key);
  if (val === null || val === "") return null;
  const parsed = Number(val);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      `Query parameter "${key}" must be a non-negative integer.`
    );
  }
  return parsed;
}

async function serveStaticFile(res, publicDir, reqPathname) {
  const safePath = reqPathname === "/" ? "/index.html" : reqPathname;
  const resolvedRoot = path.resolve(publicDir);
  const candidate = path.resolve(resolvedRoot, `.${safePath}`);

  if (
    !candidate.startsWith(resolvedRoot + path.sep) &&
    candidate !== resolvedRoot
  ) {
    sendJson(res, 403, { error: "FORBIDDEN", message: "Invalid file path." });
    return;
  }

  try {
    const stat = await fs.stat(candidate);
    const filePath = stat.isDirectory()
      ? path.join(candidate, "index.html")
      : candidate;
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
    const data = await fs.readFile(filePath);
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": data.byteLength,
    });
    res.end(data);
  } catch (err) {
    if (err?.code === "ENOENT") {
      if (!path.extname(reqPathname)) {
        const indexPath = path.join(resolvedRoot, "index.html");
        const data = await fs.readFile(indexPath);
        res.writeHead(200, {
          "Content-Type": MIME_TYPES[".html"],
          "Content-Length": data.byteLength,
        });
        res.end(data);
        return;
      }
      sendJson(res, 404, {
        error: "NOT_FOUND",
        message: "Static asset not found.",
      });
      return;
    }
    throw err;
  }
}

export async function createAppServer({
  dataFile = null,
  authFile = null,
  repository: suppliedRepository = null,
  service: suppliedService = null,
  holdDurationMs,
  clock,
  publicDir = DEFAULT_PUBLIC_DIR,
  logger = (entry) => console.log(JSON.stringify(entry)),
  allowRoleHeaders = false,
  sessionTtlMs,
  cookieSecure = process.env.COOKIE_SECURE === "true",
  bootstrapAdminEmail = process.env.BOOTSTRAP_ADMIN_EMAIL,
  bootstrapAdminPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD,
} = {}) {
  const repository =
    suppliedRepository ??
    (dataFile
      ? createFileRepository({ filePath: dataFile })
      : createInMemoryRepository());
  const service =
    suppliedService ??
    createTicketingService({ repository, holdDurationMs, clock });
  if (Boolean(bootstrapAdminEmail) !== Boolean(bootstrapAdminPassword)) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD must be configured together."
    );
  }
  const authRepository = createFileAuthRepository({
    filePath:
      authFile ??
      process.env.AUTH_DATA_FILE ??
      DEFAULT_AUTH_FILE,
  });
  await authRepository.load();
  const authService = createAuthService({
    repository: authRepository,
    sessionTtlMs,
    clock,
  });
  await authService.pruneExpiredSessions();
  const pruneInterval = setInterval(() => {
    authService.pruneExpiredSessions().catch(() => {});
  }, 30 * 60 * 1000);
  pruneInterval.unref?.();
  if (bootstrapAdminEmail && bootstrapAdminPassword) {
    await authService.bootstrapOperator(
      bootstrapAdminEmail,
      bootstrapAdminPassword
    );
  }
  const startedAt = Date.now();
  let persistenceInfo = { mode: repository.filePath ? "file" : "memory" };

  if (typeof repository.load === "function") {
    const loadResult = await repository.load();
    persistenceInfo = {
      mode: "file",
      loadedFromDisk: loadResult.loaded,
      filePath: loadResult.filePath,
    };
  }

  const loginAttemptsByIp = new Map();
  const LOGIN_RATE_LIMIT_WINDOW_MS = 60 * 1000;
  const LOGIN_RATE_LIMIT_MAX_ATTEMPTS = 30;

  function checkLoginRateLimit(ip) {
    const now = Date.now();
    const timestamps = (loginAttemptsByIp.get(ip) ?? []).filter(
      (ts) => now - ts < LOGIN_RATE_LIMIT_WINDOW_MS
    );
    if (timestamps.length >= LOGIN_RATE_LIMIT_MAX_ATTEMPTS) {
      throw new DomainError(
        ErrorCodes.RATE_LIMIT,
        "Too many login attempts. Please wait a minute before trying again."
      );
    }
    timestamps.push(now);
    loginAttemptsByIp.set(ip, timestamps);
  }

  const server = http.createServer(async (req, res) => {
    const incomingRequestId = req.headers["x-request-id"];
    const reqId =
      typeof incomingRequestId === "string" &&
      /^[A-Za-z0-9._:-]{1,128}$/.test(incomingRequestId)
        ? incomingRequestId
        : randomUUID();
    const requestStartedAt = Date.now();
    let requestPath = (req.url ?? "/").split("?")[0];
    res.setHeader("x-request-id", reqId);
    res.on("finish", () => {
      const status = res.statusCode;
      logger({
        reqId,
        method: (req.method ?? "GET").toUpperCase(),
        path: requestPath,
        status,
        durationMs: Math.max(0, Date.now() - requestStartedAt),
        level: status >= 500 ? "error" : status >= 400 ? "warn" : "info",
      });
    });

    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const method = (req.method ?? "GET").toUpperCase();
      const pathname = url.pathname;
      requestPath = pathname;
      const sessionToken = getCookie(req, SESSION_COOKIE_NAME);
      const sessionUser = await authService.getSession(sessionToken);
      const actor = extractActorFromRequest(
        req,
        sessionUser,
        allowRoleHeaders
      );
      const idempotencyKey =
        typeof req.headers["idempotency-key"] === "string"
          ? req.headers["idempotency-key"]
          : null;

      if (method === "GET" && pathname === "/health") {
        sendJson(res, 200, {
          status: "ok",
          build: 9,
          uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
          persistence: persistenceInfo,
        });
        return;
      }

      if (pathname.startsWith("/api/")) {
        const isAuthPath =
          pathname.startsWith("/api/auth/") &&
          !(
            (method === "POST" &&
              ["/api/auth/register", "/api/auth/login"].includes(pathname)) ||
            (method === "GET" && pathname === "/api/auth/session")
          );
        if (
          isAuthPath &&
          !sessionUser &&
          !allowRoleHeaders
        ) {
          throw new DomainError(
            ErrorCodes.UNAUTHENTICATED,
            "Sign in to access account management."
          );
        }
        if (
          !sessionUser &&
          !allowRoleHeaders &&
          !isPublicApiRoute(method, pathname)
        ) {
          throw new DomainError(
            ErrorCodes.UNAUTHENTICATED,
            "Sign in to continue."
          );
        }

        if (method === "GET" && pathname === "/api/auth/session") {
          sendJson(
            res,
            200,
            sessionUser
              ? { authenticated: true, user: sessionUser }
              : { authenticated: false, user: null }
          );
          return;
        }

        if (method === "POST" && pathname === "/api/auth/register") {
          const body = await readJsonBody(req);
          const registration = await authService.register(body);
          if (registration.pending) {
            sendJson(res, 202, {
              pending: true,
              user: registration.user,
            });
            return;
          }
          setSessionCookie(res, registration, cookieSecure);
          sendJson(res, 201, { user: registration.user });
          return;
        }

        if (method === "POST" && pathname === "/api/auth/login") {
          const clientIp = req.socket?.remoteAddress || "127.0.0.1";
          checkLoginRateLimit(clientIp);
          const body = await readJsonBody(req);
          const session = await authService.login(body);
          setSessionCookie(res, session, cookieSecure);
          sendJson(res, 200, { user: session.user });
          return;
        }

        if (method === "POST" && pathname === "/api/auth/logout") {
          await authService.logout(sessionToken);
          clearSessionCookie(res, cookieSecure);
          sendJson(res, 200, { loggedOut: true });
          return;
        }

        if (method === "GET" && pathname === "/api/auth/users") {
          sendJson(res, 200, { users: authService.listUsers(actor) });
          return;
        }

        const roleAssignmentMatch = pathname.match(
          /^\/api\/auth\/users\/([^/]+)\/role$/
        );
        if (method === "PATCH" && roleAssignmentMatch) {
          const userId = decodeURIComponent(roleAssignmentMatch[1]);
          const body = await readJsonBody(req);
          const user = await authService.updateUserRole(
            userId,
            body,
            actor
          );
          sendJson(res, 200, { user });
          return;
        }
      }

      if (method === "POST" && pathname === "/api/admin/flush") {
        const result = await service.flushPersistence({ actor });
        sendJson(res, 200, { ...result, persistence: persistenceInfo });
        return;
      }

      if (method === "POST" && pathname === "/api/admin/holds/expire") {
        const body = await readJsonBody(req);
        const result = await service.expireHolds(body, { actor });
        sendJson(res, 200, result);
        return;
      }

      if (method === "GET" && pathname === "/api/revenue") {
        sendJson(res, 200, service.getRevenueSummary({ actor }));
        return;
      }

      if (
        method === "GET" &&
        ["/api/audit", "/api/admin/audit"].includes(pathname)
      ) {
        sendJson(res, 200, { events: service.getAuditEvents({ actor }) });
        return;
      }

      if (pathname.startsWith("/api/")) {
        if (method === "GET" && pathname === "/api/events") {
          const query = url.searchParams.get("q") ?? "";
          const venue = url.searchParams.get("venue");
          const availableOnly = url.searchParams.get("availableOnly") === "true";
          const minPriceCents = parseOptionalIntQuery(url, "minPriceCents");
          const maxPriceCents = parseOptionalIntQuery(url, "maxPriceCents");
          const sortBy = url.searchParams.get("sortBy") ?? "byTitleAsc";
          const limit = parseOptionalIntQuery(url, "limit") ?? 20;
          const requestedPage = parseOptionalIntQuery(url, "page");
          const offset =
            parseOptionalIntQuery(url, "offset") ??
            (requestedPage === null ? 0 : (requestedPage - 1) * limit);
          if (limit === 0 || requestedPage === 0) {
            throw new DomainError(
              ErrorCodes.VALIDATION,
              "limit must be positive and page must be a positive integer."
            );
          }

          const result = service.getEvents(
            {
              query,
              venue,
              availableOnly,
              minPriceCents,
              maxPriceCents,
              sortBy,
              limit,
              offset,
            },
            { actor }
          );
          sendJson(res, 200, result);
          return;
        }

        if (method === "POST" && pathname === "/api/events") {
          const body = await readJsonBody(req);
          const event = await service.createEvent(body, {
            actor,
            idempotencyKey,
          });
          sendJson(res, 201, { event });
          return;
        }

        const eventMatch = pathname.match(/^\/api\/events\/([^/]+)$/);
        if (method === "GET" && eventMatch) {
          const event = service.getEventById(
            decodeURIComponent(eventMatch[1]),
            { actor }
          );
          sendJson(res, 200, { event });
          return;
        }

        const eventSummaryMatch = pathname.match(
          /^\/api\/events\/([^/]+)\/summary$/
        );
        if (method === "GET" && eventSummaryMatch) {
          const summary = service.getEventSummary(
            decodeURIComponent(eventSummaryMatch[1]),
            { actor }
          );
          sendJson(res, 200, { summary });
          return;
        }

        const tierUpdateMatch = pathname.match(/^\/api\/tiers\/([^/]+)$/);
        if (method === "PATCH" && tierUpdateMatch) {
          const tierId = decodeURIComponent(tierUpdateMatch[1]);
          const body = await readJsonBody(req);
          const tier = await service.updateTier(tierId, body, { actor });
          sendJson(res, 200, { tier });
          return;
        }

        const tiersMatch = pathname.match(/^\/api\/events\/([^/]+)\/tiers$/);
        if (tiersMatch) {
          const eventId = decodeURIComponent(tiersMatch[1]);
          if (method === "GET") {
            const tiers = service.getTiersForEvent(eventId, { actor });
            sendJson(res, 200, { tiers });
            return;
          }
          if (method === "POST") {
            const body = await readJsonBody(req);
            const result = await service.addTicketTier(
              eventId,
              body,
              { actor, idempotencyKey }
            );
            sendJson(res, 201, result);
            return;
          }
        }

        const eventPublicationMatch = pathname.match(
          /^\/api\/events\/([^/]+)\/(publish|unpublish)$/
        );
        if (method === "PATCH" && eventPublicationMatch) {
          const eventId = decodeURIComponent(eventPublicationMatch[1]);
          const event =
            eventPublicationMatch[2] === "publish"
              ? await service.publishEvent(eventId, { actor })
              : await service.unpublishEvent(eventId, { actor });
          sendJson(res, 200, { event });
          return;
        }

        const waitlistJoinMatch = pathname.match(
          /^\/api\/events\/([^/]+)\/waitlist$/
        );
        if (method === "GET" && waitlistJoinMatch) {
          const eventId = decodeURIComponent(waitlistJoinMatch[1]);
          sendJson(res, 200, {
            entries: service.getWaitlist(eventId, { actor }),
          });
          return;
        }
        if (method === "POST" && waitlistJoinMatch) {
          const eventId = decodeURIComponent(waitlistJoinMatch[1]);
          const body = await readJsonBody(req);
          const result = await service.joinWaitlist(
            { ...body, eventId },
            { actor, idempotencyKey }
          );
          sendJson(res, 201, result);
          return;
        }

        const waitlistPromoteMatch = pathname.match(
          /^\/api\/events\/([^/]+)\/waitlist\/promote$/
        );
        if (method === "POST" && waitlistPromoteMatch) {
          const eventId = decodeURIComponent(waitlistPromoteMatch[1]);
          const result = await service.promoteNextWaitlist(eventId, {
            actor,
            idempotencyKey,
          });
          sendJson(res, 201, result);
          return;
        }

        const waitlistNextMatch = pathname.match(
          /^\/api\/events\/([^/]+)\/waitlist\/next$/
        );
        if (method === "GET" && waitlistNextMatch) {
          const eventId = decodeURIComponent(waitlistNextMatch[1]);
          const next = service.getNextWaitlist(eventId, { actor });
          sendJson(res, 200, { next });
          return;
        }

        if (method === "POST" && pathname === "/api/bookings") {
          const body = await readJsonBody(req);
          const booking = await service.createBooking(body, {
            actor,
            idempotencyKey,
          });
          sendJson(res, 201, { booking });
          return;
        }

        if (method === "GET" && pathname === "/api/bookings") {
          sendJson(res, 200, {
            bookings: service.getOwnBookings({ actor }),
          });
          return;
        }

        const eventBookingsMatch = pathname.match(
          /^\/api\/events\/([^/]+)\/bookings$/
        );
        if (method === "GET" && eventBookingsMatch) {
          const eventId = decodeURIComponent(eventBookingsMatch[1]);
          sendJson(res, 200, {
            bookings: service.getBookingsForEvent(eventId, { actor }),
          });
          return;
        }

        const bookingPayMatch = pathname.match(
          /^\/api\/bookings\/([^/]+)\/pay$/
        );
        if (method === "POST" && bookingPayMatch) {
          const idOrRef = decodeURIComponent(bookingPayMatch[1]);
          const body = await readJsonBody(req);
          const booking = await service.markBookingPaid(idOrRef, body, {
            actor,
            idempotencyKey,
          });
          sendJson(res, 200, { booking });
          return;
        }

        const bookingCancelMatch = pathname.match(
          /^\/api\/bookings\/([^/]+)\/cancel$/
        );
        if (method === "POST" && bookingCancelMatch) {
          const idOrRef = decodeURIComponent(bookingCancelMatch[1]);
          const body = await readJsonBody(req);
          const result = await service.cancelBooking(idOrRef, {
            actor,
            idempotencyKey,
            reason: body.reason ?? null,
          });
          sendJson(res, 200, result);
          return;
        }

        const bookingRefundMatch = pathname.match(
          /^\/api\/bookings\/([^/]+)\/refund$/
        );
        if (method === "POST" && bookingRefundMatch) {
          const idOrRef = decodeURIComponent(bookingRefundMatch[1]);
          const body = await readJsonBody(req);
          const result = await service.refundBooking(idOrRef, body, {
            actor,
            idempotencyKey,
          });
          sendJson(res, 200, result);
          return;
        }

        const bookingScanMatch = pathname.match(
          /^\/api\/bookings\/([^/]+)\/scan$/
        );
        if (method === "POST" && bookingScanMatch) {
          const idOrRef = decodeURIComponent(bookingScanMatch[1]);
          const scanned = service.scanTicketAtDoor(idOrRef, { actor });
          sendJson(res, 200, scanned);
          return;
        }

        const bookingGetMatch = pathname.match(/^\/api\/bookings\/([^/]+)$/);
        if (method === "GET" && bookingGetMatch) {
          const idOrRef = decodeURIComponent(bookingGetMatch[1]);
          const booking = service.getBooking(idOrRef, { actor });
          sendJson(res, 200, { booking });
          return;
        }

        sendJson(res, 404, {
          error: "NOT_FOUND",
          message: `API route not found: ${method} ${pathname}`,
        });
        return;
      }

      if (method === "GET" || method === "HEAD") {
        await serveStaticFile(res, publicDir, pathname);
        return;
      }

      sendJson(res, 405, {
        error: "METHOD_NOT_ALLOWED",
        message: `${method} is not allowed on ${pathname}.`,
      });
    } catch (err) {
      const mapped = mapDomainErrorToHttp(err);
      sendJson(res, mapped.status, mapped.body);
    }
  });

  server.on("close", () => {
    clearInterval(pruneInterval);
  });

  return server;
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? "127.0.0.1";
  const dataFile = process.env.DATA_FILE ?? DEFAULT_DATA_FILE;
  const server = await createAppServer({ dataFile });
  server.listen(port, host, () => {
    console.log(
      `Build 9 server listening on http://${host}:${port} (dataFile=${dataFile})`
    );
  });
}