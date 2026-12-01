import { useState } from "react";

export default function RestApiPanel({ baseUrl = "http://127.0.0.1:3000" }) {
  const [title, setTitle] = useState("");
  const [venue, setVenue] = useState("");
  const [events, setEvents] = useState([]);
  const [statusText, setStatusText] = useState("");
  const [errorText, setErrorText] = useState("");

  async function loadEvents() {
    setErrorText("");
    setStatusText("");
    try {
      const res = await fetch(`${baseUrl}/api/events`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message ?? `HTTP ${res.status}`);
      }
      setEvents(data.events ?? []);
      setStatusText(
        `Loaded ${data.events?.length ?? 0} event(s) from /api/events.`
      );
    } catch (err) {
      setErrorText(err?.message ?? "Failed to load events");
    }
  }

  async function handleCreateEvent(e) {
    e.preventDefault();
    setErrorText("");
    setStatusText("");
    try {
      const res = await fetch(`${baseUrl}/api/events`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, venue }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message ?? `HTTP ${res.status}`);
      }
      setTitle("");
      setVenue("");
      setStatusText(`Created event "${data.event.title}" (${data.event.id}).`);
      await loadEvents();
    } catch (err) {
      setErrorText(err?.message ?? "Failed to create event");
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <span className="inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            Build 4 · In-Memory REST API
          </span>
          <h2 className="mt-1.5 text-lg font-semibold text-slate-900">
            Events &amp; Bookings API Console
          </h2>
        </div>
        <button
          type="button"
          onClick={loadEvents}
          className="rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
        >
          Refresh Events
        </button>
      </div>

      {errorText && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {errorText}
        </p>
      )}
      {statusText && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {statusText}
        </p>
      )}

      <form
        onSubmit={handleCreateEvent}
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Event title"
          aria-label="Event title"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
        />
        <input
          type="text"
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
          placeholder="Venue"
          aria-label="Event venue"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
        />
        <button
          type="submit"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Create Event
        </button>
      </form>

      <ul className="divide-y divide-slate-100 text-sm">
        {events.map((ev) => (
          <li key={ev.id} className="flex items-center justify-between py-2.5">
            <span className="font-medium text-slate-900">{ev.title}</span>
            <span className="text-xs text-slate-500">
              {ev.venue} · {ev.availableSeats} seats
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}