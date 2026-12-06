import { useEffect, useState } from "react";
import { requestApi } from "./api.js";

const fieldClass =
  "rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900";

export default function WaitlistSummaryPanel({
  baseUrl,
  context,
  events,
  selectedEvent,
}) {
  const [manualEventId, setManualEventId] = useState("");
  const [attendeeName, setAttendeeName] = useState(
    context.displayName ?? ""
  );
  const [quantity, setQuantity] = useState("1");
  const [entries, setEntries] = useState([]);
  const [loadedEventId, setLoadedEventId] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const eventId = events.some((event) => event.id === manualEventId)
    ? manualEventId
    : selectedEvent?.id ?? events[0]?.id ?? "";

  useEffect(() => {
    if (!eventId) return undefined;
    let active = true;
    requestApi(
      baseUrl,
      `/api/events/${encodeURIComponent(eventId)}/waitlist`,
      { context }
    )
      .then((data) => {
        if (!active) return;
        setEntries(data.entries ?? []);
        setLoadedEventId(eventId);
      })
      .catch((loadError) => {
        if (active) setError(loadError.message);
      });
    return () => {
      active = false;
    };
  }, [baseUrl, context, eventId]);

  async function joinWaitlist(event) {
    event.preventDefault();
    setError("");
    setStatus("");
    try {
      const result = await requestApi(
        baseUrl,
        `/api/events/${encodeURIComponent(eventId)}/waitlist`,
        {
          context,
          method: "POST",
          body: JSON.stringify({
            attendeeName,
            quantity: Number(quantity),
          }),
        }
      );
      setStatus(`Joined the queue at position ${result.position}.`);
      const data = await requestApi(
        baseUrl,
        `/api/events/${encodeURIComponent(eventId)}/waitlist`,
        { context }
      );
      setEntries(data.entries ?? []);
      setLoadedEventId(eventId);
    } catch (joinError) {
      setError(joinError.message);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-xl font-bold text-slate-950">
            Event waitlist
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Join the line for an event that has sold out.
          </p>
        </div>
        <select
          value={eventId}
          onChange={(event) => setManualEventId(event.target.value)}
          aria-label="Waitlist event"
          className={`${fieldClass} bg-white`}
        >
          <option value="">Choose an event</option>
          {events.map((event) => (
            <option key={event.id} value={event.id}>{event.title}</option>
          ))}
        </select>
      </div>

      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      {status && <p role="status" className="text-sm text-emerald-800">{status}</p>}

      {context.role !== "STAFF" && (
        <form onSubmit={joinWaitlist} className="grid gap-3 sm:grid-cols-[1fr_140px_auto]">
          <input
            required
            value={attendeeName}
            onChange={(event) => setAttendeeName(event.target.value)}
            aria-label="Your name"
            placeholder="Your name"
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
            placeholder="Tickets"
            className={fieldClass}
          />
          <button
            type="submit"
            disabled={!eventId}
            className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            Join waitlist
          </button>
        </form>
      )}

      <ol aria-label="FIFO waitlist entries" className="divide-y divide-slate-100">
        {loadedEventId !== eventId || entries.length === 0 ? (
          <li className="py-5 text-sm text-slate-500">There are no waitlist entries for this event yet.</li>
        ) : (
          entries.map((entry, index) => (
            <li key={entry.id} className="flex items-center justify-between py-3 text-sm">
              <span className="font-medium text-slate-800">
                {index + 1}. {entry.attendeeName}
              </span>
              <span className="text-slate-500">{entry.quantity} ticket(s)</span>
            </li>
          ))
        )}
      </ol>
    </section>
  );
}
