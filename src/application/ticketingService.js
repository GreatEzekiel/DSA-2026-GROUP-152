import { createInMemoryRepository } from "../infrastructure/inMemoryRepository.js";
import {
  comparators,
  filterEvents,
  mergeSort,
  searchEvents,
} from "../domain/searchSort.js";
import { BookingStatus, transitionBooking } from "./bookingStateMachine.js";
import { DomainError, ErrorCodes } from "../domain/errors.js";

/* Application service receiving `repository` via dependency injection.
 * Goal: orchestrate queries, filtering, merge sorting, bookings, waitlist,
 * and state transitions in one reusable application layer. */
export function createTicketingService({
  repository = createInMemoryRepository(),
} = {}) {
  function createEvent(payload) {
    return repository.createEvent(payload);
  }

  function getEvents({
    query = "",
    venue = null,
    availableOnly = false,
    minPriceCents = null,
    maxPriceCents = null,
    sortBy = "byTitleAsc",
  } = {}) {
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

  function getEventById(eventId) {
    const ev = repository.findEventById(eventId);
    if (!ev) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    return ev;
  }

  function addTier(payload) {
    return repository.addTier(payload);
  }

  function getTiersForEvent(eventId) {
    return repository.listTiersByEvent(eventId);
  }

  function createBooking(payload) {
    return repository.bookTickets(payload);
  }

  function getBooking(idOrRef) {
    const found = repository.findBookingByIdOrRef(idOrRef);
    if (!found) {
      throw new DomainError(
        ErrorCodes.NOT_FOUND,
        `Booking not found: ${idOrRef}`
      );
    }
    return found;
  }

  function markBookingPaid(idOrRef, { at = new Date().toISOString() } = {}) {
    const existing = getBooking(idOrRef);
    const normalized =
      existing.status === "CONFIRMED"
        ? { ...existing, status: BookingStatus.HELD }
        : existing;
    return transitionBooking(normalized, BookingStatus.PAID, { at });
  }

  function cancelBooking(idOrRef) {
    return repository.cancelBooking(idOrRef);
  }

  function joinWaitlist(payload) {
    return repository.joinWaitlist(payload);
  }

  function getNextWaitlist(eventId) {
    return repository.peekNextWaitlist(eventId);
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
  };
}