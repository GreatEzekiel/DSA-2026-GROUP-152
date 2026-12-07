import { useCallback, useEffect, useRef, useState } from "react";
import { createMutationHeaders, requestApi } from "./api.js";
import { useToast } from "../common/toastContext.js";

const fieldClass =
  "rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900";
const buttonClass =
  "rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50";

function formatNaira(priceCents) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(priceCents / 100);
}

export default function RestApiPanel({
  baseUrl = "",
  context,
  selectedEvent,
  onEventsChange,
  onExploreEvents,
}) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [city, setCity] = useState("");
  const [venue, setVenue] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [events, setEvents] = useState([]);
  const [selectedEventId, setSelectedEventId] = useState(
    selectedEvent?.id ?? ""
  );
  const [tiers, setTiers] = useState([]);
  const [tierEventId, setTierEventId] = useState("");
  const [tierName, setTierName] = useState("General");
  const [priceNaira, setPriceNaira] = useState("25");
  const [capacity, setCapacity] = useState("20");
  const [quantity, setQuantity] = useState("1");
  const [attendeeName, setAttendeeName] = useState(
    context.displayName ?? ""
  );
  const [bookingRef, setBookingRef] = useState("");
  const [booking, setBooking] = useState(null);
  const bookingIdempotencyRef = useRef(null);
  const [scanResult, setScanResult] = useState(null);
  const [statusText, setStatusText] = useState("");
  const [errorText, setErrorText] = useState("");
  const canManageEvents = ["OPERATOR", "ORGANIZER"].includes(context.role);
  const canBook = context.role !== "STAFF";
  const isStaff = context.role === "STAFF";

  const refreshEvents = useCallback(async () => {
    const data = await requestApi(baseUrl, "/api/events?limit=100", { context });
    const nextEvents = data.events ?? [];
    setEvents(nextEvents);
    onEventsChange?.(nextEvents);
    setSelectedEventId((current) =>
      nextEvents.some((event) => event.id === current)
        ? current
        : (nextEvents[0]?.id ?? "")
    );
    return nextEvents;
  }, [baseUrl, context, onEventsChange]);

  const loadTiers = useCallback(async () => {
    if (!selectedEventId) return;
    const data = await requestApi(
      baseUrl,
      `/api/events/${encodeURIComponent(selectedEventId)}/tiers`,
      { context }
    );
    setTiers(data.tiers ?? []);
    setTierEventId(selectedEventId);
  }, [baseUrl, context, selectedEventId]);

  useEffect(() => {
    if (isStaff) return undefined;
    let active = true;
    requestApi(baseUrl, "/api/events?limit=100", { context })
      .then((data) => {
        if (!active) return;
        const nextEvents = data.events ?? [];
        setEvents(nextEvents);
        onEventsChange?.(nextEvents);
        setSelectedEventId((current) =>
          nextEvents.some((event) => event.id === current)
            ? current
            : (nextEvents[0]?.id ?? "")
        );
      })
      .catch((error) => {
        if (active) setErrorText(error.message);
      });
    return () => {
      active = false;
    };
  }, [baseUrl, context, isStaff, onEventsChange]);

  useEffect(() => {
    if (isStaff) return undefined;
    if (!selectedEventId) return undefined;
    let active = true;
    requestApi(
      baseUrl,
      `/api/events/${encodeURIComponent(selectedEventId)}/tiers`,
      { context }
    )
      .then((data) => {
        if (!active) return;
        setTiers(data.tiers ?? []);
        setTierEventId(selectedEventId);
      })
      .catch((error) => {
        if (active) setErrorText(error.message);
      });
    return () => {
      active = false;
    };
  }, [baseUrl, context, isStaff, selectedEventId]);

  async function runAction(action, successMessage) {
    setErrorText("");
    setStatusText("");
    try {
      const result = await action();
      if (successMessage) {
        const msg = successMessage(result);
        setStatusText(msg);
        toast.success(msg);
      }
      return result;
    } catch (error) {
      setErrorText(error.message);
      toast.error(error.message);
      return null;
    }
  }

  async function handleCreateEvent(event) {
    event.preventDefault();
    const created = await runAction(
      () =>
        requestApi(baseUrl, "/api/events", {
          context,
          headers: createMutationHeaders(context, "create-event"),
          method: "POST",
          body: JSON.stringify({ title, city, venue, startsAt }),
        }),
      ({ event: newEvent }) => `Created "${newEvent.title}".`
    );
    if (!created) return;
    setTitle("");
    setCity("");
    setVenue("");
    setStartsAt("");
    await refreshEvents();
    setSelectedEventId(created.event.id);
  }

  async function handleCreateTier(event) {
    event.preventDefault();
    const result = await runAction(
      () =>
        requestApi(
          baseUrl,
          `/api/events/${encodeURIComponent(selectedEventId)}/tiers`,
          {
            context,
            headers: createMutationHeaders(
              context,
              `add-tier-${selectedEventId}`
            ),
            method: "POST",
            body: JSON.stringify({
              name: tierName,
              priceCents: Math.round(Number(priceNaira) * 100),
              capacity: Number(capacity),
            }),
          }
        ),
      ({ tier }) => `Added ${tier.name} for ${formatNaira(tier.priceCents)}.`
    );
    if (result) await loadTiers();
  }

  async function handleBook(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const tierId = formData.get("tierId");
    const payload = {
      eventId: selectedEventId,
      tierId,
      attendeeName,
      quantity: Number(quantity),
    };
    const fingerprint = JSON.stringify(payload);
    if (bookingIdempotencyRef.current?.fingerprint !== fingerprint) {
      bookingIdempotencyRef.current = {
        fingerprint,
        headers: createMutationHeaders(context, "create-booking"),
      };
    }
    const headers = bookingIdempotencyRef.current.headers;
    const result = await runAction(
      () =>
        requestApi(baseUrl, "/api/bookings", {
          context,
          headers,
          method: "POST",
          body: JSON.stringify(payload),
        }),
      ({ booking: created }) => `Held ${created.reference}.`
    );
    if (result) {
      bookingIdempotencyRef.current = null;
      setBooking(result.booking);
      setBookingRef(result.booking.reference);
      await refreshEvents();
      await loadTiers();
    }
  }

  const currentTiers = tierEventId === selectedEventId ? tiers : [];

  async function handleBookingAction(action) {
    if (!bookingRef.trim()) return;
    const endpoint = `/api/bookings/${encodeURIComponent(bookingRef)}/${action}`;
    const result = await runAction(
      () =>
        requestApi(baseUrl, endpoint, {
          context,
          method: "POST",
          body: JSON.stringify({}),
        }),
        (response) => {
          if (action === "pay") return "Your booking is confirmed.";
          return response.refundCents > 0
            ? `Booking cancelled. ${formatNaira(response.refundCents)} has been refunded.`
            : "Your booking has been cancelled.";
        }
    );
    if (result?.booking) setBooking(result.booking);
    if (action === "cancel") {
      await refreshEvents();
      await loadTiers();
    }
  }

  async function handleScan() {
    if (!bookingRef.trim()) return;
    const result = await runAction(
      () =>
        requestApi(
          baseUrl,
          `/api/bookings/${encodeURIComponent(bookingRef)}/scan`,
          { context, method: "POST" }
        ),
      ({ reference }) => `Ticket ${reference} checked in.`
    );
    if (result) setScanResult(result);
  }

  return (
    <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-xl font-bold text-slate-950">
            {isStaff
              ? "Guest check-in"
              : canManageEvents
                ? "Event and ticket setup"
                : "Choose your tickets"}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {isStaff
              ? "Check in guests for events assigned to you by a Platform Operator."
              : canManageEvents
                ? "Create events, set ticket prices and manage reservations."
                : "Pick an event and ticket type to reserve your place."}
          </p>
        </div>
        {!isStaff && (
          <button
            type="button"
            onClick={() =>
              runAction(refreshEvents, (result) => `Loaded ${result.length} event(s).`)
            }
            className="rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
          >
            Refresh events
          </button>
        )}
      </div>

      {errorText && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {errorText}
        </p>
      )}
      {statusText && (
        <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {statusText}
        </p>
      )}

      {canManageEvents && (
        <div className="grid gap-5 lg:grid-cols-2">
          <form onSubmit={handleCreateEvent} className="space-y-3">
            <h3 className="font-semibold text-slate-800">Create an event</h3>
            <input
              required
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Event title"
              aria-label="Event title"
              className={`${fieldClass} w-full`}
            />
            <input
              required
              value={city}
              onChange={(event) => setCity(event.target.value)}
              placeholder="City"
              aria-label="Event city"
              className={`${fieldClass} w-full`}
            />
            <input
              value={venue}
              onChange={(event) => setVenue(event.target.value)}
              placeholder="Venue"
              aria-label="Event venue"
              className={`${fieldClass} w-full`}
            />
            <input
              required
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              aria-label="Event start time"
              className={`${fieldClass} w-full`}
            />
            <button type="submit" className={buttonClass}>Create event</button>
          </form>

          <form onSubmit={handleCreateTier} className="space-y-3">
            <h3 className="font-semibold text-slate-800">Add ticket type</h3>
            <select
              required
              value={selectedEventId}
              onChange={(event) => setSelectedEventId(event.target.value)}
              aria-label="Event for tier"
              className={`${fieldClass} w-full bg-white`}
            >
              <option value="">Select an event</option>
              {events.map((event) => (
                <option key={event.id} value={event.id}>{event.title}</option>
              ))}
            </select>
            <div className="grid grid-cols-3 gap-2">
              <input
                required
                value={tierName}
                onChange={(event) => setTierName(event.target.value)}
                aria-label="Tier name"
                className={`${fieldClass} min-w-0`}
              />
              <input
                required
                type="number"
                min="0"
                step="0.01"
                value={priceNaira}
                onChange={(event) => setPriceNaira(event.target.value)}
                aria-label="Price in Naira"
                placeholder="Price (₦)"
                className={`${fieldClass} min-w-0`}
              />
              <input
                required
                type="number"
                min="1"
                step="1"
                value={capacity}
                onChange={(event) => setCapacity(event.target.value)}
                aria-label="Tier capacity"
                className={`${fieldClass} min-w-0`}
              />
            </div>
            <p className="text-xs text-slate-500">Set the ticket price in Naira.</p>
            <button type="submit" disabled={!selectedEventId} className={buttonClass}>
              Add tier
            </button>
          </form>
        </div>
      )}

      {canBook && events.length === 0 && !canManageEvents && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center">
          <h3 className="text-lg font-bold text-slate-900">
            No events are open for booking yet
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            Published events and their ticket options will appear here.
            Please check back soon.
          </p>
          <button
            type="button"
            onClick={onExploreEvents}
            className="mt-5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
          >
            Explore events
          </button>
        </div>
      )}

      {canBook && (events.length > 0 || canManageEvents) && (
        <form onSubmit={handleBook} className="space-y-3 border-t border-slate-100 pt-4">
          <h3 className="font-semibold text-slate-800">Your tickets</h3>
          <div className="grid gap-3 sm:grid-cols-4">
            <select
              required
              value={selectedEventId}
              onChange={(event) => setSelectedEventId(event.target.value)}
              aria-label="Choose an event"
              className={`${fieldClass} bg-white`}
            >
              <option value="">Choose an event</option>
              {events.map((event) => (
                <option key={event.id} value={event.id}>{event.title}</option>
              ))}
            </select>
            <select
              required
              name="tierId"
              aria-label="Choose a ticket type"
              className={`${fieldClass} bg-white`}
            >
              <option value="">Choose a ticket type</option>
              {currentTiers.map((tier) => (
                <option key={tier.id} value={tier.id}>
                  {tier.name} — {formatNaira(tier.priceCents)}
                </option>
              ))}
            </select>
            <input
              required
              value={attendeeName}
              onChange={(event) => setAttendeeName(event.target.value)}
              aria-label="Attendee name"
              placeholder="Attendee name"
              className={fieldClass}
            />
            <input
              required
              type="number"
              min="1"
              max="10"
              step="1"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              aria-label="Number of tickets"
              className={fieldClass}
            />
          </div>
          <button type="submit" disabled={!selectedEventId || currentTiers.length === 0} className={buttonClass}>
            Reserve tickets
          </button>
        </form>
      )}

      <div className="space-y-3 border-t border-slate-100 pt-4">
        <h3 className="font-semibold text-slate-800">
          {isStaff ? "Check in a guest" : "Manage your booking"}
        </h3>
        {!isStaff && (
          <p className="text-sm text-slate-500">
            Cancel before the event date begins for an automatic refund of any
            remaining paid balance.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <input
            value={bookingRef}
            onChange={(event) => setBookingRef(event.target.value)}
            placeholder={
              isStaff
                ? "Scan QR code or enter ticket reference"
                : "Your booking reference"
            }
            aria-label={
              isStaff
                ? "Ticket QR code or booking reference"
                : "Your booking reference"
            }
            className={`${fieldClass} min-w-64 flex-1`}
          />
          {isStaff ? (
            <button type="button" onClick={handleScan} className={buttonClass}>
              Check in ticket
            </button>
          ) : (
            <>
              <button type="button" onClick={() => handleBookingAction("pay")} className={buttonClass}>
                Confirm booking
              </button>
              <button
                type="button"
                onClick={() => handleBookingAction("cancel")}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel booking
              </button>
            </>
          )}
        </div>
        {isStaff && (
          <p className="text-xs text-slate-500">
            Scan a ticket QR code that contains the booking reference, or enter
            the reference manually.
          </p>
        )}
        {booking && (
          <p className="text-sm text-slate-700">
            {booking.reference} · {booking.status} ·{" "}
            {formatNaira(booking.totalCents)}
          </p>
        )}
        {scanResult && (
          <p className="text-sm text-emerald-800">
            Valid for {scanResult.attendeeName} · {scanResult.quantity} ticket(s)
          </p>
        )}
      </div>
    </section>
  );
}
