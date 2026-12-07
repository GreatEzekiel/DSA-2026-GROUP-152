import { createStore } from "../domain/inventory.js";
import { DomainError, ErrorCodes } from "../domain/errors.js";

/* In-memory repository wrapping the Build 1 domain store with explicit
 * collection accessors so higher layers depend on a clean repository contract. */
export function createInMemoryRepository({ store = createStore() } = {}) {
  /* Track created events, tiers, and bookings for listing and detail lookup
   * while delegating all capacity, money, and FIFO queue invariants to `store`. */
  const eventIndex = new Map();
  const tierIndex = new Map();
  const bookingIndex = new Map();
  const bookingReferenceIndex = new Map();

  function createEvent(input) {
    const created = store.createEvent(input);
    eventIndex.set(created.id, { ...created });
    return { ...created, tierIds: [...created.tierIds] };
  }

  function findEventById(eventId) {
    if (typeof eventId !== "string" || eventId.trim().length === 0) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        "eventId must be a non-empty string."
      );
    }
    const found = eventIndex.get(eventId.trim());
    return found ? { ...found, tierIds: [...found.tierIds] } : null;
  }

  function updateEvent(eventId, updates) {
    const current = eventIndex.get(eventId);
    if (!current) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    const updated = { ...current, ...updates };
    eventIndex.set(eventId, updated);
    return { ...updated, tierIds: [...updated.tierIds] };
  }

  function listEvents() {
    return Array.from(eventIndex.values()).map((ev) => {
      const tiers = listTiersByEvent(ev.id);
      const availableSeats = tiers.reduce((sum, t) => sum + t.availableSeats, 0);
      const minPriceCents =
        tiers.length > 0 ? Math.min(...tiers.map((t) => t.priceCents)) : 0;
      return {
        ...ev,
        tierIds: [...ev.tierIds],
        tiers,
        availableSeats,
        priceCents: minPriceCents,
      };
    });
  }

  function addTier(input) {
    const created = store.addTier(input);
    tierIndex.set(created.id, { ...created });
    const parent = eventIndex.get(created.eventId);
    if (parent && !parent.tierIds.includes(created.id)) {
      parent.tierIds.push(created.id);
    }
    return { ...created };
  }

  function updateTier(tierId, updates) {
    const updated = store.updateTier(tierId, updates);
    tierIndex.set(updated.id, { ...updated });
    return { ...updated };
  }

  function findTierById(tierId) {
    if (typeof tierId !== "string" || tierId.trim().length === 0) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        "tierId must be a non-empty string."
      );
    }
    const found = tierIndex.get(tierId.trim());
    if (!found) return null;
    const avail = store.getTierAvailability(found.id);
    return {
      ...found,
      availableSeats: avail.availableSeats,
      soldOut: avail.soldOut,
    };
  }

  function listTiersByEvent(eventId) {
    const ev = findEventById(eventId);
    if (!ev) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    return ev.tierIds.map((id) => findTierById(id)).filter(Boolean);
  }

  function bookTickets(input) {
    const booking = store.bookTickets(input);
    bookingIndex.set(booking.id, { ...booking });
    bookingReferenceIndex.set(booking.reference.toUpperCase(), booking.id);
    const avail = store.getTierAvailability(booking.tierId);
    const cachedTier = tierIndex.get(booking.tierId);
    if (cachedTier) {
      tierIndex.set(booking.tierId, {
        ...cachedTier,
        availableSeats: avail.availableSeats,
      });
    }
    return { ...booking };
  }

  function getBookingRecord(idOrRef) {
    if (typeof idOrRef !== "string" || idOrRef.trim().length === 0) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        "booking identifier must be a non-empty string."
      );
    }
    const clean = idOrRef.trim();
    const id = bookingIndex.has(clean)
      ? clean
      : bookingReferenceIndex.get(clean.toUpperCase());
    return id ? bookingIndex.get(id) ?? null : null;
  }

  function findBookingByIdOrRef(idOrRef) {
    const found = getBookingRecord(idOrRef);
    if (found) return { ...found };
    const byRef = store.findBookingByReference(idOrRef);
    return byRef ? { ...byRef } : null;
  }

  function cancelBooking(idOrRef) {
    const result = store.cancelBooking(idOrRef);
    const current = getBookingRecord(idOrRef) ?? result.booking;
    const booking = { ...current, ...result.booking };
    bookingIndex.set(booking.id, booking);
    const cachedTier = tierIndex.get(result.booking.tierId);
    if (cachedTier) {
      tierIndex.set(result.booking.tierId, {
        ...cachedTier,
        availableSeats: result.availableSeats,
      });
    }
    return { ...result, booking: { ...booking } };
  }

  function joinWaitlist(input) {
    return store.joinWaitlist(input);
  }

  function promoteNextWaitlist(eventId) {
    const result = store.promoteNextWaitlist(eventId);
    if (!result) return null;
    bookingIndex.set(result.booking.id, { ...result.booking });
    bookingReferenceIndex.set(result.booking.reference.toUpperCase(), result.booking.id);
    const cachedTier = tierIndex.get(result.booking.tierId);
    if (cachedTier) {
      const availability = store.getTierAvailability(result.booking.tierId);
      tierIndex.set(result.booking.tierId, {
        ...cachedTier,
        availableSeats: availability.availableSeats,
      });
    }
    return result;
  }

  function updateBooking(idOrRef, updates) {
    const current = getBookingRecord(idOrRef);
    if (!current) {
      throw new DomainError(
        ErrorCodes.NOT_FOUND,
        `Booking not found: ${idOrRef}`
      );
    }
    const updated = { ...current, ...updates };
    bookingIndex.set(updated.id, updated);
    bookingReferenceIndex.set(updated.reference.toUpperCase(), updated.id);
    return { ...updated };
  }

  function listBookings() {
    return Array.from(bookingIndex.values()).map((booking) => ({ ...booking }));
  }

  function listWaitlist(eventId) {
    return store.listWaitlist(eventId);
  }

  function peekNextWaitlist(eventId) {
    return store.peekNextWaitlist(eventId);
  }

  return {
    createEvent,
    findEventById,
    updateEvent,
    listEvents,
    addTier,
    updateTier,
    findTierById,
    listTiersByEvent,
    bookTickets,
    findBookingByIdOrRef,
    cancelBooking,
    promoteNextWaitlist,
    updateBooking,
    listBookings,
    joinWaitlist,
    listWaitlist,
    peekNextWaitlist,
  };
}