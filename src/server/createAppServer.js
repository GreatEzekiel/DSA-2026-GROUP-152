import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createInMemoryRepository } from "../infrastructure/inMemoryRepository.js";
import { createFileRepository } from "../infrastructure/fileRepository.js";
import { createTicketingService } from "../application/ticketingService.js";
import { Roles } from "../application/accessControl.js";
import { DomainError, ErrorCodes } from "../domain/errors.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_PUBLIC_DIR = path.resolve(__dirname, "../../public");
const DEFAULT_DATA_FILE = path.resolve(__dirname, "../../data/store.json");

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
    case ErrorCodes.NOT_FOUND:
      return { status: 404, body: { error: err.code, message: err.message } };
    case ErrorCodes.SOLD_OUT:
    case ErrorCodes.CONFLICT:
    case ErrorCodes.ALREADY_CANCELLED:
    case ErrorCodes.INVALID_TRANSITION:
    case ErrorCodes.IDEMPOTENCY_CONFLICT:
      return { status: 409, body: { error: err.code, message: err.message } };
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

function extractActorFromRequest(req) {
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
    role:
      typeof roleHeader === "string" && roleHeader.trim()
        ? roleHeader.trim()
        : Roles.ATTENDEE,
    actorId:
      typeof actorIdHeader === "string" && actorIdHeader.trim()
        ? actorIdHeader.trim()
        : "guest",
    assignedEventIds,
  };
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
  repository = dataFile
    ? createFileRepository({ filePath: dataFile })
    : createInMemoryRepository(),
  service = createTicketingService({ repository }),
  publicDir = DEFAULT_PUBLIC_DIR,
} = {}) {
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

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const method = (req.method ?? "GET").toUpperCase();
      const pathname = url.pathname;
      const actor = extractActorFromRequest(req);
      const idempotencyKey =
        typeof req.headers["idempotency-key"] === "string"
          ? req.headers["idempotency-key"]
          : null;

      if (method === "GET" && pathname === "/health") {
        sendJson(res, 200, {
          status: "ok",
          build: 7,
          uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
          persistence: persistenceInfo,
        });
        return;
      }

      if (method === "POST" && pathname === "/api/admin/flush") {
        if (typeof repository.flush === "function") {
          await repository.flush();
        }
        sendJson(res, 200, { flushed: true, persistence: persistenceInfo });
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

          const events = service.getEvents(
            {
              query,
              venue,
              availableOnly,
              minPriceCents,
              maxPriceCents,
              sortBy,
            },
            { actor }
          );
          sendJson(res, 200, { events });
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

        const eventSummaryMatch = pathname.match(
          /^\/api\/events\/([^/]+)\/summary$/
        );
        if (method === "GET" && eventSummaryMatch) {
          const eventId = decodeURIComponent(eventSummaryMatch[1]);
          const summary = service.getEventSummary(eventId, { actor });
          sendJson(res, 200, { summary });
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
            const tier = await service.addTier(
              { ...body, eventId },
              { actor, idempotencyKey }
            );
            sendJson(res, 201, { tier });
            return;
          }
        }

        const waitlistPromoteMatch = pathname.match(
          /^\/api\/events\/([^/]+)\/waitlist\/promote$/
        );
        if (method === "POST" && waitlistPromoteMatch) {
          const eventId = decodeURIComponent(waitlistPromoteMatch[1]);
          const body = await readJsonBody(req);
          const result = await service.promoteNextWaitlist(eventId, {
            tierId: body?.tierId ?? null,
            actor,
            idempotencyKey,
          });
          sendJson(res, 201, result);
          return;
        }

        const waitlistJoinMatch = pathname.match(
          /^\/api\/events\/([^/]+)\/waitlist$/
        );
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

        const bookingCancelMatch = pathname.match(
          /^\/api\/bookings\/([^/]+)\/cancel$/
        );
        if (method === "POST" && bookingCancelMatch) {
          const idOrRef = decodeURIComponent(bookingCancelMatch[1]);
          const result = await service.cancelBooking(idOrRef, {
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
      `Build 7 server listening on http://${host}:${port} (dataFile=${dataFile})`
    );
  });
}