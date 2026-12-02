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

export function createTicketingService({
  repository = createInMemoryRepository(),
  idempotencyStore = createIdempotencyStore(),
} = {}) {
  const scannedTickets = new Set();

  async function createEvent(payload, { actor = { role: Roles.ORGANIZER, actorId: "org_default" }, idempotencyKey = null } = {}) {
    authorizeAction(actor, Actions.EVENT_CREATE);
    const { value } = await idempotencyStore.execute({
      scope: "POST:/api/events",
      key: idempotencyKey,
      payload,
      fn: () => {
        const created = repository.createEvent(payload);
        return {
          ...created,
          organizerId: actor.actorId,
        };
      },
    });
    return value;
  }

  function getEvents(filters = {}, { actor = { role: Roles.ATTENDEE, actorId: "guest" } } = {}) {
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

  function getEventById(eventId, { actor = { role: Roles.ATTENDEE, actorId: "guest" } } = {}) {
    authorizeAction(actor, Actions.EVENT_READ);
    const ev = repository.findEventById(eventId);
    if (!ev) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    return ev;
  }

  async function addTier(payload, { actor = { role: Roles.ORGANIZER, actorId: "org_default" }, idempotencyKey = null } = {}) {
    authorizeAction(actor, Actions.TIER_CREATE);
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/events/${payload.eventId}/tiers`,
      key: idempotencyKey,
      payload,
      fn: () => repository.addTier(payload),
    });
    return value;
  }

  function getTiersForEvent(eventId, { actor = { role: Roles.ATTENDEE, actorId: "guest" } } = {}) {
    authorizeAction(actor, Actions.EVENT_READ);
    return repository.listTiersByEvent(eventId);
  }

  async function createBooking(payload, { actor = { role: Roles.ATTENDEE, actorId: payload?.attendeeName ?? "attendee" }, idempotencyKey = null } = {}) {
    authorizeAction(actor, Actions.BOOKING_CREATE);
    const { value } = await idempotencyStore.execute({
      scope: "POST:/api/bookings",
      key: idempotencyKey,
      payload,
      fn: () => {
        const booked = repository.bookTickets(payload);
        return {
          ...booked,
          ownerId: actor.actorId,
        };
      },
    });
    return value;
  }

  function getBooking(idOrRef, { actor = { role: Roles.ATTENDEE, actorId: "anonymous" } } = {}) {
    const found = repository.findBookingByIdOrRef(idOrRef);
    if (!found) {
      throw new DomainError(
        ErrorCodes.NOT_FOUND,
        `Booking not found: ${idOrRef}`
      );
    }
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
        const existing = repository.findBookingByIdOrRef(idOrRef);
        if (!existing) {
          throw new DomainError(
            ErrorCodes.NOT_FOUND,
            `Booking not found: ${idOrRef}`
          );
        }
        const normalized =
          existing.status === "CONFIRMED"
            ? { ...existing, status: BookingStatus.HELD }
            : existing;
        return transitionBooking(normalized, BookingStatus.PAID, {
          at: payload?.at ?? new Date().toISOString(),
        });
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
      fn: () => repository.cancelBooking(idOrRef),
    });
    return value;
  }

  async function joinWaitlist(
    payload,
    { actor = { role: Roles.ATTENDEE, actorId: payload?.attendeeName ?? "attendee" }, idempotencyKey = null } = {}
  ) {
    authorizeAction(actor, Actions.WAITLIST_JOIN);
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/events/${payload.eventId}/waitlist`,
      key: idempotencyKey,
      payload,
      fn: () => repository.joinWaitlist(payload),
    });
    return value;
  }

  function getNextWaitlist(eventId, { actor = { role: Roles.ORGANIZER, actorId: "org_default" } } = {}) {
    authorizeAction(actor, Actions.EVENT_READ);
    return repository.peekNextWaitlist(eventId);
  }

  function scanTicketAtDoor(idOrRef, { actor }) {
    const booking = repository.findBookingByIdOrRef(idOrRef);
    if (!booking) {
      throw new DomainError(
        ErrorCodes.NOT_FOUND,
        `Booking not found: ${idOrRef}`
      );
    }
    authorizeAction(actor, Actions.TICKET_SCAN, {
      eventId: booking.eventId,
      booking,
    });

    if (booking.status === "CANCELLED") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        `Booking ${booking.reference} is cancelled and cannot be scanned.`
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
    getTiersForEvent,
    createBooking,
    getBooking,
    markBookingPaid,
    cancelBooking,
    joinWaitlist,
    getNextWaitlist,
    scanTicketAtDoor,
  };
}