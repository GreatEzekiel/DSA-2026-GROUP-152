import { useCallback, useEffect, useMemo, useState } from "react";
import { createApiClient } from "../components/ticketing/api.js";

const PAGE_SIZE = 20;
const fieldClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none";
const buttonClass =
  "rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50";

function formatNaira(priceCents) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(priceCents / 100);
}

function formatStartsAt(startsAt) {
  const date = new Date(startsAt);
  return Number.isNaN(date.getTime())
    ? startsAt
    : new Intl.DateTimeFormat("en-NG", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

export default function OrganizerEventsPage({
  baseUrl,
  context,
}) {
  const api = useMemo(
    () => createApiClient({ baseUrl, context }),
    [baseUrl, context]
  );
  const [events, setEvents] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [savingEvent, setSavingEvent] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [statusText, setStatusText] = useState("");
  const [title, setTitle] = useState("");
  const [city, setCity] = useState("");
  const [venue, setVenue] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [tierInputs, setTierInputs] = useState({});
  const [bookingViews, setBookingViews] = useState({});

  const loadEvents = useCallback(
    async (nextOffset = offset) => {
      setLoading(true);
      setErrorText("");
      try {
        const result = await api.listEvents({ limit: PAGE_SIZE, offset: nextOffset });
        setEvents(result.events ?? []);
        setTotalCount(result.totalCount ?? 0);
      } catch (error) {
        setErrorText(error.message);
      } finally {
        setLoading(false);
      }
    },
    [api, offset]
  );

  useEffect(() => {
    let active = true;
    api
      .listEvents({ limit: PAGE_SIZE, offset })
      .then((result) => {
        if (!active) return;
        setEvents(result.events ?? []);
        setTotalCount(result.totalCount ?? 0);
        setLoading(false);
      })
      .catch((error) => {
        if (!active) return;
        setErrorText(error.message);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, offset]);

  function updateTierInput(eventId, field, value) {
    setTierInputs((current) => ({
      ...current,
      [eventId]: { ...current[eventId], [field]: value },
    }));
  }

  async function handleCreateEvent(event) {
    event.preventDefault();
    setSavingEvent(true);
    setErrorText("");
    setStatusText("");
    try {
      const result = await api.createEvent({
        title: title.trim(),
        city: city.trim(),
        venue: venue.trim(),
        startsAt,
        published: false,
        tiers: [],
      });
      setTitle("");
      setCity("");
      setVenue("");
      setStartsAt("");
      setOffset(0);
      setStatusText(`Draft created: ${result.event.title}.`);
      if (offset === 0) await loadEvents(0);
    } catch (error) {
      setErrorText(error.message);
    } finally {
      setSavingEvent(false);
    }
  }

  async function handleAddTier(eventId, event) {
    event.preventDefault();
    const form = tierInputs[eventId] ?? {};
    const name = form.name?.trim() ?? "";
    const priceNaira = Number(form.priceNaira);
    const priceCents = Math.round(priceNaira * 100);
    const capacity = Number(form.capacity);
    if (
      !name ||
      !Number.isFinite(priceNaira) ||
      priceNaira < 0 ||
      !Number.isSafeInteger(priceCents) ||
      !Number.isInteger(capacity) ||
      capacity <= 0
    ) {
      setErrorText("Enter a tier name, non-negative price, and positive whole seat count.");
      return;
    }

    setErrorText("");
    setStatusText("");
    try {
      await api.addTicketTier(eventId, { name, priceCents, capacity });
      updateTierInput(eventId, "name", "");
      updateTierInput(eventId, "priceNaira", "");
      updateTierInput(eventId, "capacity", "");
      setStatusText(`Added ${name} to ${event.title}.`);
      await loadEvents();
    } catch (error) {
      setErrorText(error.message);
    }
  }

  async function handlePublicationToggle(event) {
    setErrorText("");
    setStatusText("");
    try {
      if (event.published) {
        await api.unpublishEvent(event.id);
        setStatusText(`Unpublished ${event.title}.`);
      } else {
        await api.publishEvent(event.id);
        setStatusText(`Published ${event.title}.`);
      }
      await loadEvents();
    } catch (error) {
      setErrorText(error.message);
    }
  }

  async function toggleEventBookings(eventId) {
    const current = bookingViews[eventId];
    if (current?.open) {
      setBookingViews((views) => ({
        ...views,
        [eventId]: { ...views[eventId], open: false },
      }));
      return;
    }

    setBookingViews((views) => ({
      ...views,
      [eventId]: {
        ...views[eventId],
        open: true,
        loading: true,
        error: "",
      },
    }));

    try {
      const result = await api.listBookingsForEvent(eventId);
      setBookingViews((views) => ({
        ...views,
        [eventId]: {
          open: true,
          loading: false,
          bookings: result.bookings ?? [],
          error: "",
        },
      }));
    } catch (error) {
      setBookingViews((views) => ({
        ...views,
        [eventId]: {
          ...views[eventId],
          open: true,
          loading: false,
          error: error.message,
        },
      }));
    }
  }

  const showingLabel = `Showing ${events.length} of ${totalCount}`;
  const hasPreviousPage = offset > 0;
  const hasNextPage = offset + PAGE_SIZE < totalCount;

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-5 py-7">
      <div>
        <div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            My events
          </h1>
        </div>
      </div>

      {errorText && (
        <p role="alert" className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorText}
        </p>
      )}
      {statusText && (
        <p role="status" className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {statusText}
        </p>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900">New event</h2>
          <p className="mt-1 text-sm text-slate-500">
            Create a draft first, then add ticket tiers before publishing.
          </p>
        </div>
        <form onSubmit={handleCreateEvent} className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium text-slate-700">
            Title *
            <input
              required
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className={`${fieldClass} mt-1`}
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            City *
            <input
              required
              value={city}
              onChange={(event) => setCity(event.target.value)}
              className={`${fieldClass} mt-1`}
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Venue
            <input
              value={venue}
              onChange={(event) => setVenue(event.target.value)}
              className={`${fieldClass} mt-1`}
            />
          </label>
          <label className="text-sm font-medium text-slate-700">
            Starts *
            <input
              required
              type="datetime-local"
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              className={`${fieldClass} mt-1`}
            />
          </label>
          <div className="sm:col-span-2">
            <button type="submit" disabled={savingEvent} className={buttonClass}>
              {savingEvent ? "Creating…" : "Create draft"}
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Event catalog</h2>
          <div className="flex items-center gap-3 text-sm text-slate-600">
            <span aria-live="polite">{showingLabel}</span>
            <button
              type="button"
              disabled={!hasPreviousPage || loading}
              onClick={() => {
                const nextOffset = Math.max(0, offset - PAGE_SIZE);
                setOffset(nextOffset);
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!hasNextPage || loading}
              onClick={() => {
                const nextOffset = offset + PAGE_SIZE;
                setOffset(nextOffset);
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>

        {loading ? (
          <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
            Loading events…
          </p>
        ) : events.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            No events on this page yet.
          </p>
        ) : (
          <div className="grid gap-4">
            {events.map((event) => {
              const tierForm = tierInputs[event.id] ?? {};
              return (
                <article
                  key={event.id}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h3 className="text-lg font-semibold text-slate-900">
                        {event.title}
                      </h3>
                      <p className="mt-1 text-sm text-slate-500">
                        {[event.venue, event.city].filter(Boolean).join(" · ") || "Venue TBA"}
                        {" · "}
                        {formatStartsAt(event.startsAt)}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        event.published
                          ? "bg-emerald-50 text-emerald-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {event.published ? "published" : "unpublished"}
                    </span>
                  </div>

                  <div className="mt-4">
                    <h4 className="text-sm font-semibold text-slate-700">
                      Ticket tiers
                    </h4>
                    {event.tiers?.length ? (
                      <ul className="mt-2 space-y-1">
                        {event.tiers.map((tier) => (
                          <li
                            key={tier.id}
                            className="text-sm text-slate-600"
                          >
                            {tier.name} · {formatNaira(tier.priceCents)} ·{" "}
                            {tier.soldCount}/{tier.capacity} sold
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm text-slate-500">
                        No tiers yet.
                      </p>
                    )}
                  </div>

                  <form
                    onSubmit={(formEvent) => handleAddTier(event.id, formEvent)}
                    className="mt-4 grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-[1.4fr_1fr_0.8fr_auto]"
                  >
                    <label className="text-xs font-medium text-slate-600">
                      Tier name *
                      <input
                        required
                        value={tierForm.name ?? ""}
                        onChange={(inputEvent) =>
                          updateTierInput(event.id, "name", inputEvent.target.value)
                        }
                        className={`${fieldClass} mt-1`}
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-600">
                      Price (₦) *
                      <input
                        required
                        type="number"
                        min="0"
                        step="0.01"
                        value={tierForm.priceNaira ?? ""}
                        onChange={(inputEvent) =>
                          updateTierInput(event.id, "priceNaira", inputEvent.target.value)
                        }
                        className={`${fieldClass} mt-1`}
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-600">
                      Seats *
                      <input
                        required
                        type="number"
                        min="1"
                        step="1"
                        value={tierForm.capacity ?? ""}
                        onChange={(inputEvent) =>
                          updateTierInput(event.id, "capacity", inputEvent.target.value)
                        }
                        className={`${fieldClass} mt-1`}
                      />
                    </label>
                    <button type="submit" className={`${buttonClass} self-end`}>
                      Add tier
                    </button>
                  </form>

                  <section className="mt-4 border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      aria-expanded={bookingViews[event.id]?.open ?? false}
                      onClick={() => toggleEventBookings(event.id)}
                      className="text-sm font-semibold text-indigo-700 hover:text-indigo-900"
                    >
                      {bookingViews[event.id]?.open
                        ? "Hide bookings"
                        : "View bookings"}
                    </button>
                    {bookingViews[event.id]?.open && (
                      <div className="mt-3">
                        {bookingViews[event.id].loading ? (
                          <p className="text-sm text-slate-500">
                            Loading event bookings…
                          </p>
                        ) : bookingViews[event.id].error ? (
                          <p role="alert" className="text-sm text-rose-700">
                            {bookingViews[event.id].error}
                          </p>
                        ) : bookingViews[event.id].bookings.length === 0 ? (
                          <p className="text-sm text-slate-500">
                            No bookings for this event yet.
                          </p>
                        ) : (
                          <ul className="space-y-2">
                            {bookingViews[event.id].bookings.map((booking) => (
                              <li
                                key={booking.id}
                                className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm"
                              >
                                <span className="text-slate-700">
                                  {booking.attendeeName} · {booking.tierName} ×{" "}
                                  {booking.quantity} · {booking.reference}
                                </span>
                                <span className="font-medium text-slate-700">
                                  {formatNaira(booking.totalCents)} ·{" "}
                                  {booking.status.toLowerCase()}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </section>

                  <div className="mt-4 flex justify-end border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      onClick={() => handlePublicationToggle(event)}
                      className={`rounded-lg px-4 py-2 text-sm font-semibold ${
                        event.published
                          ? "border border-slate-300 text-slate-700 hover:bg-slate-50"
                          : "bg-emerald-600 text-white hover:bg-emerald-700"
                      }`}
                    >
                      {event.published ? "Unpublish" : "Publish"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
