import { DomainError, ErrorCodes } from "../domain/errors.js";

export const Roles = Object.freeze({
  OPERATOR: "OPERATOR",
  ORGANIZER: "ORGANIZER",
  ATTENDEE: "ATTENDEE",
  STAFF: "STAFF",
});

export const Actions = Object.freeze({
  EVENT_CREATE: "EVENT_CREATE",
  EVENT_READ: "EVENT_READ",
  EVENT_PUBLISH: "EVENT_PUBLISH",
  USER_MANAGE: "USER_MANAGE",
  TIER_CREATE: "TIER_CREATE",
  TIER_UPDATE: "TIER_UPDATE",
  BOOKING_CREATE: "BOOKING_CREATE",
  BOOKING_READ: "BOOKING_READ",
  BOOKING_PAY: "BOOKING_PAY",
  BOOKING_CANCEL: "BOOKING_CANCEL",
  BOOKING_LIST_EVENT: "BOOKING_LIST_EVENT",
  BOOKING_LIST_OWN: "BOOKING_LIST_OWN",
  WAITLIST_JOIN: "WAITLIST_JOIN",
  WAITLIST_PROMOTE: "WAITLIST_PROMOTE",
  TICKET_SCAN: "TICKET_SCAN",
  BOOKING_REFUND: "BOOKING_REFUND",
  REVENUE_READ: "REVENUE_READ",
  OPERATIONS_READ: "OPERATIONS_READ",
  HOLD_SWEEP: "HOLD_SWEEP",
  PERSISTENCE_FLUSH: "PERSISTENCE_FLUSH",
});

/* Normalize actor context from headers or explicit objects.
 * Goal: give every service call a consistent actor identity, role, and
 * assigned event scope without leaking HTTP headers into domain code. */
export function normalizeActor(actor = {}) {
  const rawRole = String(actor?.role ?? Roles.ATTENDEE).toUpperCase();
  if (!Object.values(Roles).includes(rawRole)) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      `Unknown role "${rawRole}". Expected ORGANIZER, ATTENDEE, or STAFF.`
    );
  }

  const actorId =
    typeof actor?.actorId === "string" && actor.actorId.trim().length > 0
      ? actor.actorId.trim()
      : "anonymous";

  const assignedEventIds = Array.isArray(actor?.assignedEventIds)
    ? actor.assignedEventIds.map((id) => String(id).trim()).filter(Boolean)
    : [];

  return {
    role: rawRole,
    actorId,
    assignedEventIds,
  };
}

/* Authorize an action for an actor against an optional target resource
 * (such as an event or booking). Throws DomainError(FORBIDDEN) on denial. */
export function authorizeAction(actorInput, action, context = {}) {
  const actor = normalizeActor(actorInput);
  const { event = null, booking = null } = context;

  if (actor.role === Roles.OPERATOR) {
    return actor;
  }

  if (actor.role === Roles.ORGANIZER) {
    if (action === Actions.TICKET_SCAN) {
      throw new DomainError(
        ErrorCodes.FORBIDDEN,
        "Organizers cannot perform door ticket scans."
      );
    }
    if (
      [
        Actions.TIER_CREATE,
        Actions.TIER_UPDATE,
        Actions.EVENT_PUBLISH,
        Actions.WAITLIST_PROMOTE,
      ].includes(action) &&
      event &&
      event.organizerId !== actor.actorId
    ) {
      throw new DomainError(
        ErrorCodes.FORBIDDEN,
        `Organizer ${actor.actorId} does not own event ${event.id}.`
      );
    }
    if (
      [
        Actions.REVENUE_READ,
        Actions.OPERATIONS_READ,
        Actions.HOLD_SWEEP,
        Actions.PERSISTENCE_FLUSH,
        Actions.USER_MANAGE,
        Actions.BOOKING_LIST_OWN,
      ].includes(action)
    ) {
      throw new DomainError(
        ErrorCodes.FORBIDDEN,
        `Organizer role is not permitted to perform ${action}.`
      );
    }
    if (action === Actions.BOOKING_LIST_EVENT && event) {
      if (event.organizerId !== actor.actorId) {
        throw new DomainError(
          ErrorCodes.FORBIDDEN,
          `Organizer ${actor.actorId} does not own event ${event.id}.`
        );
      }
    }
    return actor;
  }

  if (actor.role === Roles.STAFF) {
    if (action !== Actions.TICKET_SCAN) {
      throw new DomainError(
        ErrorCodes.FORBIDDEN,
        `Staff role is restricted to door ticket scanning (denied: ${action}).`
      );
    }
    const targetEventId = event?.id ?? context.eventId ?? null;
    if (!targetEventId || !actor.assignedEventIds.includes(targetEventId)) {
      throw new DomainError(
        ErrorCodes.FORBIDDEN,
        `Staff ${actor.actorId} is not assigned to event ${targetEventId ?? "unknown"}.`
      );
    }
    return actor;
  }

  /* ATTENDEE permissions */
  if (
    action === Actions.EVENT_CREATE ||
    action === Actions.EVENT_PUBLISH ||
    action === Actions.USER_MANAGE ||
    action === Actions.TIER_CREATE ||
    action === Actions.TIER_UPDATE ||
    action === Actions.WAITLIST_PROMOTE ||
    action === Actions.BOOKING_LIST_EVENT ||
    action === Actions.TICKET_SCAN ||
    action === Actions.REVENUE_READ ||
    action === Actions.OPERATIONS_READ ||
    action === Actions.HOLD_SWEEP ||
    action === Actions.PERSISTENCE_FLUSH
  ) {
    throw new DomainError(
      ErrorCodes.FORBIDDEN,
      `Attendee role is not permitted to perform ${action}.`
    );
  }

  if (
    [
      Actions.BOOKING_READ,
      Actions.BOOKING_PAY,
      Actions.BOOKING_CANCEL,
      Actions.BOOKING_REFUND,
    ].includes(action) &&
    booking &&
    actor.actorId !== "anonymous"
  ) {
    const isOwner =
      booking.ownerId === actor.actorId ||
      booking.attendeeName?.toLowerCase() === actor.actorId.toLowerCase();
    if (!isOwner) {
      throw new DomainError(
        ErrorCodes.FORBIDDEN,
        `Attendee ${actor.actorId} cannot view booking ${booking.reference}.`
      );
    }
  }

  return actor;
}

/* Canonical payload fingerprint so identical retries replay the cached result
 * while conflicting payloads reusing the same Idempotency-Key throw. */
function fingerprintPayload(payload) {
  return JSON.stringify(payload ?? {});
}

export function createIdempotencyStore() {
  const records = new Map();

  async function execute({ scope, key, payload, fn }) {
    if (key === undefined || key === null || String(key).trim().length === 0) {
      return { value: await fn(), replayed: false };
    }

    const cleanKey = String(key).trim();
    const compositeKey = `${scope}:${cleanKey}`;
    const hash = fingerprintPayload(payload);
    const existing = records.get(compositeKey);

    if (existing) {
      if (existing.hash !== hash) {
        throw new DomainError(
          ErrorCodes.IDEMPOTENCY_CONFLICT,
          `Idempotency-Key "${cleanKey}" was already used with a different request payload.`
        );
      }
      return {
        value: structuredClone(existing.value),
        replayed: true,
      };
    }

    const value = await fn();
    records.set(compositeKey, {
      hash,
      value: structuredClone(value),
      createdAt: new Date().toISOString(),
    });

    return {
      value,
      replayed: false,
    };
  }

  return {
    execute,
  };
}