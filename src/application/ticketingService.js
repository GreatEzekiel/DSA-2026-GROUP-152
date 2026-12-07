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

const DEFAULT_HOLD_DURATION_MS = 15 * 60 * 1000;

export function createTicketingService({
  repository = createInMemoryRepository(),
  idempotencyStore = createIdempotencyStore(),
  holdDurationMs = DEFAULT_HOLD_DURATION_MS,
  clock = () => Date.now(),
} = {}) {
  if (!Number.isInteger(holdDurationMs) || holdDurationMs <= 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "holdDurationMs must be a positive integer."
    );
  }

  const scannedTickets = new Set();
  const auditEvents = [];

  function timestamp(value = clock()) {
    const time = typeof value === "number" ? value : Date.parse(value);
    if (!Number.isFinite(time)) {
      throw new DomainError(ErrorCodes.VALIDATION, "Invalid timestamp.");
    }
    return new Date(time).toISOString();
  }

  function recordAudit(action, actor, details = {}) {
    auditEvents.push({
      id: `audit_${auditEvents.length + 1}`,
      action,
      type: action === "HOLD_EXPIRED" ? "STALE_HOLDS_EXPIRED" : action,
      actorId: actor.actorId,
      role: actor.role,
      at: timestamp(),
      ...details,
    });
  }

  function serializeEvent(event) {
    const tiers = (event.tiers ?? repository.listTiersByEvent(event.id)).map(
      (tier) => ({
        ...tier,
        soldCount: tier.capacity - tier.availableSeats,
      })
    );
    return {
      ...event,
      city: event.city ?? "",
      published: event.published === true,
      tiers,
      availableSeats: tiers.reduce((sum, tier) => sum + tier.availableSeats, 0),
      priceCents:
        tiers.length > 0
          ? Math.min(...tiers.map((tier) => tier.priceCents))
          : 0,
    };
  }

  function serializeBookingSummary(booking) {
    const event = repository.findEventById(booking.eventId);
    const tier = event
      ? repository
          .listTiersByEvent(event.id)
          .find((item) => item.id === booking.tierId)
      : null;
    return {
      id: booking.id,
      reference: booking.reference,
      eventId: booking.eventId,
      eventTitle: event?.title ?? "Event",
      tierId: booking.tierId,
      tierName: tier?.name ?? "Ticket",
      attendeeName: booking.attendeeName,
      quantity: booking.quantity,
      status: booking.status,
      totalCents: booking.totalCents,
      refundedCents: booking.refundedCents ?? 0,
      createdAt: booking.createdAt,
      expiresAt: booking.expiresAt ?? null,
      paidAt: booking.paidAt ?? null,
    };
  }

  async function promoteAvailableWaitlist(eventId, actor, nowMs = clock()) {
    const promotions = [];
    while (true) {
      const result = await repository.promoteNextWaitlist(eventId);
      if (!result) break;
      const heldAt = timestamp(nowMs);
      const booking = await repository.updateBooking(result.booking.id, {
        status: BookingStatus.HELD,
        createdAt: result.booking.createdAt ?? heldAt,
        expiresAt: timestamp(nowMs + holdDurationMs),
        ownerId: result.booking.ownerId ?? result.entry.attendeeName,
        refundedCents: result.booking.refundedCents ?? 0,
      });
      const promotion = { entry: result.entry, booking };
      promotions.push(promotion);
      recordAudit("WAITLIST_PROMOTED", actor, {
        eventId,
        bookingId: booking.id,
        attendeeName: result.entry.attendeeName,
      });
    }
    return promotions;
  }

  async function createEvent(
    payload,
    {
      actor = { role: Roles.ORGANIZER, actorId: "org_default" },
      idempotencyKey = null,
    } = {}
  ) {
    const authorizedActor = authorizeAction(actor, Actions.EVENT_CREATE);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new DomainError(ErrorCodes.VALIDATION, "Event details are required.");
    }
    const title = typeof payload.title === "string" ? payload.title.trim() : "";
    const city = typeof payload.city === "string" ? payload.city.trim() : "";
    const startsAt =
      typeof payload.startsAt === "string" ? payload.startsAt.trim() : "";
    if (!title || !city || !startsAt || !Number.isFinite(Date.parse(startsAt))) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        "title, city, and a valid startsAt date are required."
      );
    }
    if (
      payload.published !== undefined &&
      typeof payload.published !== "boolean"
    ) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        "published must be a boolean."
      );
    }
    const eventInput = {
      ...payload,
      title,
      city,
      startsAt: new Date(startsAt).toISOString(),
      published: payload.published ?? false,
      organizerId: authorizedActor.actorId,
    };
    const { value } = await idempotencyStore.execute({
      scope: "POST:/api/events",
      key: idempotencyKey,
      payload,
      fn: async () => {
        const created = await repository.createEvent(eventInput);
        const event = serializeEvent(repository.findEventById(created.id));
        recordAudit("EVENT_CREATED", authorizedActor, { eventId: event.id });
        return event;
      },
    });
    return value;
  }

  function getEvents(
    filters = {},
    { actor = { role: Roles.ATTENDEE, actorId: "guest" } } = {}
  ) {
    const authorizedActor = authorizeAction(actor, Actions.EVENT_READ);
    const {
      query = "",
      venue = null,
      availableOnly = false,
      minPriceCents = null,
      maxPriceCents = null,
      sortBy = "byTitleAsc",
      limit = 20,
      offset = 0,
    } = filters;
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        "limit must be a positive integer."
      );
    }
    if (!Number.isInteger(offset) || offset < 0) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        "offset must be a non-negative integer."
      );
    }
    let allEvents = repository.listEvents();
    if (authorizedActor.role === Roles.ORGANIZER) {
      allEvents = allEvents.filter(
        (event) => event.organizerId === authorizedActor.actorId
      );
    } else if (authorizedActor.role === Roles.ATTENDEE) {
      allEvents = allEvents.filter((event) => event.published === true);
    }
    const filtered = filterEvents(allEvents, {
      query,
      venue,
      availableOnly,
      minPriceCents,
      maxPriceCents,
    });
    const searched = query ? searchEvents(filtered, query) : filtered;
    const comparator = comparators[sortBy] ?? comparators.byTitleAsc;
    const sorted = mergeSort(searched, comparator);
    return {
      events: sorted
        .slice(offset, offset + limit)
        .map((event) => serializeEvent(event)),
      totalCount: sorted.length,
    };
  }

  function getEventById(
    eventId,
    { actor = { role: Roles.ATTENDEE, actorId: "guest" } } = {}
  ) {
    const authorizedActor = authorizeAction(actor, Actions.EVENT_READ);
    const event = repository.findEventById(eventId);
    if (!event) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    if (
      authorizedActor.role === Roles.ATTENDEE &&
      event.published !== true
    ) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    if (
      authorizedActor.role === Roles.ORGANIZER &&
      event.organizerId !== authorizedActor.actorId
    ) {
      throw new DomainError(
        ErrorCodes.FORBIDDEN,
        `Organizer ${authorizedActor.actorId} does not own event ${event.id}.`
      );
    }
    return serializeEvent(event);
  }

  async function addTier(
    payload,
    {
      actor = { role: Roles.ORGANIZER, actorId: "org_default" },
      idempotencyKey = null,
    } = {}
  ) {
    const event = repository.findEventById(payload.eventId);
    if (!event) {
      throw new DomainError(
        ErrorCodes.NOT_FOUND,
        `Event not found: ${payload.eventId}`
      );
    }
    const authorizedActor = authorizeAction(actor, Actions.TIER_CREATE, { event });
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/events/${payload.eventId}/tiers`,
      key: idempotencyKey,
      payload,
      fn: async () => {
        const createdTier = await repository.addTier(payload);
        const tier = {
          ...createdTier,
          soldCount: createdTier.capacity - createdTier.availableSeats,
        };
        recordAudit("TIER_CREATED", authorizedActor, {
          eventId: payload.eventId,
          tierId: tier.id,
        });
        return tier;
      },
    });
    return value;
  }

  async function addTicketTier(eventId, payload, options = {}) {
    const actor =
      options.actor ?? { role: Roles.ORGANIZER, actorId: "org_default" };
    const tier = await addTier(
      { ...payload, eventId },
      { ...options, actor }
    );
    const event = getEventById(eventId, { actor });
    return { event, tier };
  }

  async function updateTier(
    tierId,
    updates,
    { actor = { role: Roles.ORGANIZER, actorId: "org_default" } } = {}
  ) {
    const current = repository.findTierById(tierId);
    if (!current) {
      throw new DomainError(
        ErrorCodes.NOT_FOUND,
        `Ticket tier not found: ${tierId}`
      );
    }
    const event = repository.findEventById(current.eventId);
    const authorizedActor = authorizeAction(actor, Actions.TIER_UPDATE, {
      event,
    });
    const updated = await repository.updateTier(tierId, updates);
    recordAudit("TIER_UPDATED", authorizedActor, {
      eventId: event.id,
      tierId: updated.id,
      changedFields: Object.keys(updates ?? {}),
    });
    return {
      ...updated,
      soldCount: updated.capacity - updated.availableSeats,
    };
  }

  async function setEventPublished(eventId, published, actor) {
    const existing = repository.findEventById(eventId);
    if (!existing) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    const authorizedActor = authorizeAction(actor, Actions.EVENT_PUBLISH, {
      event: existing,
    });
    await repository.updateEvent(eventId, { published });
    const event = getEventById(eventId, { actor: authorizedActor });
    recordAudit(
      published ? "EVENT_PUBLISHED" : "EVENT_UNPUBLISHED",
      authorizedActor,
      { eventId }
    );
    return event;
  }

  function publishEvent(eventId, { actor = { role: Roles.ORGANIZER, actorId: "org_default" } } = {}) {
    return setEventPublished(eventId, true, actor);
  }

  function unpublishEvent(eventId, { actor = { role: Roles.ORGANIZER, actorId: "org_default" } } = {}) {
    return setEventPublished(eventId, false, actor);
  }

  function getTiersForEvent(
    eventId,
    { actor = { role: Roles.ATTENDEE, actorId: "guest" } } = {}
  ) {
    getEventById(eventId, { actor });
    return repository.listTiersByEvent(eventId).map((tier) => ({
      ...tier,
      soldCount: tier.capacity - tier.availableSeats,
    }));
  }

  async function createBooking(
    payload,
    {
      actor = {
        role: Roles.ATTENDEE,
        actorId: payload?.attendeeName ?? "attendee",
      },
      idempotencyKey = null,
    } = {}
  ) {
    authorizeAction(actor, Actions.BOOKING_CREATE);
    const { value } = await idempotencyStore.execute({
      scope: "POST:/api/bookings",
      key: idempotencyKey,
      payload,
      fn: async () => {
        getEventById(payload.eventId, { actor });
        const created = await repository.bookTickets(payload);
        const createdAt = timestamp();
        const booking = await repository.updateBooking(created.id, {
          status: BookingStatus.HELD,
          ownerId: actor.actorId,
          createdAt,
          expiresAt: timestamp(Date.parse(createdAt) + holdDurationMs),
          refundedCents: 0,
        });
        recordAudit("BOOKING_HELD", actor, {
          eventId: booking.eventId,
          bookingId: booking.id,
          totalCents: booking.totalCents,
        });
        return booking;
      },
    });
    return value;
  }

  function getBooking(
    idOrRef,
    { actor = { role: Roles.ATTENDEE, actorId: "anonymous" } } = {}
  ) {
    const booking = repository.findBookingByIdOrRef(idOrRef);
    if (!booking) {
      throw new DomainError(
        ErrorCodes.NOT_FOUND,
        `Booking not found: ${idOrRef}`
      );
    }
    authorizeAction(actor, Actions.BOOKING_READ, { booking });
    return booking;
  }

  function getOwnBookings({ actor = { role: Roles.ATTENDEE, actorId: "anonymous" } } = {}) {
    const authorizedActor = authorizeAction(actor, Actions.BOOKING_LIST_OWN);
    if (authorizedActor.role !== Roles.ATTENDEE) {
      throw new DomainError(
        ErrorCodes.FORBIDDEN,
        "Only Attendees can view their own ticket list."
      );
    }
    return repository
      .listBookings()
      .filter((booking) => booking.ownerId === authorizedActor.actorId)
      .map(serializeBookingSummary);
  }

  function getBookingsForEvent(
    eventId,
    { actor = { role: Roles.ORGANIZER, actorId: "org_default" } } = {}
  ) {
    const event = repository.findEventById(eventId);
    if (!event) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    authorizeAction(actor, Actions.BOOKING_LIST_EVENT, { event });
    return repository
      .listBookings()
      .filter((booking) => booking.eventId === eventId)
      .map(serializeBookingSummary);
  }

  async function markBookingPaid(
    idOrRef,
    payload = {},
    {
      actor = { role: Roles.ATTENDEE, actorId: "attendee" },
      idempotencyKey = null,
    } = {}
  ) {
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/bookings/${idOrRef}/pay`,
      key: idempotencyKey,
      payload,
      fn: async () => {
        const existing = repository.findBookingByIdOrRef(idOrRef);
        if (!existing) {
          throw new DomainError(
            ErrorCodes.NOT_FOUND,
            `Booking not found: ${idOrRef}`
          );
        }
        authorizeAction(actor, Actions.BOOKING_PAY, { booking: existing });
        const current =
          existing.status === "CONFIRMED"
            ? { ...existing, status: BookingStatus.HELD }
            : existing;
        if (
          current.expiresAt &&
          Date.parse(current.expiresAt) <= clock()
        ) {
          throw new DomainError(
            ErrorCodes.INVALID_TRANSITION,
            `Booking ${current.reference} hold has expired.`
          );
        }
        const paid = transitionBooking(current, BookingStatus.PAID, {
          at: timestamp(payload?.at),
        });
        const booking = await repository.updateBooking(current.id, paid);
        recordAudit("BOOKING_PAID", actor, {
          bookingId: booking.id,
          totalCents: booking.totalCents,
        });
        return booking;
      },
    });
    return value;
  }

  async function cancelBooking(
    idOrRef,
    {
      actor = { role: Roles.ATTENDEE, actorId: "attendee" },
      idempotencyKey = null,
      reason = null,
    } = {}
  ) {
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/bookings/${idOrRef}/cancel`,
      key: idempotencyKey,
      payload: { idOrRef, reason },
      fn: async () => {
        const existing = repository.findBookingByIdOrRef(idOrRef);
        if (!existing) {
          throw new DomainError(
            ErrorCodes.NOT_FOUND,
            `Booking not found: ${idOrRef}`
          );
        }
        authorizeAction(actor, Actions.BOOKING_CANCEL, { booking: existing });
        const event = repository.findEventById(existing.eventId);
        if (!event) {
          throw new DomainError(
            ErrorCodes.NOT_FOUND,
            `Event not found: ${existing.eventId}`
          );
        }
        const eventStartsAt = Date.parse(event.startsAt);
        if (!Number.isFinite(eventStartsAt)) {
          throw new DomainError(
            ErrorCodes.VALIDATION,
            "The event has an invalid start date."
          );
        }
        const eventStartDate = new Date(eventStartsAt);
        const eventDayStart = Date.UTC(
          eventStartDate.getUTCFullYear(),
          eventStartDate.getUTCMonth(),
          eventStartDate.getUTCDate()
        );
        const cancellationTime = clock();
        if (cancellationTime >= eventDayStart) {
          throw new DomainError(
            ErrorCodes.INVALID_TRANSITION,
            "Bookings can only be cancelled before the event date."
          );
        }
        const current =
          existing.status === "CONFIRMED"
            ? { ...existing, status: BookingStatus.HELD }
            : existing;
        const cancelledAt = timestamp(cancellationTime);
        const cancelled = transitionBooking(
          current,
          BookingStatus.CANCELLED,
          { at: cancelledAt, reason }
        );
        const released = await repository.cancelBooking(current.id);
        let booking = await repository.updateBooking(current.id, cancelled);
        recordAudit("BOOKING_CANCELLED", actor, {
          eventId: booking.eventId,
          bookingId: booking.id,
          releasedSeats: released.releasedSeats,
        });
        let refundCents = 0;
        if (existing.paidAt) {
          const alreadyRefunded = existing.refundedCents ?? 0;
          refundCents = existing.totalCents - alreadyRefunded;
          const refunded = transitionBooking(booking, BookingStatus.REFUNDED, {
            at: cancelledAt,
          });
          booking = await repository.updateBooking(current.id, {
            ...refunded,
            refundedCents: alreadyRefunded + refundCents,
          });
          recordAudit("BOOKING_REFUNDED", actor, {
            bookingId: booking.id,
            amountCents: refundCents,
          });
        }
        const promotions = await promoteAvailableWaitlist(
          booking.eventId,
          actor
        );
        return {
          ...released,
          booking,
          refundCents,
          promotions,
        };
      },
    });
    return value;
  }

  async function joinWaitlist(
    payload,
    {
      actor = {
        role: Roles.ATTENDEE,
        actorId: payload?.attendeeName ?? "attendee",
      },
      idempotencyKey = null,
    } = {}
  ) {
    authorizeAction(actor, Actions.WAITLIST_JOIN);
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/events/${payload.eventId}/waitlist`,
      key: idempotencyKey,
      payload,
      fn: async () => {
        getEventById(payload.eventId, { actor });
        const result = await repository.joinWaitlist(payload);
        recordAudit("WAITLIST_JOINED", actor, {
          eventId: payload.eventId,
          waitlistEntryId: result.entry.id,
        });
        return result;
      },
    });
    return value;
  }

  async function expireHolds(
    { at = clock(), olderThanMs = null } = {},
    { actor = { role: Roles.OPERATOR, actorId: "operator" } } = {}
  ) {
    authorizeAction(actor, Actions.HOLD_SWEEP);
    const atMs = typeof at === "number" ? at : Date.parse(at);
    if (!Number.isFinite(atMs)) {
      throw new DomainError(ErrorCodes.VALIDATION, "Invalid expiration time.");
    }
    if (
      olderThanMs !== null &&
      (!Number.isInteger(olderThanMs) || olderThanMs < 0)
    ) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        "olderThanMs must be a non-negative integer."
      );
    }
    const sweptAt = timestamp(atMs);
    const expired = [];
    for (const booking of repository.listBookings()) {
      if (
        booking.status !== BookingStatus.HELD ||
        (olderThanMs === null
          ? !booking.expiresAt || Date.parse(booking.expiresAt) > atMs
          : !booking.createdAt ||
            Date.parse(booking.createdAt) > atMs - olderThanMs)
      ) {
        continue;
      }
      const updated = transitionBooking(booking, BookingStatus.EXPIRED, {
        at: sweptAt,
      });
      await repository.cancelBooking(booking.id);
      const expiredBooking = await repository.updateBooking(booking.id, updated);
      expired.push(expiredBooking);
      recordAudit("HOLD_EXPIRED", actor, {
        eventId: booking.eventId,
        bookingId: booking.id,
        releasedSeats: booking.quantity,
      });
      await promoteAvailableWaitlist(booking.eventId, actor, atMs);
    }
    const releasedSeats = expired.reduce(
      (total, booking) => total + booking.quantity,
      0
    );
    return {
      expired,
      bookings: expired,
      count: expired.length,
      expiredCount: expired.length,
      releasedSeats,
      sweptAt,
    };
  }

  async function refundBooking(
    idOrRef,
    { amountCents } = {},
    {
      actor = { role: Roles.ORGANIZER, actorId: "org_default" },
      idempotencyKey = null,
    } = {}
  ) {
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/bookings/${idOrRef}/refund`,
      key: idempotencyKey,
      payload: { amountCents: amountCents ?? null },
      fn: async () => {
        const existing = repository.findBookingByIdOrRef(idOrRef);
        if (!existing) {
          throw new DomainError(
            ErrorCodes.NOT_FOUND,
            `Booking not found: ${idOrRef}`
          );
        }
        authorizeAction(actor, Actions.BOOKING_REFUND, { booking: existing });
        if (!existing.paidAt) {
          throw new DomainError(
            ErrorCodes.INVALID_TRANSITION,
            "Only paid bookings can be refunded."
          );
        }
        const alreadyRefunded = existing.refundedCents ?? 0;
        const remaining = existing.totalCents - alreadyRefunded;
        const refundCents = amountCents ?? remaining;
        if (
          !Number.isInteger(refundCents) ||
          refundCents <= 0 ||
          refundCents > remaining
        ) {
          throw new DomainError(
            ErrorCodes.VALIDATION,
            "amountCents must be a positive whole-cent amount no greater than the remaining refundable balance."
          );
        }
        const refundedCents = alreadyRefunded + refundCents;
        const refundedAt = timestamp();
        const refunded =
          refundedCents === existing.totalCents
            ? transitionBooking(existing, BookingStatus.REFUNDED, {
                at: refundedAt,
              })
            : {
                ...existing,
                lastRefundAt: refundedAt,
              };
        const booking = await repository.updateBooking(existing.id, {
          ...refunded,
          refundedCents,
        });
        recordAudit("BOOKING_REFUNDED", actor, {
          bookingId: booking.id,
          amountCents: refundCents,
        });
        return { booking, refundCents };
      },
    });
    return value;
  }

  function getRevenueSummary(
    { actor = { role: Roles.OPERATOR, actorId: "operator" } } = {}
  ) {
    authorizeAction(actor, Actions.REVENUE_READ);
    const bookings = repository.listBookings();
    const grossCents = bookings.reduce((sum, booking) => {
      const captured =
        booking.paidAt ||
        [BookingStatus.PAID, BookingStatus.REFUNDED].includes(booking.status);
      return sum + (captured ? booking.totalCents : 0);
    }, 0);
    const refundedCents = bookings.reduce(
      (sum, booking) =>
        sum +
        (booking.refundedCents ??
          (booking.status === BookingStatus.REFUNDED
            ? booking.totalCents
            : 0)),
      0
    );
    return {
      grossCents,
      refundedCents,
      netCents: grossCents - refundedCents,
    };
  }

  function getEventSummary(
    eventId,
    { actor = { role: Roles.ORGANIZER, actorId: "org_default" } } = {}
  ) {
    const event = repository.findEventById(eventId);
    if (!event) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    authorizeAction(actor, Actions.BOOKING_LIST_EVENT, { event });

    const tiers = repository.listTiersByEvent(eventId);
    const bookings = repository
      .listBookings()
      .filter((booking) => booking.eventId === eventId);
    const grossCents = bookings.reduce(
      (total, booking) =>
        total +
        (booking.paidAt ||
        [BookingStatus.PAID, BookingStatus.REFUNDED].includes(booking.status)
          ? booking.totalCents
          : 0),
      0
    );
    const refundedCents = bookings.reduce(
      (total, booking) =>
        total +
        (booking.refundedCents ??
          (booking.status === BookingStatus.REFUNDED
            ? booking.totalCents
            : 0)),
      0
    );
    const totalCapacity = tiers.reduce(
      (total, tier) => total + tier.capacity,
      0
    );
    const availableSeats = tiers.reduce(
      (total, tier) => total + tier.availableSeats,
      0
    );

    return {
      eventId: event.id,
      title: event.title,
      tierCount: tiers.length,
      totalCapacity,
      availableSeats,
      heldOrBookedSeats: Math.max(0, totalCapacity - availableSeats),
      bookingCount: bookings.length,
      grossCents,
      refundedCents,
      netCents: grossCents - refundedCents,
      nextInWaitlist: repository.peekNextWaitlist(eventId),
    };
  }

  function getAuditEvents(
    { actor = { role: Roles.OPERATOR, actorId: "operator" } } = {}
  ) {
    authorizeAction(actor, Actions.OPERATIONS_READ);
    return auditEvents.map((event) => ({ ...event }));
  }

  async function flushPersistence(
    { actor = { role: Roles.OPERATOR, actorId: "operator" } } = {}
  ) {
    authorizeAction(actor, Actions.PERSISTENCE_FLUSH);
    if (typeof repository.flush === "function") {
      await repository.flush();
    }
    recordAudit("PERSISTENCE_FLUSHED", actor);
    return { flushed: true };
  }

  function getWaitlist(
    eventId,
    { actor = { role: Roles.ORGANIZER, actorId: "org_default" } } = {}
  ) {
    authorizeAction(actor, Actions.EVENT_READ);
    return repository.listWaitlist(eventId);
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
    {
      actor = { role: Roles.ORGANIZER, actorId: "org_default" },
      idempotencyKey = null,
    } = {}
  ) {
    const event = repository.findEventById(eventId);
    if (!event) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    const authorizedActor = authorizeAction(actor, Actions.WAITLIST_PROMOTE, {
      event,
    });
    const { value } = await idempotencyStore.execute({
      scope: `POST:/api/events/${eventId}/waitlist/promote`,
      key: idempotencyKey,
      payload: { eventId },
      fn: async () => {
        const result = await repository.promoteNextWaitlist(eventId);
        if (!result) {
          throw new DomainError(
            ErrorCodes.NOT_FOUND,
            `No waitlisted attendees for event ${eventId}.`
          );
        }
        const createdAt = timestamp();
        const booking = await repository.updateBooking(result.booking.id, {
          status: BookingStatus.HELD,
          ownerId: result.entry.attendeeName,
          createdAt,
          expiresAt: timestamp(Date.parse(createdAt) + holdDurationMs),
          refundedCents: 0,
          promotedFromWaitlist: true,
        });
        recordAudit("WAITLIST_PROMOTED", authorizedActor, {
          eventId,
          bookingId: booking.id,
          entryId: result.entry.id,
        });
        return {
          promotedEntry: result.entry,
          booking,
          nextInWaitlist: repository.peekNextWaitlist(eventId),
        };
      },
    });
    return value;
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

    if (
      booking.status === BookingStatus.CANCELLED ||
      booking.status === BookingStatus.EXPIRED ||
      booking.status === BookingStatus.REFUNDED
    ) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        `Booking ${booking.reference} is not valid for scanning.`
      );
    }

    if (scannedTickets.has(booking.reference)) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        `Ticket ${booking.reference} has already been scanned.`
      );
    }

    scannedTickets.add(booking.reference);
    recordAudit("TICKET_SCANNED", actor, {
      eventId: booking.eventId,
      bookingId: booking.id,
      reference: booking.reference,
    });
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
    addTicketTier,
    updateTier,
    publishEvent,
    unpublishEvent,
    getTiersForEvent,
    createBooking,
    getBooking,
    getOwnBookings,
    getBookingsForEvent,
    markBookingPaid,
    cancelBooking,
    joinWaitlist,
    promoteNextWaitlist,
    expireHolds,
    refundBooking,
    getRevenueSummary,
    getEventSummary,
    getAuditEvents,
    flushPersistence,
    getWaitlist,
    getNextWaitlist,
    scanTicketAtDoor,
  };
}
