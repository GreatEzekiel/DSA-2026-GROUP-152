import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createStore } from "../domain/inventory.js";
import { DomainError, ErrorCodes } from "../domain/errors.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_PUBLIC_DIR = path.resolve(__dirname, "../../public");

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
    case ErrorCodes.NOT_FOUND:
      return { status: 404, body: { error: err.code, message: err.message } };
    case ErrorCodes.SOLD_OUT:
    case ErrorCodes.CONFLICT:
    case ErrorCodes.ALREADY_CANCELLED:
    case ErrorCodes.INVALID_TRANSITION:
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

async function serveStaticFile(res, publicDir, reqPathname) {
  const safePath = reqPathname === "/" ? "/index.html" : reqPathname;
  const resolvedRoot = path.resolve(publicDir);
  const candidate = path.resolve(resolvedRoot, `.${safePath}`);

  if (!candidate.startsWith(resolvedRoot + path.sep) && candidate !== resolvedRoot) {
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

export function createAppServer({
  store = createStore(),
  publicDir = DEFAULT_PUBLIC_DIR,
} = {}) {
  const startedAt = Date.now();

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      const method = (req.method ?? "GET").toUpperCase();

      if (method === "GET" && url.pathname === "/health") {
        sendJson(res, 200, {
          status: "ok",
          build: 3,
          uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
          storeReady: Boolean(store),
        });
        return;
      }

      if (method === "GET" || method === "HEAD") {
        await serveStaticFile(res, publicDir, url.pathname);
        return;
      }

      sendJson(res, 405, {
        error: "METHOD_NOT_ALLOWED",
        message: `${method} is not allowed on ${url.pathname}.`,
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
  const server = createAppServer();
  server.listen(port, host, () => {
    console.log(`Build 3 server listening on http://${host}:${port}`);
  });
}