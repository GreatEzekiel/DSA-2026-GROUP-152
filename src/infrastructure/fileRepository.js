import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { createStore } from "../domain/inventory.js";
import { DomainError, ErrorCodes } from "../domain/errors.js";

/* File-backed repository that hydrates a Build 1 domain store from a JSON
 * snapshot on disk and atomically flushes changes via temp-file rename.
 * Goal: survive process restarts without leaking file I/O into `src/domain/`. */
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
  const waitlistIndex = new Map();

  /* Write queue serializes disk flushes so concurrent requests never clobber
   * the temporary file or race on rename. */
  let writeChain = Promise.resolve();

  function queueFlush() {
    writeChain = writeChain.then(async () => {
      await fs.mkdir(path.dirname(resolvedPath), { recursive: true });
      const snapshot = {
        version: 1,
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
    });
    return writeChain;
  }

  function replayIntoStore(snapshot) {
    eventIndex.clear();
    tierIndex.clear();
    bookingIndex.clear();
    waitlistIndex.clear();

    const events = Array.isArray(snapshot?.events) ? snapshot.events : [];
    const tiers = Array.isArray(snapshot?.tiers) ? snapshot.tiers : [];
    const bookings = Array.isArray(snapshot?.bookings) ? snapshot.bookings : [];
    const waitlists = Array.isArray(snapshot?.waitlists) ? snapshot.waitlists : [];

    for (const ev of events) {
      const created = store.createEvent({
        title: ev.title,
        venue: ev.venue,
        startsAt: ev.startsAt ?? null,
      });
      eventIndex.set(created.id, {
        ...created,
        organizerId: ev.organizerId ?? null,
        tierIds: [],
      });
    }

    /* Map old snapshot IDs to newly hydrated store IDs */
    const idMap = new Map();
    const origEvents = Array.isArray(snapshot?.events) ? snapshot.events : [];
    const hydratedEvents = Array.from(eventIndex.values());
    origEvents.forEach((oldEv, idx) => {
      if (hydratedEvents[idx]) {
        idMap.set(oldEv.id, hydratedEvents[idx].id);
      }
    });

    for (const t of tiers) {
      const mappedEventId = idMap.get(t.eventId) ?? t.eventId;
      const createdTier = store.addTier({
        eventId: mappedEventId,
        name: t.name,
        priceCents: t.priceCents,
        capacity: t.capacity,
      });
      idMap.set(t.id, createdTier.id);
      tierIndex.set(createdTier.id, { ...createdTier });
      const parent = eventIndex.get(mappedEventId);
      if (parent && !parent.tierIds.includes(createdTier.id)) {
        parent.tierIds.push(createdTier.id);
      }
    }

    for (const b of bookings) {
      const mappedEventId = idMap.get(b.eventId) ?? b.eventId;
      const mappedTierId = idMap.get(b.tierId) ?? b.tierId;
      const restoredBooking = store.restoreBooking({
        ...b,
        eventId: mappedEventId,
        tierId: mappedTierId,
        seatAllocationActive: true,
      });
      if (b.status === "CANCELLED" || b.status === "EXPIRED") {
        store.releaseBookingSeats(restoredBooking.id);
        restoredBooking.seatAllocationActive = false;
      }
      const savedBooking = store.updateBooking(restoredBooking);
      bookingIndex.set(savedBooking.id, { ...savedBooking });
      const avail = store.getTierAvailability(mappedTierId);
      const cachedTier = tierIndex.get(mappedTierId);
      if (cachedTier) {
        tierIndex.set(mappedTierId, {
          ...cachedTier,
          availableSeats: avail.availableSeats,
        });
      }
    }

    for (const wl of waitlists) {
      const mappedEventId = idMap.get(wl.eventId) ?? wl.eventId;
      const entries = Array.isArray(wl.entries) ? wl.entries : [];
      const storedEntries = [];
      for (const item of entries) {
        const mappedTierId = item.tierId ? (idMap.get(item.tierId) ?? item.tierId) : null;
        const res = store.joinWaitlist({
          eventId: mappedEventId,
          tierId: mappedTierId,
          attendeeName: item.attendeeName,
          quantity: item.quantity,
        });
        storedEntries.push(res.entry);
      }
      waitlistIndex.set(mappedEventId, storedEntries);
    }
  }

  async function load() {
    try {
      const raw = await fs.readFile(resolvedPath, "utf8");
      const parsed = JSON.parse(raw);
      replayIntoStore(parsed);
      return { loaded: true, filePath: resolvedPath };
    } catch (err) {
      if (err?.code === "ENOENT") {
        return { loaded: false, filePath: resolvedPath };
      }
      throw err;
    }
  }

  function createEvent(input) {
    const created = store.createEvent(input);
    const indexed = {
      ...created,
      organizerId: input?.organizerId ?? null,
      tierIds: [...created.tierIds],
    };
    eventIndex.set(created.id, indexed);
    waitlistIndex.set(created.id, []);
    void queueFlush();
    return { ...indexed, tierIds: [...created.tierIds] };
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
    void queueFlush();
    return { ...created };
  }

  function updateTier(tierId, updates) {
    const updated = store.updateTier(tierId, updates);
    tierIndex.set(updated.id, { ...updated });
    void queueFlush();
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
    const avail = store.getTierAvailability(booking.tierId);
    const cachedTier = tierIndex.get(booking.tierId);
    if (cachedTier) {
      tierIndex.set(booking.tierId, {
        ...cachedTier,
        availableSeats: avail.availableSeats,
      });
    }
    void queueFlush();
    return { ...booking };
  }

  function findBookingByIdOrRef(idOrRef) {
    if (typeof idOrRef !== "string" || idOrRef.trim().length === 0) {
      throw new DomainError(
        ErrorCodes.VALIDATION,
        "booking identifier must be a non-empty string."
      );
    }
    const clean = idOrRef.trim();
    if (bookingIndex.has(clean)) {
      return { ...bookingIndex.get(clean) };
    }
    const byRef = store.findBookingByReference(clean);
    if (byRef) {
      bookingIndex.set(byRef.id, { ...byRef });
      return { ...byRef };
    }
    return null;
  }

  function cancelBooking(idOrRef) {
    const result = store.cancelBooking(idOrRef);
    bookingIndex.set(result.booking.id, { ...result.booking });
    const cachedTier = tierIndex.get(result.booking.tierId);
    if (cachedTier) {
      tierIndex.set(result.booking.tierId, {
        ...cachedTier,
        availableSeats: result.availableSeats,
      });
    }
    void queueFlush();
    return result;
  }

  function updateBooking(booking, { releaseSeats = false } = {}) {
    const releasedSeats = releaseSeats
      ? store.releaseBookingSeats(booking.id)
      : 0;
    const updated = store.updateBooking({
      ...booking,
      seatAllocationActive: releaseSeats
        ? false
        : booking.seatAllocationActive,
    });
    bookingIndex.set(updated.id, { ...updated });
    const cachedTier = tierIndex.get(updated.tierId);
    if (cachedTier) {
      const availability = store.getTierAvailability(updated.tierId);
      tierIndex.set(updated.tierId, {
        ...cachedTier,
        availableSeats: availability.availableSeats,
      });
    }
    void queueFlush();
    return { booking: { ...updated }, releasedSeats };
  }

  function listBookings() {
    return Array.from(bookingIndex.values(), (booking) => ({ ...booking }));
  }

  function joinWaitlist(input) {
    const res = store.joinWaitlist(input);
    const list = waitlistIndex.get(res.entry.eventId) ?? [];
    list.push({ ...res.entry });
    waitlistIndex.set(res.entry.eventId, list);
    void queueFlush();
    return res;
  }

  function peekNextWaitlist(eventId) {
    return store.peekNextWaitlist(eventId);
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
    listEvents,
    addTier,
    updateTier,
    findTierById,
    listTiersByEvent,
    bookTickets,
    findBookingByIdOrRef,
    cancelBooking,
    updateBooking,
    listBookings,
    joinWaitlist,
    peekNextWaitlist,
  };
}