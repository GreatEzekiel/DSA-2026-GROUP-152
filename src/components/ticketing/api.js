let generatedMutationSequence = 0;

export function createApiHeaders(context = {}, extraHeaders = {}) {
  const headers = { "Content-Type": "application/json" };
  if (context.role) headers["x-role"] = context.role;
  if (context.actorId) headers["x-actor-id"] = context.actorId;
  if (context.assignedEvents) {
    headers["x-assigned-events"] = context.assignedEvents;
  }
  if (context.idempotencyKey) {
    headers["Idempotency-Key"] = context.idempotencyKey;
  }
  return { ...headers, ...extraHeaders };
}

export function createMutationHeaders(context, action) {
  generatedMutationSequence += 1;
  const nonce =
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now()}-${generatedMutationSequence}`;
  const prefix = context?.idempotencyKey || "ui";
  return { "Idempotency-Key": `${prefix}:${action}:${nonce}` };
}

export async function requestApi(
  baseUrl,
  endpoint,
  { context, headers, ...options } = {}
) {
  const response = await fetch(`${baseUrl}${endpoint}`, {
    credentials: "include",
    ...options,
    headers: createApiHeaders(context, headers),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.message ?? `HTTP ${response.status}`);
  }
  return data;
}

export function createApiClient({ baseUrl = "", context = {} } = {}) {
  return {
    getSession() {
      return requestApi(baseUrl, "/api/auth/session");
    },
    login(credentials) {
      return requestApi(baseUrl, "/api/auth/login", {
        method: "POST",
        body: JSON.stringify(credentials),
      });
    },
    register(account) {
      return requestApi(baseUrl, "/api/auth/register", {
        method: "POST",
        body: JSON.stringify(account),
      });
    },
    logout() {
      return requestApi(baseUrl, "/api/auth/logout", { method: "POST", context });
    },
    listUsers() {
      return requestApi(baseUrl, "/api/auth/users", { context });
    },
    updateUserRole(userId, assignment) {
      return requestApi(
        baseUrl,
        `/api/auth/users/${encodeURIComponent(userId)}/role`,
        {
          context,
          method: "PATCH",
          body: JSON.stringify(assignment),
        }
      );
    },
    listEvents({ limit = 20, offset = 0, page, query = "" } = {}) {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      });
      if (page !== undefined) params.set("page", String(page));
      if (query) params.set("q", query);
      return requestApi(baseUrl, `/api/events?${params}`, { context });
    },
    listOwnBookings() {
      return requestApi(baseUrl, "/api/bookings", { context });
    },
    cancelBooking(reference, { reason = "Cancelled by attendee" } = {}) {
      return requestApi(
        baseUrl,
        `/api/bookings/${encodeURIComponent(reference)}/cancel`,
        {
          context,
          headers: createMutationHeaders(context, `cancel-${reference}`),
          method: "POST",
          body: JSON.stringify({ reason }),
        }
      );
    },
    listBookingsForEvent(eventId) {
      return requestApi(
        baseUrl,
        `/api/events/${encodeURIComponent(eventId)}/bookings`,
        { context }
      );
    },
    createEvent(event) {
      return requestApi(baseUrl, "/api/events", {
        context,
        headers: createMutationHeaders(context, "create-event"),
        method: "POST",
        body: JSON.stringify(event),
      });
    },
    addTicketTier(eventId, tier) {
      return requestApi(
        baseUrl,
        `/api/events/${encodeURIComponent(eventId)}/tiers`,
        {
          context,
          headers: createMutationHeaders(context, `add-tier-${eventId}`),
          method: "POST",
          body: JSON.stringify(tier),
        }
      );
    },
    publishEvent(eventId) {
      return requestApi(
        baseUrl,
        `/api/events/${encodeURIComponent(eventId)}/publish`,
        { context, method: "PATCH" }
      );
    },
    unpublishEvent(eventId) {
      return requestApi(
        baseUrl,
        `/api/events/${encodeURIComponent(eventId)}/unpublish`,
        { context, method: "PATCH" }
      );
    },
  };
}
