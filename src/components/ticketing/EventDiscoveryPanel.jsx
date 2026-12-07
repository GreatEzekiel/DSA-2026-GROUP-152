import { useMemo, useState } from "react";
import {
  comparators,
  filterEvents,
  mergeSort,
} from "../../domain/searchSort.js";

const fieldClass =
  "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-4 focus:ring-emerald-700/10";

function formatNaira(cents) {
  if (cents === 0) return "Free";
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

function formatDate(startsAt) {
  const date = new Date(startsAt);
  return Number.isNaN(date.getTime())
    ? "Date to be announced"
    : new Intl.DateTimeFormat("en-NG", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

export default function EventDiscoveryPanel({ events = [], onSelectEvent }) {
  const [query, setQuery] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [maxPriceNaira, setMaxPriceNaira] = useState("");
  const [sortKey, setSortKey] = useState("byTitleAsc");

  const visibleEvents = useMemo(() => {
    const naira = maxPriceNaira.trim();
    const parsedCents = naira === "" ? null : Math.round(Number(naira) * 100);
    const validMaxCents =
      parsedCents !== null &&
      Number.isSafeInteger(parsedCents) &&
      parsedCents >= 0
        ? parsedCents
        : null;

    const filtered = filterEvents(events, {
      query,
      availableOnly,
      maxPriceCents: validMaxCents,
    });

    const comparator = comparators[sortKey] ?? comparators.byTitleAsc;
    return mergeSort(filtered, comparator);
  }, [events, query, availableOnly, maxPriceNaira, sortKey]);

  return (
    <section className="space-y-7">
      <div className="rounded-3xl bg-slate-950 px-6 py-8 text-white sm:px-9 sm:py-10">
        <p className="text-sm font-semibold text-emerald-300">
          Make room for a good time
        </p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-5">
          <div>
            <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
              Find your next event
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
              Search experiences, compare ticket prices and pick the one you
              can&apos;t wait to attend.
            </p>
          </div>
          <span className="rounded-full bg-white/10 px-4 py-2 text-sm font-medium text-slate-100">
            {visibleEvents.length}{" "}
            {visibleEvents.length === 1 ? "event" : "events"}
          </span>
        </div>
      </div>

      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search events or city"
          aria-label="Search events or city"
          className={fieldClass}
        />
        <input
          type="number"
          min="0"
          step="0.01"
          value={maxPriceNaira}
          onChange={(event) => setMaxPriceNaira(event.target.value)}
          placeholder="Maximum price (₦)"
          aria-label="Maximum ticket price in Naira"
          className={fieldClass}
        />
        <select
          value={sortKey}
          onChange={(event) => setSortKey(event.target.value)}
          aria-label="Sort events"
          className={fieldClass}
        >
          <option value="byTitleAsc">Name: A to Z</option>
          <option value="byTitleDesc">Name: Z to A</option>
          <option value="byPriceCentsAsc">Price: Low to high</option>
          <option value="byPriceCentsDesc">Price: High to low</option>
          <option value="byAvailableSeatsDesc">Most tickets available</option>
        </select>
        <label className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={availableOnly}
            onChange={(event) => setAvailableOnly(event.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-700"
          />
          Tickets available
        </label>
      </div>

      {visibleEvents.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <h2 className="text-lg font-bold text-slate-900">
            {events.length === 0
              ? "New events are on the way"
              : "No events match your search"}
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            {events.length === 0
              ? "Check back soon to see what’s happening near you."
              : "Try another search or adjust your filters."}
          </p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {visibleEvents.map((event, index) => (
            <article
              key={event.id}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
            >
              <div
                className={`relative h-36 overflow-hidden ${
                  index % 3 === 0
                    ? "bg-gradient-to-br from-emerald-800 to-teal-500"
                    : index % 3 === 1
                      ? "bg-gradient-to-br from-indigo-800 to-violet-500"
                      : "bg-gradient-to-br from-orange-700 to-rose-400"
                }`}
              >
                <div className="absolute -right-6 -top-12 h-44 w-44 rounded-full border-[24px] border-white/15" />
                <p className="absolute bottom-4 left-4 rounded-full bg-black/20 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur">
                  {event.city || event.venue || "Event"}
                </p>
              </div>
              <div className="p-5">
                <p className="text-xs font-semibold text-emerald-800">
                  {formatDate(event.startsAt)}
                </p>
                <h2 className="mt-2 text-lg font-bold text-slate-950">
                  {event.title}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {event.venue || event.city || "Venue details to follow"}
                </p>
                <div className="mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  <div>
                    <p className="text-xs text-slate-500">Tickets from</p>
                    <p className="font-bold text-slate-950">
                      {formatNaira(event.priceCents ?? 0)}
                    </p>
                  </div>
                  <span className="text-xs text-slate-500">
                    {event.availableSeats ?? 0} tickets left
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectEvent?.(event)}
                  className="mt-4 w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white transition hover:bg-emerald-800"
                >
                  Choose tickets
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
