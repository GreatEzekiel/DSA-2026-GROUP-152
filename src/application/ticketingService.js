import { createInMemoryRepository } from "../infrastructure/inMemoryRepository.js";
import {
  comparators,
  filterEvents,
  mergeSort,
  searchEvents,
} from "../domain/searchSort.js";
import { BookingStatus, transitionBooking } from "./bookingStateMachine.js";
import {
  Actions,
  authorizeAction,
  createIdempotencyStore,
  Roles,
} from "./accessControl.js";
import { DomainError, ErrorCodes } from "../domain/errors.js";

/* Application service for Build 7: orchestrates FIFO waitlist promotion,
 * booking refunds via the state machine, and whole-cent event summaries. */
export function createTicketingService({
  repository = createInMemoryRepository(),
  idempotencyStore = createIdempotencyStore(),
} = {}) {
  const scannedTickets = new Set();
  const bookingRecords = new Map();
  const auditEvents = [];

  function recordAudit(type, actor, details = {}) {
    auditEvents.push({
      type,
      at: new Date().toISOString(),
      actorId: actor?.actorId ?? "anonymous",
      details: { ...details },
    });
  }

  function trackBooking(booking) {
    if (booking?.id) {
      bookingRecords.set(booking.id, { ...booking });
    }
    if (booking?.reference) {
      bookingRecords.set(booking.reference.toUpperCase(), { ...booking });
    }
  }

  function resolveBooking(idOrRef) {
    const clean = String(idOrRef ?? "").trim();
    const tracked = bookingRecords.get(clean) ?? bookingRecords.get(clean.toUpperCase());
    const repoBooking = repository.findBookingByIdOrRef(clean);
    if (!repoBooking && !tracked) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Booking not found: ${clean}`);
    }
    return {
      ...(repoBooking ?? {}),
      ...(tracked ?? {}),
    };
  }

  async function createEvent(
    payload,
    { actor = { role: Roles.ORGANIZER, actorId: "org_default" }, idempotencyKey = null } = {}
  ) {
    authorizeAction(actor, Actions.EVENT_CREATE);
    const { value } = await idempotencyStore.execute({
      scope: "POST:/api/events",
      key: idempotencyKey,
      payload,
      fn: () => {
        const created = repository.createEvent({
          ...payload,
          organizerId: actor.actorId,
        });
        return {
          ...created,
          organizerId: actor.actorId,
        };
      },
    });
    recordAudit("EVENT_CREATED", actor, { eventId: value.id });
    return value;
  }

  function getEvents(
    filters = {},
    { actor = { role: Roles.ATTENDEE, actorId: "guest" } } = {}
  ) {
    authorizeAction(actor, Actions.EVENT_READ);
    const {
      query = "",
      venue = null,
      availableOnly = false,
      minPriceCents = null,
      maxPriceCents = null,
      sortBy = "byTitleAsc",
    } = filters;
    const allEvents = repository.listEvents();
    const filtered = filterEvents(allEvents, {
      query,
      venue,
      availableOnly,
      minPriceCents,
      maxPriceCents,
    });
    const searched = query ? searchEvents(filtered, query) : filtered;
    const comparator = comparators[sortBy] ?? comparators.byTitleAsc;
    return mergeSort(searched, comparator);
  }

  function getEventById(
    eventId,
    { actor = { role: Roles.ATTENDEE, actorId: "guest" } } = {}
  ) {
    authorizeAction(actor, Actions.EVENT_READ);
    const ev = repository.findEventById(eventId);
    if (!ev) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    return ev;
  }

  async function addTier(
    payload,
    { actor = { role: Roles.ORGANIZER, actorId: "org_default" }, idempotencyKey = null } = {}
  ) {
    authorizeAction(actor, Actions.TIER_CREATE);
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/events/${payload.eventId}/tiers`,
      key: idempotencyKey,
      payload,
      fn: () => repository.addTier(payload),
    });
    recordAudit("TIER_CREATED", actor, {
      tierId: value.id,
      eventId: value.eventId,
    });
    return value;
  }

  async function updateTier(
    tierId,
    updates,
    { actor = { role: Roles.ORGANIZER, actorId: "org_default" } } = {}
  ) {
    authorizeAction(actor, Actions.TIER_UPDATE);
    const updated = repository.updateTier(tierId, updates);
    recordAudit("TIER_UPDATED", actor, {
      tierId: updated.id,
      changedFields: Object.keys(updates),
    });
    return updated;
  }

  function getTiersForEvent(
    eventId,
    { actor = { role: Roles.ATTENDEE, actorId: "guest" } } = {}
  ) {
    authorizeAction(actor, Actions.EVENT_READ);
    return repository.listTiersByEvent(eventId);
  }

  async function createBooking(
    payload,
    {
      actor = { role: Roles.ATTENDEE, actorId: payload?.attendeeName ?? "attendee" },
      idempotencyKey = null,
    } = {}
  ) {
    authorizeAction(actor, Actions.BOOKING_CREATE);
    const { value } = await idempotencyStore.execute({
      scope: "POST:/api/bookings",
      key: idempotencyKey,
      payload,
      fn: () => {
        const booked = repository.bookTickets(payload);
        const enriched = {
          ...booked,
          status: BookingStatus.HELD,
          seatAllocationActive: true,
          ownerId: actor.actorId,
        };
        repository.updateBooking(enriched);
        trackBooking(enriched);
        recordAudit("BOOKING_HELD", actor, {
          bookingId: enriched.id,
          eventId: enriched.eventId,
          quantity: enriched.quantity,
        });
        return enriched;
      },
    });
    return value;
  }

  function getBooking(
    idOrRef,
    { actor = { role: Roles.ATTENDEE, actorId: "anonymous" } } = {}
  ) {
    const found = resolveBooking(idOrRef);
    authorizeAction(actor, Actions.BOOKING_READ, { booking: found });
    return found;
  }

  async function markBookingPaid(
    idOrRef,
    payload = {},
    { actor = { role: Roles.ATTENDEE, actorId: "attendee" }, idempotencyKey = null } = {}
  ) {
    authorizeAction(actor, Actions.BOOKING_PAY);
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/bookings/${idOrRef}/pay`,
      key: idempotencyKey,
      payload,
      fn: () => {
        const existing = resolveBooking(idOrRef);
        const normalized =
          existing.status === "CONFIRMED"
            ? { ...existing, status: BookingStatus.HELD }
            : existing;
        const paid = transitionBooking(normalized, BookingStatus.PAID, {
          at: payload?.at ?? new Date().toISOString(),
        });
        repository.updateBooking(paid);
        trackBooking(paid);
        recordAudit("BOOKING_PAID", actor, { bookingId: paid.id });
        return paid;
      },
    });
    return value;
  }

  async function cancelBooking(
    idOrRef,
    { actor = { role: Roles.ATTENDEE, actorId: "attendee" }, idempotencyKey = null } = {}
  ) {
    authorizeAction(actor, Actions.BOOKING_CANCEL);
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/bookings/${idOrRef}/cancel`,
      key: idempotencyKey,
      payload: { idOrRef },
      fn: () => {
        const res = repository.cancelBooking(idOrRef);
        trackBooking(res.booking);
        recordAudit("BOOKING_CANCELLED", actor, {
          bookingId: res.booking.id,
          releasedSeats: res.releasedSeats,
        });
        return res;
      },
    });
    return value;
  }

  async function refundBooking(
    idOrRef,
    payload = {},
    { actor = { role: Roles.ORGANIZER, actorId: "org_default" }, idempotencyKey = null } = {}
  ) {
    authorizeAction(actor, Actions.BOOKING_CANCEL);
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/bookings/${idOrRef}/refund`,
      key: idempotencyKey,
      payload,
      fn: () => {
        const existing = resolveBooking(idOrRef);
        const eligibleState =
          existing.status === "CONFIRMED" ? BookingStatus.PAID : existing.status;
        const refunded = transitionBooking(
          { ...existing, status: eligibleState },
          BookingStatus.REFUNDED,
          {
            at: payload?.at ?? new Date().toISOString(),
            reason: payload?.reason ?? "Refund issued",
          }
        );
        repository.updateBooking(refunded);
        trackBooking(refunded);
        recordAudit("BOOKING_REFUNDED", actor, {
          bookingId: refunded.id,
          refundCents: refunded.totalCents,
        });
        return {
          booking: refunded,
          refundCents: Number(refunded.totalCents ?? 0),
        };
      },
    });
    return value;
  }

  async function joinWaitlist(
    payload,
    {
      actor = { role: Roles.ATTENDEE, actorId: payload?.attendeeName ?? "attendee" },
      idempotencyKey = null,
    } = {}
  ) {
    authorizeAction(actor, Actions.WAITLIST_JOIN);
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/events/${payload.eventId}/waitlist`,
      key: idempotencyKey,
      payload,
      fn: () => repository.joinWaitlist(payload),
    });
    recordAudit("WAITLIST_JOINED", actor, {
      eventId: payload.eventId,
      entryId: value.entry.id,
    });
    return value;
  }

  function getNextWaitlist(
    eventId,
    { actor = { role: Roles.ORGANIZER, actorId: "org_default" } } = {}
  ) {
    authorizeAction(actor, Actions.EVENT_READ);
    return repository.peekNextWaitlist(eventId);
  }

  async function promoteNextWaitlist(
    eventId,
    { tierId = null, actor = { role: Roles.ORGANIZER, actorId: "org_default" }, idempotencyKey = null } = {}
  ) {
    authorizeAction(actor, Actions.BOOKING_CREATE);
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/events/${eventId}/waitlist/promote`,
      key: idempotencyKey,
      payload: { eventId, tierId },
      fn: () => {
        const nextEntry = repository.peekNextWaitlist(eventId);
        if (!nextEntry) {
          throw new DomainError(
            ErrorCodes.NOT_FOUND,
            `No waitlisted attendees for event ${eventId}.`
          );
        }

        const tiers = repository.listTiersByEvent(eventId);
        const targetTierId = tierId ?? nextEntry.tierId ?? tiers[0]?.id ?? null;
        if (!targetTierId) {
          throw new DomainError(
            ErrorCodes.VALIDATION,
            `No ticket tier available to promote waitlist entry for event ${eventId}.`
          );
        }

        const booking = repository.bookTickets({
          eventId,
          tierId: targetTierId,
          attendeeName: nextEntry.attendeeName,
          quantity: nextEntry.quantity,
        });
        const enrichedBooking = {
          ...booking,
          status: BookingStatus.HELD,
          seatAllocationActive: true,
          ownerId: nextEntry.attendeeName,
          promotedFromWaitlist: true,
        };
        repository.updateBooking(enrichedBooking);
        trackBooking(enrichedBooking);
        recordAudit("WAITLIST_PROMOTED", actor, {
          eventId,
          bookingId: enrichedBooking.id,
          entryId: nextEntry.id,
        });

        return {
          promotedEntry: nextEntry,
          booking: enrichedBooking,
          nextInWaitlist: repository.peekNextWaitlist(eventId),
        };
      },
    });
    return value;
  }

  function getEventSummary(
    eventId,
    { actor = { role: Roles.ORGANIZER, actorId: "org_default" } } = {}
  ) {
    const ev = getEventById(eventId, { actor });
    authorizeAction(actor, Actions.BOOKING_LIST_EVENT, { event: ev });

    const tiers = repository.listTiersByEvent(eventId);
    const totalCapacity = tiers.reduce((sum, t) => sum + Number(t.capacity ?? 0), 0);
    const availableSeats = tiers.reduce(
      (sum, t) => sum + Number(t.availableSeats ?? 0),
      0
    );
    const heldOrBookedSeats = Math.max(0, totalCapacity - availableSeats);

    const uniqueBookings = new Map();
    for (const item of bookingRecords.values()) {
      if (item.eventId === eventId && item.id) {
        uniqueBookings.set(item.id, item);
      }
    }

    let grossCents = 0;
    let refundedCents = 0;
    for (const b of uniqueBookings.values()) {
      const amount = Number(b.totalCents ?? 0);
      if (b.status === BookingStatus.REFUNDED) {
        refundedCents += amount;
      } else if (b.status !== "CANCELLED") {
        grossCents += amount;
      }
    }

    return {
      eventId: ev.id,
      title: ev.title,
      tierCount: tiers.length,
      totalCapacity,
      availableSeats,
      heldOrBookedSeats,
      bookingCount: uniqueBookings.size,
      grossCents,
      refundedCents,
      netCents: grossCents - refundedCents,
      nextInWaitlist: repository.peekNextWaitlist(eventId),
    };
  }

  function expireStaleHolds({
    olderThanMs = 900000,
    now = Date.now(),
    actor = { role: Roles.ORGANIZER, actorId: "org_default" },
  } = {}) {
    authorizeAction(actor, Actions.HOLD_EXPIRE);
    if (!Number.isSafeInteger(olderThanMs) || olderThanMs < 0) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        "olderThanMs must be a non-negative integer."
      );
    }
    const nowMs = now instanceof Date ? now.getTime() : now;
    if (!Number.isFinite(nowMs)) {
      throw new DomainError(ErrorCodes.VALIDATION, "now must be a valid timestamp.");
    }

    const cutoff = nowMs - olderThanMs;
    const expiredBookings = [];
    let releasedSeats = 0;
    for (const booking of repository.listBookings()) {
      if (
        booking.status !== BookingStatus.HELD ||
        !Number.isFinite(Date.parse(booking.createdAt)) ||
        Date.parse(booking.createdAt) >= cutoff
      ) {
        continue;
      }

      const expired = transitionBooking(booking, BookingStatus.EXPIRED, {
        at: new Date(nowMs).toISOString(),
      });
      const result = repository.updateBooking(expired, { releaseSeats: true });
      releasedSeats += result.releasedSeats;
      trackBooking(result.booking);
      expiredBookings.push(result.booking);
    }

    recordAudit("STALE_HOLDS_EXPIRED", actor, {
      olderThanMs,
      expiredCount: expiredBookings.length,
      releasedSeats,
    });
    return {
      expiredCount: expiredBookings.length,
      releasedSeats,
      bookings: expiredBookings,
    };
  }

  function getAuditLog({ actor = { role: Roles.ATTENDEE, actorId: "guest" } } = {}) {
    authorizeAction(actor, Actions.AUDIT_READ);
    return auditEvents.map((event) => structuredClone(event)).reverse();
  }

  function scanTicketAtDoor(idOrRef, { actor }) {
    const booking = resolveBooking(idOrRef);
    authorizeAction(actor, Actions.TICKET_SCAN, {
      eventId: booking.eventId,
      booking,
    });

    if (booking.status === "CANCELLED" || booking.status === BookingStatus.REFUNDED) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        `Booking ${booking.reference} (${booking.status}) cannot be scanned.`
      );
    }

    if (scannedTickets.has(booking.reference)) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        `Ticket ${booking.reference} has already been scanned.`
      );
    }

    scannedTickets.add(booking.reference);
    return {
      scanned: true,
      reference: booking.reference,
      eventId: booking.eventId,
      attendeeName: booking.attendeeName,
      quantity: booking.quantity,
      scannedBy: actor.actorId,
    };
  }

  return {
    createEvent,
    getEvents,
    getEventById,
    addTier,
    updateTier,
    getTiersForEvent,
    createBooking,
    getBooking,
    markBookingPaid,
    cancelBooking,
    refundBooking,
    joinWaitlist,
    getNextWaitlist,
    promoteNextWaitlist,
    getEventSummary,
    expireStaleHolds,
    getAuditLog,
    scanTicketAtDoor,
  };
}