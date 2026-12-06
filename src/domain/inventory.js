import { DomainError, ErrorCodes } from "./errors.js";
import { newId, newReference } from "./ids.js";
import { Queue } from "./waitlistQueue.js";

const MIN_TICKETS_PER_BOOKING = 1;
const MAX_TICKETS_PER_BOOKING = 10;

function assertNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      `${fieldName} must be a non-empty string.`
    );
  }
  return value.trim();
}

function assertWholeCents(amount, fieldName) {
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      `${fieldName} must be a non-negative integer representing whole cents.`
    );
  }
  return amount;
}

function assertPositiveInt(value, fieldName) {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      `${fieldName} must be a positive integer.`
    );
  }
  return value;
}

export function createStore() {
  const events = new Map();
  const tiers = new Map();
  const bookingsById = new Map();
  const bookingsByReference = new Map();
  const waitlistsByEventId = new Map();

  function getEventOrThrow(eventId) {
    const id = assertNonEmptyString(eventId, "eventId");
    const event = events.get(id);
    if (!event) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${id}`);
    }
    return event;
  }

  function getTierOrThrow(tierId) {
    const id = assertNonEmptyString(tierId, "tierId");
    const tier = tiers.get(id);
    if (!tier) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Ticket tier not found: ${id}`);
    }
    return tier;
  }

  function getOrCreateWaitlist(eventId) {
    let queue = waitlistsByEventId.get(eventId);
    if (!queue) {
      queue = new Queue();
      waitlistsByEventId.set(eventId, queue);
    }
    return queue;
  }

  function createEvent({
    title,
    city = "",
    venue = "",
    startsAt = null,
    published = false,
    organizerId = null,
  } = {}) {
    const cleanTitle = assertNonEmptyString(title, "title");
    const cleanVenue = typeof venue === "string" ? venue.trim() : "";

    const event = {
      id: newId("evt"),
      title: cleanTitle,
      city: typeof city === "string" ? city.trim() : "",
      venue: cleanVenue,
      startsAt,
      published: published === true,
      organizerId,
      tierIds: [],
      createdAt: new Date().toISOString(),
    };

    events.set(event.id, event);
    waitlistsByEventId.set(event.id, new Queue());
    return { ...event, tierIds: [...event.tierIds] };
  }

  function addTier({ eventId, name, priceCents, capacity }) {
    const event = getEventOrThrow(eventId);
    const cleanName = assertNonEmptyString(name, "name");
    const price = assertWholeCents(priceCents, "priceCents");
    const totalSeats = assertPositiveInt(capacity, "capacity");

    const tier = {
      id: newId("tier"),
      eventId: event.id,
      name: cleanName,
      priceCents: price,
      capacity: totalSeats,
      availableSeats: totalSeats,
    };

    tiers.set(tier.id, tier);
    event.tierIds.push(tier.id);
    return { ...tier };
  }

  function bookTickets({ eventId, tierId, attendeeName, quantity }) {
    const event = getEventOrThrow(eventId);
    const tier = getTierOrThrow(tierId);
    if (tier.eventId !== event.id) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        `Tier ${tier.id} does not belong to event ${event.id}.`
      );
    }

    const cleanAttendee = assertNonEmptyString(attendeeName, "attendeeName");
    const qty = assertPositiveInt(quantity, "quantity");

    if (qty < MIN_TICKETS_PER_BOOKING || qty > MAX_TICKETS_PER_BOOKING) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        `Bookings must be between ${MIN_TICKETS_PER_BOOKING} and ${MAX_TICKETS_PER_BOOKING} tickets.`
      );
    }

    if (tier.availableSeats < qty) {
      throw new DomainError(
        ErrorCodes.SOLD_OUT,
        `Only ${tier.availableSeats} seat(s) available in tier "${tier.name}" (requested ${qty}).`,
        { availableSeats: tier.availableSeats, requested: qty }
      );
    }

    tier.availableSeats -= qty;

    let reference = newReference("TIX");
    while (bookingsByReference.has(reference)) {
      reference = newReference("TIX");
    }

    const booking = {
      id: newId("bkg"),
      reference,
      eventId: event.id,
      tierId: tier.id,
      attendeeName: cleanAttendee,
      quantity: qty,
      unitPriceCents: tier.priceCents,
      totalCents: tier.priceCents * qty,
      status: "CONFIRMED",
      createdAt: new Date().toISOString(),
      cancelledAt: null,
    };

    bookingsById.set(booking.id, booking);
    bookingsByReference.set(booking.reference, booking);
    return { ...booking };
  }

  function cancelBooking(bookingIdOrReference) {
    const key = assertNonEmptyString(bookingIdOrReference, "bookingIdOrReference");
    const booking = bookingsById.get(key) ?? bookingsByReference.get(key);

    if (!booking) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Booking not found: ${key}`);
    }

    if (booking.status === "CANCELLED") {
      throw new DomainError(
        ErrorCodes.ALREADY_CANCELLED,
        `Booking ${booking.reference} has already been cancelled.`
      );
    }

    const tier = getTierOrThrow(booking.tierId);
    const nextAvailable = tier.availableSeats + booking.quantity;
    if (nextAvailable > tier.capacity) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Seat restoration would exceed tier capacity."
      );
    }

    tier.availableSeats = nextAvailable;
    booking.status = "CANCELLED";
    booking.cancelledAt = new Date().toISOString();

    const waitlist = waitlistsByEventId.get(booking.eventId);
    const nextWaitlisted = waitlist ? waitlist.peek() : undefined;

    return {
      booking: { ...booking },
      releasedSeats: booking.quantity,
      availableSeats: tier.availableSeats,
      nextInWaitlist: nextWaitlisted ? { ...nextWaitlisted } : null,
    };
  }

  function findBookingByReference(reference) {
    if (typeof reference !== "string" || reference.trim().length === 0) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        "reference must be a non-empty string."
      );
    }
    const cleanRef = reference.trim().toUpperCase();
    const booking = bookingsByReference.get(cleanRef);
    return booking ? { ...booking } : null;
  }

  function joinWaitlist({ eventId, attendeeName, quantity = 1, tierId = null }) {
    const event = getEventOrThrow(eventId);
    const cleanAttendee = assertNonEmptyString(attendeeName, "attendeeName");
    const qty = assertPositiveInt(quantity, "quantity");

    if (qty < MIN_TICKETS_PER_BOOKING || qty > MAX_TICKETS_PER_BOOKING) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        `Waitlist requests must be between ${MIN_TICKETS_PER_BOOKING} and ${MAX_TICKETS_PER_BOOKING} tickets.`
      );
    }

    let cleanTierId = null;
    if (tierId !== null && tierId !== undefined) {
      const tier = getTierOrThrow(tierId);
      if (tier.eventId !== event.id) {
        throw new DomainError(
          ErrorCodes.VALIDATION,
          `Tier ${tier.id} does not belong to event ${event.id}.`
        );
      }
      cleanTierId = tier.id;
    }

    const queue = getOrCreateWaitlist(event.id);
    const entry = {
      id: newId("wl"),
      eventId: event.id,
      tierId: cleanTierId,
      attendeeName: cleanAttendee,
      quantity: qty,
      joinedAt: new Date().toISOString(),
    };

    queue.enqueue(entry);
    return {
      entry: { ...entry },
      position: queue.size,
    };
  }

  function getTierAvailability(tierId) {
    const tier = getTierOrThrow(tierId);
    return {
      tierId: tier.id,
      name: tier.name,
      priceCents: tier.priceCents,
      capacity: tier.capacity,
      availableSeats: tier.availableSeats,
      soldOut: tier.availableSeats === 0,
    };
  }

  function peekNextWaitlist(eventId) {
    const event = getEventOrThrow(eventId);
    const queue = waitlistsByEventId.get(event.id);
    const next = queue?.peek();
    return next ? { ...next } : null;
  }

  function listWaitlist(eventId) {
    const event = getEventOrThrow(eventId);
    const queue = waitlistsByEventId.get(event.id);
    return (queue?.toArray() ?? []).map((entry) => ({ ...entry }));
  }

  function promoteNextWaitlist(eventId) {
    const event = getEventOrThrow(eventId);
    const queue = waitlistsByEventId.get(event.id);
    const entry = queue?.peek();
    if (!entry) return null;

    const candidateTiers = entry.tierId
      ? [getTierOrThrow(entry.tierId)]
      : event.tierIds.map((id) => getTierOrThrow(id));
    const tier = candidateTiers.find(
      (candidate) =>
        candidate.eventId === event.id && candidate.availableSeats >= entry.quantity
    );
    if (!tier) return null;

    queue.dequeue();
    const booking = bookTickets({
      eventId: event.id,
      tierId: tier.id,
      attendeeName: entry.attendeeName,
      quantity: entry.quantity,
    });
    return { entry: { ...entry }, booking };
  }

  return {
    createEvent,
    addTier,
    bookTickets,
    cancelBooking,
    findBookingByReference,
    joinWaitlist,
    getTierAvailability,
    peekNextWaitlist,
    listWaitlist,
    promoteNextWaitlist,
  };
}