import { DomainError, ErrorCodes } from "./errors.js";

/* Guard helper: verifies an input is a real array before iterating or slicing.
 * Goal: fail fast with a machine-readable DomainError rather than crashing or
 * silently misbehaving on non-array inputs. */
function assertArray(value, fieldName) {
  if (!Array.isArray(value)) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      `${fieldName} must be an array.`
    );
  }
  return value;
}

/* Guard helper: ensures sorting always receives a callable comparator function.
 * Goal: prevent runtime TypeErrors deep inside recursive merge calls. */
function assertComparator(compareFn) {
  if (typeof compareFn !== "function") {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "compareFn must be a function returning a negative, zero, or positive number."
    );
  }
  return compareFn;
}

/* Guard helper: enforces whole non-negative integers for monetary values in cents.
 * Goal: uphold the capstone rule that money is never represented as decimals. */
function assertWholeCents(amount, fieldName) {
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      `${fieldName} must be a non-negative integer representing whole cents.`
    );
  }
  return amount;
}

/* Custom Merge Sort implementation over a comparator function.
 * Goal: sort items in O(n log n) time, never mutate the caller's array, and
 * guarantee stability (items with equal keys keep their original relative order). */
export function mergeSort(items, compareFn) {
  const list = assertArray(items, "items");
  const cmp = assertComparator(compareFn);

  /* Base case: 0 or 1 element is already sorted; return a shallow copy so
   * callers cannot accidentally mutate the original array through the result. */
  if (list.length <= 1) {
    return list.slice();
  }

  /* Split the array into two halves and recursively sort each half */
  const mid = Math.floor(list.length / 2);
  const left = mergeSort(list.slice(0, mid), cmp);
  const right = mergeSort(list.slice(mid), cmp);

  /* Merge step: walk both sorted halves with two pointers (`i` and `j`) */
  const merged = [];
  let i = 0;
  let j = 0;

  while (i < left.length && j < right.length) {
    /* Using `<= 0` picks from `left` whenever `left[i]` and `right[j]` tie,
     * which is the exact condition that preserves sort stability. */
    if (cmp(left[i], right[j]) <= 0) {
      merged.push(left[i]);
      i += 1;
    } else {
      merged.push(right[j]);
      j += 1;
    }
  }

  /* Append any remaining elements from whichever half still has items */
  while (i < left.length) {
    merged.push(left[i]);
    i += 1;
  }

  while (j < right.length) {
    merged.push(right[j]);
    j += 1;
  }

  return merged;
}

/* Pre-built comparator functions for common event and ticket-tier sorting needs.
 * Goal: give callers clear, consistent ordering rules without duplicating logic. */
export const comparators = Object.freeze({
  /* Alphabetical ascending sort by event title (case-insensitive via base sensitivity) */
  byTitleAsc: (a, b) =>
    String(a?.title ?? "").localeCompare(String(b?.title ?? ""), undefined, {
      sensitivity: "base",
    }),
  /* Alphabetical descending sort by event title */
  byTitleDesc: (a, b) =>
    String(b?.title ?? "").localeCompare(String(a?.title ?? ""), undefined, {
      sensitivity: "base",
    }),
  /* Price ascending in whole cents */
  byPriceCentsAsc: (a, b) => {
    const pa = assertWholeCents(a?.priceCents ?? 0, "a.priceCents");
    const pb = assertWholeCents(b?.priceCents ?? 0, "b.priceCents");
    return pa - pb;
  },
  /* Price descending in whole cents */
  byPriceCentsDesc: (a, b) => {
    const pa = assertWholeCents(a?.priceCents ?? 0, "a.priceCents");
    const pb = assertWholeCents(b?.priceCents ?? 0, "b.priceCents");
    return pb - pa;
  },
  /* Most available seats first */
  byAvailableSeatsDesc: (a, b) =>
    Number(b?.availableSeats ?? 0) - Number(a?.availableSeats ?? 0),
});

/* Pure keyword search across event title, venue, and description.
 * Goal: let attendees find matching events case-insensitively without mutating
 * the input array or altering original objects. */
export function searchEvents(events, query = "") {
  const list = assertArray(events, "events");
  if (typeof query !== "string") {
    throw new DomainError(ErrorCodes.VALIDATION, "query must be a string.");
  }

  const normalized = query.trim().toLowerCase();
  /* An empty search query means "no text filter", so return a shallow copy */
  if (normalized.length === 0) {
    return list.slice();
  }

  return list.filter((ev) => {
    const title = String(ev?.title ?? "").toLowerCase();
    const venue = String(ev?.venue ?? "").toLowerCase();
    const description = String(ev?.description ?? "").toLowerCase();
    return (
      title.includes(normalized) ||
      venue.includes(normalized) ||
      description.includes(normalized)
    );
  });
}

/* Pure multi-criteria event filter supporting keyword, venue, seat availability,
 * whole-cent price bounds, and start-date window.
 * Goal: compose clean, validated filtering rules so attendees can narrow events
 * accurately before or after sorting. */
export function filterEvents(events, criteria = {}) {
  const list = assertArray(events, "events");
  if (
    criteria === null ||
    typeof criteria !== "object" ||
    Array.isArray(criteria)
  ) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "criteria must be a plain object."
    );
  }

  const {
    query = "",
    venue = null,
    availableOnly = false,
    minPriceCents = null,
    maxPriceCents = null,
    startsAfter = null,
    startsBefore = null,
  } = criteria;

  if (typeof availableOnly !== "boolean") {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "availableOnly must be a boolean."
    );
  }

  /* Validate optional whole-cent lower and upper price bounds */
  let minPrice = null;
  if (minPriceCents !== null && minPriceCents !== undefined) {
    minPrice = assertWholeCents(minPriceCents, "minPriceCents");
  }

  let maxPrice = null;
  if (maxPriceCents !== null && maxPriceCents !== undefined) {
    maxPrice = assertWholeCents(maxPriceCents, "maxPriceCents");
  }

  /* Reject inverted price ranges where the floor exceeds the ceiling */
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "minPriceCents cannot be greater than maxPriceCents."
    );
  }

  /* Parse and validate optional date bounds */
  const afterMs =
    startsAfter !== null && startsAfter !== undefined
      ? new Date(startsAfter).getTime()
      : null;
  if (afterMs !== null && Number.isNaN(afterMs)) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "startsAfter must be a valid date."
    );
  }

  const beforeMs =
    startsBefore !== null && startsBefore !== undefined
      ? new Date(startsBefore).getTime()
      : null;
  if (beforeMs !== null && Number.isNaN(beforeMs)) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "startsBefore must be a valid date."
    );
  }

  /* Step 1: apply keyword search */
  let results = searchEvents(list, query);

  /* Step 2: filter by venue substring if provided */
  if (venue !== null && venue !== undefined) {
    if (typeof venue !== "string") {
      throw new DomainError(ErrorCodes.VALIDATION, "venue must be a string.");
    }
    const cleanVenue = venue.trim().toLowerCase();
    if (cleanVenue.length > 0) {
      results = results.filter((ev) =>
        String(ev?.venue ?? "").toLowerCase().includes(cleanVenue)
      );
    }
  }

  /* Step 3: filter to events that still have seats remaining */
  if (availableOnly) {
    results = results.filter((ev) => {
      if (typeof ev?.availableSeats === "number") {
        return ev.availableSeats > 0;
      }
      if (Array.isArray(ev?.tiers)) {
        return ev.tiers.some((t) => Number(t?.availableSeats ?? 0) > 0);
      }
      return true;
    });
  }

  /* Step 4: match any event/tier whose whole-cent price falls within [min, max] */
  if (minPrice !== null || maxPrice !== null) {
    results = results.filter((ev) => {
      const prices = [];
      if (typeof ev?.priceCents === "number") {
        prices.push(ev.priceCents);
      }
      if (Array.isArray(ev?.tiers)) {
        for (const t of ev.tiers) {
          if (typeof t?.priceCents === "number") {
            prices.push(t.priceCents);
          }
        }
      }
      if (prices.length === 0) return false;
      return prices.some((p) => {
        if (minPrice !== null && p < minPrice) return false;
        if (maxPrice !== null && p > maxPrice) return false;
        return true;
      });
    });
  }

  /* Step 5: filter by event start time window if specified */
  if (afterMs !== null || beforeMs !== null) {
    results = results.filter((ev) => {
      if (!ev?.startsAt) return false;
      const evMs = new Date(ev.startsAt).getTime();
      if (Number.isNaN(evMs)) return false;
      if (afterMs !== null && evMs < afterMs) return false;
      if (beforeMs !== null && evMs > beforeMs) return false;
      return true;
    });
  }

  return results;
}