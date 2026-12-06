import { DomainError, ErrorCodes } from "./errors.js";

function assertArray(value, fieldName) {
  if (!Array.isArray(value)) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      `${fieldName} must be an array.`
    );
  }
  return value;
}

function assertComparator(compareFn) {
  if (typeof compareFn !== "function") {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "compareFn must be a function returning a negative, zero, or positive number."
    );
  }
  return compareFn;
}

function assertWholeCents(amount, fieldName) {
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      `${fieldName} must be a non-negative integer representing whole cents.`
    );
  }
  return amount;
}

/**
 * Pure custom Merge Sort using a comparator function.
 * Never mutates the input array and preserves tie order (stability).
 */
export function mergeSort(items, compareFn) {
  const list = assertArray(items, "items");
  const cmp = assertComparator(compareFn);

  if (list.length <= 1) {
    return list.slice();
  }

  const mid = Math.floor(list.length / 2);
  const left = mergeSort(list.slice(0, mid), cmp);
  const right = mergeSort(list.slice(mid), cmp);

  const merged = [];
  let i = 0;
  let j = 0;

  while (i < left.length && j < right.length) {
    if (cmp(left[i], right[j]) <= 0) {
      merged.push(left[i]);
      i += 1;
    } else {
      merged.push(right[j]);
      j += 1;
    }
  }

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

export const comparators = Object.freeze({
  byTitleAsc: (a, b) =>
    String(a?.title ?? "").localeCompare(String(b?.title ?? ""), undefined, {
      sensitivity: "base",
    }),
  byTitleDesc: (a, b) =>
    String(b?.title ?? "").localeCompare(String(a?.title ?? ""), undefined, {
      sensitivity: "base",
    }),
  byPriceCentsAsc: (a, b) => {
    const pa = assertWholeCents(a?.priceCents ?? 0, "a.priceCents");
    const pb = assertWholeCents(b?.priceCents ?? 0, "b.priceCents");
    return pa - pb;
  },
  byPriceCentsDesc: (a, b) => {
    const pa = assertWholeCents(a?.priceCents ?? 0, "a.priceCents");
    const pb = assertWholeCents(b?.priceCents ?? 0, "b.priceCents");
    return pb - pa;
  },
  byAvailableSeatsDesc: (a, b) =>
    Number(b?.availableSeats ?? 0) - Number(a?.availableSeats ?? 0),
});

export function searchEvents(events, query = "") {
  const list = assertArray(events, "events");
  if (typeof query !== "string") {
    throw new DomainError(ErrorCodes.VALIDATION, "query must be a string.");
  }

  const normalized = query.trim().toLowerCase();
  if (normalized.length === 0) {
    return list.slice();
  }

  return list.filter((ev) => {
    const title = String(ev?.title ?? "").toLowerCase();
    const city = String(ev?.city ?? "").toLowerCase();
    const venue = String(ev?.venue ?? "").toLowerCase();
    const description = String(ev?.description ?? "").toLowerCase();
    return (
      title.includes(normalized) ||
      city.includes(normalized) ||
      venue.includes(normalized) ||
      description.includes(normalized)
    );
  });
}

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

  let minPrice = null;
  if (minPriceCents !== null && minPriceCents !== undefined) {
    minPrice = assertWholeCents(minPriceCents, "minPriceCents");
  }

  let maxPrice = null;
  if (maxPriceCents !== null && maxPriceCents !== undefined) {
    maxPrice = assertWholeCents(maxPriceCents, "maxPriceCents");
  }

  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "minPriceCents cannot be greater than maxPriceCents."
    );
  }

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

  let results = searchEvents(list, query);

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