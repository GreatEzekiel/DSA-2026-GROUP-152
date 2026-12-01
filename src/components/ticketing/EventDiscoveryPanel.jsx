import { useMemo, useState } from "react";
import {
  comparators,
  filterEvents,
  mergeSort,
} from "../../domain/searchSort.js";

function formatCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

export default function EventDiscoveryPanel({ events = [], onSelectEvent }) {
  const [query, setQuery] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [maxPriceCentsInput, setMaxPriceCentsInput] = useState("");
  const [sortKey, setSortKey] = useState("byTitleAsc");

  const visibleEvents = useMemo(() => {
    const trimmed = maxPriceCentsInput.trim();
    const parsedCents = trimmed === "" ? null : Number(trimmed);
    const validMaxCents =
      parsedCents !== null && Number.isInteger(parsedCents) && parsedCents >= 0
        ? parsedCents
        : null;

    const filtered = filterEvents(events, {
      query,
      availableOnly,
      maxPriceCents: validMaxCents,
    });

    const comparator = comparators[sortKey] ?? comparators.byTitleAsc;
    return mergeSort(filtered, comparator);
  }, [events, query, availableOnly, maxPriceCentsInput, sortKey]);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
            Build 2 · Search &amp; Merge Sort
          </span>
          <h2 className="mt-1.5 text-lg font-semibold text-slate-900">
            Discover &amp; Sort Events
          </h2>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
          {visibleEvents.length}{" "}
          {visibleEvents.length === 1 ? "event" : "events"}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search title, venue, topic..."
          aria-label="Search events"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
        />

        <input
          type="number"
          min="0"
          step="1"
          value={maxPriceCentsInput}
          onChange={(e) => setMaxPriceCentsInput(e.target.value)}
          placeholder="Max price (whole cents)"
          aria-label="Maximum price in whole cents"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
        />

        <select
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value)}
          aria-label="Sort events"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
        >
          <option value="byTitleAsc">Title (A → Z)</option>
          <option value="byTitleDesc">Title (Z → A)</option>
          <option value="byPriceCentsAsc">Price (Low → High)</option>
          <option value="byPriceCentsDesc">Price (High → Low)</option>
          <option value="byAvailableSeatsDesc">Most Seats Available</option>
        </select>

        <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={availableOnly}
            onChange={(e) => setAvailableOnly(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
          />
          Available seats only
        </label>
      </div>

      <ul className="mt-4 divide-y divide-slate-100">
        {visibleEvents.length === 0 ? (
          <li className="py-8 text-center text-sm text-slate-500">
            No matching events found.
          </li>
        ) : (
          visibleEvents.map((ev) => (
            <li
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-4 py-3.5"
            >
              <div>
                <p className="font-medium text-slate-900">{ev.title}</p>
                <p className="text-xs text-slate-500">
                  {ev.venue || "Venue TBA"} ·{" "}
                  {typeof ev.priceCents === "number"
                    ? `${formatCents(ev.priceCents)} (${ev.priceCents} cents)`
                    : "Tiered pricing"}{" "}
                  · {ev.availableSeats ?? 0} seats left
                </p>
              </div>
              {onSelectEvent && (
                <button
                  type="button"
                  onClick={() => onSelectEvent(ev)}
                  className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  Select
                </button>
              )}
            </li>
          ))
        )}
      </ul>
    </section>
  );
}