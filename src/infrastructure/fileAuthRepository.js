import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { DomainError, ErrorCodes } from "../domain/errors.js";

export function createFileAuthRepository({ filePath } = {}) {
  if (typeof filePath !== "string" || filePath.trim().length === 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "filePath must be a non-empty string."
    );
  }

  const resolvedPath = path.resolve(filePath);
  const usersById = new Map();
  const userIdsByEmail = new Map();
  const sessionsByHash = new Map();
  let writeTail = Promise.resolve();

  function snapshot() {
    return {
      version: 1,
      savedAt: new Date().toISOString(),
      users: Array.from(usersById.values()),
      sessions: Array.from(sessionsByHash.values()),
    };
  }

  function queueFlush() {
    const write = async () => {
      await fs.mkdir(path.dirname(resolvedPath), { recursive: true });
      const tmpPath = `${resolvedPath}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmpPath, JSON.stringify(snapshot(), null, 2), {
        encoding: "utf8",
        mode: 0o600,
      });
      await fs.rename(tmpPath, resolvedPath);
    };
    const currentWrite = writeTail.then(write, write);
    writeTail = currentWrite.then(
      () => undefined,
      () => undefined
    );
    return currentWrite;
  }

  function normalizeEmail(email) {
    return String(email ?? "").trim().toLowerCase();
  }

  async function load() {
    try {
      const raw = await fs.readFile(resolvedPath, "utf8");
      const data = JSON.parse(raw);
      usersById.clear();
      userIdsByEmail.clear();
      sessionsByHash.clear();
      for (const user of Array.isArray(data?.users) ? data.users : []) {
        usersById.set(user.id, user);
        userIdsByEmail.set(normalizeEmail(user.email), user.id);
      }
      for (const session of Array.isArray(data?.sessions) ? data.sessions : []) {
        sessionsByHash.set(session.tokenHash, session);
      }
      return { loaded: true, filePath: resolvedPath };
    } catch (error) {
      if (error?.code === "ENOENT") {
        return { loaded: false, filePath: resolvedPath };
      }
      throw error;
    }
  }

  async function createUser(user) {
    const email = normalizeEmail(user.email);
    if (userIdsByEmail.has(email)) {
      throw new DomainError(ErrorCodes.CONFLICT, "An account already uses this email.");
    }
    usersById.set(user.id, { ...user, email });
    userIdsByEmail.set(email, user.id);
    await queueFlush();
    return structuredClone(usersById.get(user.id));
  }

  function findUserByEmail(email) {
    const id = userIdsByEmail.get(normalizeEmail(email));
    return id ? structuredClone(usersById.get(id)) : null;
  }

  function findUserById(id) {
    const user = usersById.get(id);
    return user ? structuredClone(user) : null;
  }

  function listUsers() {
    return Array.from(usersById.values(), (user) => structuredClone(user));
  }

  async function updateUser(id, updates) {
    const current = usersById.get(id);
    if (!current) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `User not found: ${id}`);
    }
    const updated = { ...current, ...updates };
    usersById.set(id, updated);
    await queueFlush();
    return structuredClone(updated);
  }

  async function createSession(session) {
    sessionsByHash.set(session.tokenHash, { ...session });
    await queueFlush();
    return structuredClone(sessionsByHash.get(session.tokenHash));
  }

  function findSessionByTokenHash(tokenHash) {
    const session = sessionsByHash.get(tokenHash);
    return session ? structuredClone(session) : null;
  }

  async function deleteSession(tokenHash) {
    if (!sessionsByHash.delete(tokenHash)) return false;
    await queueFlush();
    return true;
  }

  async function deleteExpiredSessions(nowIso) {
    let changed = false;
    for (const [hash, session] of sessionsByHash) {
      if (Date.parse(session.expiresAt) <= Date.parse(nowIso)) {
        sessionsByHash.delete(hash);
        changed = true;
      }
    }
    if (changed) await queueFlush();
  }

  return {
    filePath: resolvedPath,
    load,
    createUser,
    findUserByEmail,
    findUserById,
    listUsers,
    updateUser,
    createSession,
    findSessionByTokenHash,
    deleteSession,
    deleteExpiredSessions,
  };
}
