import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { createStore } from "../domain/inventory.js";
import { DomainError, ErrorCodes } from "../domain/errors.js";

export function createFileRepository({ filePath, store = createStore() } = {}) {
  if (typeof filePath !== "string" || filePath.trim().length === 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "filePath must be a non-empty string."
    );
  }

  const resolvedPath = path.resolve(filePath);
  const eventIndex = new Map();
  const tierIndex = new Map();
  const bookingIndex = new Map();
  const bookingReferenceIndex = new Map();
  const waitlistIndex = new Map();
  const eventDomainIds = new Map();
  const eventExternalIds = new Map();
  const tierDomainIds = new Map();
  const tierExternalIds = new Map();
  const bookingDomainIds = new Map();
  const waitlistDomainIds = new Map();
  const waitlistExternalIds = new Map();
  let writeTail = Promise.resolve();

  function externalId(domainId, reverseMapping) {
    return reverseMapping.get(domainId) ?? domainId;
  }

  function findBookingRecord(idOrRef) {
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

  function toExternalBooking(booking) {
    return {
      ...booking,
      eventId: externalId(booking.eventId, eventExternalIds),
      tierId: externalId(booking.tierId, tierExternalIds),
    };
  }

  function toExternalWaitlistEntry(entry) {
    return {
      ...entry,
      id: externalId(entry.id, waitlistExternalIds),
      eventId: externalId(entry.eventId, eventExternalIds),
      tierId: entry.tierId
        ? externalId(entry.tierId, tierExternalIds)
        : null,
    };
  }

  function queueFlush() {
    const write = async () => {
      await fs.mkdir(path.dirname(resolvedPath), { recursive: true });
      const snapshot = {
        version: 2,
        savedAt: new Date().toISOString(),
        events: Array.from(eventIndex.values()),
        tiers: Array.from(tierIndex.values()),
        bookings: Array.from(bookingIndex.values()),
        waitlists: Array.from(waitlistIndex.entries()).map(([eventId, entries]) => ({
          eventId,
          entries,
        })),
      };
      const tmpPath = `${resolvedPath}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmpPath, JSON.stringify(snapshot, null, 2), "utf8");
      await fs.rename(tmpPath, resolvedPath);
    };
    const currentWrite = writeTail.then(write, write);
    writeTail = currentWrite.then(
      () => undefined,
      () => undefined
    );
    return currentWrite;
  }

  function replayIntoStore(snapshot) {
    eventIndex.clear();
    tierIndex.clear();
    bookingIndex.clear();
    bookingReferenceIndex.clear();
    waitlistIndex.clear();
    eventDomainIds.clear();
    eventExternalIds.clear();
    tierDomainIds.clear();
    tierExternalIds.clear();
    bookingDomainIds.clear();
    waitlistDomainIds.clear();
    waitlistExternalIds.clear();

    const events = Array.isArray(snapshot?.events) ? snapshot.events : [];
    const tiers = Array.isArray(snapshot?.tiers) ? snapshot.tiers : [];
    const bookings = Array.isArray(snapshot?.bookings) ? snapshot.bookings : [];
    const waitlists = Array.isArray(snapshot?.waitlists) ? snapshot.waitlists : [];

    for (const event of events) {
      const hydrated = store.createEvent({
        title: event.title,
        city: event.city ?? "",
        venue: event.venue,
        startsAt: event.startsAt ?? null,
        published: event.published ?? false,
        organizerId: event.organizerId ?? null,
      });
      eventDomainIds.set(event.id, hydrated.id);
      eventExternalIds.set(hydrated.id, event.id);
      eventIndex.set(event.id, { ...event, tierIds: [] });
    }

    for (const tier of tiers) {
      const eventId = eventDomainIds.get(tier.eventId);
      if (!eventId) continue;
      const hydrated = store.addTier({
        eventId,
        name: tier.name,
        priceCents: tier.priceCents,
        capacity: tier.capacity,
      });
      tierDomainIds.set(tier.id, hydrated.id);
      tierExternalIds.set(hydrated.id, tier.id);
      tierIndex.set(tier.id, { ...tier, eventId: tier.eventId });
      eventIndex.get(tier.eventId)?.tierIds.push(tier.id);
    }

    for (const booking of bookings) {
      const eventId = eventDomainIds.get(booking.eventId);
      const tierId = tierDomainIds.get(booking.tierId);
      if (!eventId || !tierId) continue;
      const hydrated = store.bookTickets({
        eventId,
        tierId,
        attendeeName: booking.attendeeName,
        quantity: booking.quantity,
      });
      bookingDomainIds.set(booking.id, hydrated.id);
      if (
        booking.cancelledAt ||
        booking.expiredAt ||
        booking.status === "CANCELLED" ||
        booking.status === "EXPIRED"
      ) {
        store.cancelBooking(hydrated.id);
      }
      bookingIndex.set(booking.id, { ...booking });
      bookingReferenceIndex.set(booking.reference.toUpperCase(), booking.id);
    }

    for (const waitlist of waitlists) {
      const eventId = eventDomainIds.get(waitlist.eventId);
      if (!eventId) continue;
      const externalEntries = [];
      for (const entry of Array.isArray(waitlist.entries) ? waitlist.entries : []) {
        const tierId = entry.tierId
          ? tierDomainIds.get(entry.tierId) ?? null
          : null;
        const hydrated = store.joinWaitlist({
          eventId,
          tierId,
          attendeeName: entry.attendeeName,
          quantity: entry.quantity,
        });
        waitlistDomainIds.set(entry.id, hydrated.entry.id);
        waitlistExternalIds.set(hydrated.entry.id, entry.id);
        externalEntries.push({ ...entry, eventId: waitlist.eventId });
      }
      waitlistIndex.set(waitlist.eventId, externalEntries);
    }
  }

  async function load() {
    try {
      const raw = await fs.readFile(resolvedPath, "utf8");
      replayIntoStore(JSON.parse(raw));
      return { loaded: true, filePath: resolvedPath };
    } catch (err) {
      if (err?.code === "ENOENT") {
        return { loaded: false, filePath: resolvedPath };
      }
      throw err;
    }
  }

  async function createEvent(input) {
    const created = store.createEvent(input);
    const event = { ...created, tierIds: [] };
    eventDomainIds.set(event.id, event.id);
    eventExternalIds.set(event.id, event.id);
    eventIndex.set(event.id, event);
    waitlistIndex.set(event.id, []);
    await queueFlush();
    return { ...event, tierIds: [] };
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

  async function updateEvent(eventId, updates) {
    const current = findEventById(eventId);
    if (!current) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    const updated = { ...current, ...updates };
    eventIndex.set(eventId, updated);
    await queueFlush();
    return { ...updated, tierIds: [...updated.tierIds] };
  }

  function listEvents() {
    return Array.from(eventIndex.values()).map((event) => {
      const tiers = listTiersByEvent(event.id);
      return {
        ...event,
        tierIds: [...event.tierIds],
        tiers,
        availableSeats: tiers.reduce((sum, tier) => sum + tier.availableSeats, 0),
        priceCents:
          tiers.length > 0
            ? Math.min(...tiers.map((tier) => tier.priceCents))
            : 0,
      };
    });
  }

  async function addTier(input) {
    const event = findEventById(input.eventId);
    if (!event) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${input.eventId}`);
    }
    const created = store.addTier({
      ...input,
      eventId: eventDomainIds.get(event.id),
    });
    const tier = { ...created, eventId: event.id };
    tierDomainIds.set(tier.id, tier.id);
    tierExternalIds.set(tier.id, tier.id);
    tierIndex.set(tier.id, tier);
    eventIndex.get(event.id).tierIds.push(tier.id);
    await queueFlush();
    return { ...tier };
  }

  async function updateTier(tierId, updates) {
    const current = findTierById(tierId);
    if (!current) {
      throw new DomainError(
        ErrorCodes.NOT_FOUND,
        `Ticket tier not found: ${tierId}`
      );
    }
    const updated = store.updateTier(
      tierDomainIds.get(tierId) ?? tierId,
      updates
    );
    const tier = {
      ...current,
      ...updated,
      id: current.id,
      eventId: current.eventId,
    };
    tierIndex.set(tier.id, tier);
    await queueFlush();
    return { ...tier };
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
    const availability = store.getTierAvailability(
      tierDomainIds.get(found.id) ?? found.id
    );
    return {
      ...found,
      availableSeats: availability.availableSeats,
      soldOut: availability.soldOut,
    };
  }

  function listTiersByEvent(eventId) {
    const event = findEventById(eventId);
    if (!event) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    return event.tierIds.map((id) => findTierById(id)).filter(Boolean);
  }

  async function bookTickets(input) {
    const booking = store.bookTickets({
      ...input,
      eventId: eventDomainIds.get(input.eventId) ?? input.eventId,
      tierId: tierDomainIds.get(input.tierId) ?? input.tierId,
    });
    const externalBooking = toExternalBooking(booking);
    bookingDomainIds.set(externalBooking.id, booking.id);
    bookingIndex.set(externalBooking.id, externalBooking);
    bookingReferenceIndex.set(externalBooking.reference.toUpperCase(), externalBooking.id);
    await queueFlush();
    return { ...externalBooking };
  }

  function findBookingByIdOrRef(idOrRef) {
    const found = findBookingRecord(idOrRef);
    return found ? { ...found } : null;
  }

  async function updateBooking(idOrRef, updates) {
    const current = findBookingRecord(idOrRef);
    if (!current) {
      throw new DomainError(
        ErrorCodes.NOT_FOUND,
        `Booking not found: ${idOrRef}`
      );
    }
    const updated = { ...current, ...updates };
    bookingIndex.set(updated.id, updated);
    bookingReferenceIndex.set(updated.reference.toUpperCase(), updated.id);
    await queueFlush();
    return { ...updated };
  }

  async function cancelBooking(idOrRef) {
    const current = findBookingRecord(idOrRef);
    if (!current) {
      throw new DomainError(
        ErrorCodes.NOT_FOUND,
        `Booking not found: ${idOrRef}`
      );
    }
    const result = store.cancelBooking(
      bookingDomainIds.get(current.id) ?? current.id
    );
    const booking = { ...current, status: "CANCELLED", cancelledAt: result.booking.cancelledAt };
    bookingIndex.set(booking.id, booking);
    await queueFlush();
    return {
      ...result,
      booking: { ...booking },
      nextInWaitlist: result.nextInWaitlist
        ? toExternalWaitlistEntry(result.nextInWaitlist)
        : null,
    };
  }

  async function joinWaitlist(input) {
    const result = store.joinWaitlist({
      ...input,
      eventId: eventDomainIds.get(input.eventId) ?? input.eventId,
      tierId: input.tierId
        ? tierDomainIds.get(input.tierId) ?? input.tierId
        : null,
    });
    const entry = toExternalWaitlistEntry(result.entry);
    waitlistDomainIds.set(entry.id, result.entry.id);
    waitlistExternalIds.set(result.entry.id, entry.id);
    const list = waitlistIndex.get(entry.eventId) ?? [];
    list.push(entry);
    waitlistIndex.set(entry.eventId, list);
    await queueFlush();
    return { entry: { ...entry }, position: result.position };
  }

  async function promoteNextWaitlist(eventId) {
    const result = store.promoteNextWaitlist(
      eventDomainIds.get(eventId) ?? eventId
    );
    if (!result) return null;
    const entry = toExternalWaitlistEntry(result.entry);
    const list = waitlistIndex.get(eventId) ?? [];
    waitlistIndex.set(
      eventId,
      list.filter((item) => item.id !== entry.id)
    );
    const booking = toExternalBooking(result.booking);
    bookingDomainIds.set(booking.id, result.booking.id);
    bookingIndex.set(booking.id, booking);
    bookingReferenceIndex.set(booking.reference.toUpperCase(), booking.id);
    await queueFlush();
    return { entry, booking: { ...booking } };
  }

  function listBookings() {
    return Array.from(bookingIndex.values()).map((booking) => ({ ...booking }));
  }

  function listWaitlist(eventId) {
    if (!eventIndex.has(eventId)) {
      throw new DomainError(ErrorCodes.NOT_FOUND, `Event not found: ${eventId}`);
    }
    return (waitlistIndex.get(eventId) ?? []).map((entry) => ({ ...entry }));
  }

  function peekNextWaitlist(eventId) {
    return listWaitlist(eventId)[0] ?? null;
  }

  async function flush() {
    await queueFlush();
  }

  return {
    filePath: resolvedPath,
    load,
    flush,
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
    updateBooking,
    listBookings,
    cancelBooking,
    promoteNextWaitlist,
    joinWaitlist,
    listWaitlist,
    peekNextWaitlist,
  };
}
