import { useCallback, useEffect, useMemo, useState } from "react";
import { createApiClient } from "./ticketing/api.js";

const ROLES = ["ATTENDEE", "ORGANIZER", "STAFF", "OPERATOR"];

export default function AccountManagementPanel({ baseUrl, context }) {
  const api = useMemo(
    () => createApiClient({ baseUrl, context }),
    [baseUrl, context]
  );
  const [users, setUsers] = useState([]);
  const [eventOptions, setEventOptions] = useState([]);
  const [eventOptionsError, setEventOptionsError] = useState("");
  const [drafts, setDrafts] = useState({});
  const [errorText, setErrorText] = useState("");
  const [statusText, setStatusText] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingUserId, setSavingUserId] = useState("");

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setErrorText("");
    try {
      const result = await api.listUsers();
      setUsers(result.users ?? []);
      setDrafts(
        Object.fromEntries(
          (result.users ?? []).map((user) => [
            user.id,
            {
              role:
                user.accountStatus === "PENDING"
                  ? user.requestedRole ?? user.role
                  : user.role,
              assignedEventIds: (user.assignedEventIds ?? []).join(", "),
            },
          ])
        )
      );
    } catch (error) {
      setErrorText(error.message);
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    let active = true;
    api
      .listUsers()
      .then((result) => {
        if (!active) return;
        const nextUsers = result.users ?? [];
        setUsers(nextUsers);
        setDrafts(
          Object.fromEntries(
            nextUsers.map((user) => [
              user.id,
              {
                role:
                  user.accountStatus === "PENDING"
                    ? user.requestedRole ?? user.role
                    : user.role,
                assignedEventIds: (user.assignedEventIds ?? []).join(", "),
              },
            ])
          )
        );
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
  }, [api]);

  useEffect(() => {
    let active = true;
    api
      .listEvents({ limit: 1000, offset: 0 })
      .then((result) => {
        if (active) setEventOptions(result.events ?? []);
      })
      .catch((error) => {
        if (active) setEventOptionsError(error.message);
      });
    return () => {
      active = false;
    };
  }, [api]);

  function updateDraft(userId, field, value) {
    setDrafts((current) => ({
      ...current,
      [userId]: { ...current[userId], [field]: value },
    }));
  }

  async function saveUser(user) {
    const draft = drafts[user.id];
    if (!draft) return;
    setSavingUserId(user.id);
    setErrorText("");
    setStatusText("");
    try {
      const assignedEventIds = draft.assignedEventIds
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean);
      const result = await api.updateUserRole(user.id, {
        role: draft.role,
        assignedEventIds,
      });
      setUsers((current) =>
        current.map((item) => (item.id === user.id ? result.user : item))
      );
      setDrafts((current) => ({
        ...current,
        [user.id]: {
          role: result.user.role,
          assignedEventIds: result.user.assignedEventIds.join(", "),
        },
      }));
      setStatusText(
        user.accountStatus === "PENDING"
          ? `Approved and activated ${result.user.email}.`
          : `Updated access for ${result.user.email}.`
      );
    } catch (error) {
      setErrorText(error.message);
    } finally {
      setSavingUserId("");
    }
  }

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-800">
            Operator tools
          </p>
          <h2 className="mt-1 text-xl font-bold text-slate-950">
            Account access
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Review Organizer and Staff registrations. Staff accounts need at
            least one assigned event before activation.
          </p>
        </div>
        <button
          type="button"
          onClick={loadUsers}
          disabled={loading}
          className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      {errorText && (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {errorText}
        </p>
      )}
      {statusText && (
        <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {statusText}
        </p>
      )}

      {loading ? (
        <p className="py-6 text-sm text-slate-500">Loading accounts…</p>
      ) : users.length === 0 ? (
        <p className="py-6 text-sm text-slate-500">No accounts have registered yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {users.map((user) => {
            const draft = drafts[user.id] ?? {
              role:
                user.accountStatus === "PENDING"
                  ? user.requestedRole ?? user.role
                  : user.role,
              assignedEventIds: "",
            };
            const assignedEventIds = draft.assignedEventIds
              .split(",")
              .map((id) => id.trim())
              .filter(Boolean);
            const isPending = user.accountStatus === "PENDING";
            const changed =
              isPending ||
              draft.role !== user.role ||
              draft.assignedEventIds !==
                (user.assignedEventIds ?? []).join(", ");
            return (
              <li
                key={user.id}
                className="grid gap-4 py-4 md:grid-cols-[minmax(0,1.3fr)_minmax(9rem,0.7fr)_minmax(12rem,1fr)_auto] md:items-end"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-900">{user.name}</p>
                  <p className="truncate text-sm text-slate-500">{user.email}</p>
                  {user.organizationName && (
                    <p className="truncate text-sm text-slate-600">
                      {user.organizationName}
                    </p>
                  )}
                  <p
                    className={`mt-1 inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${
                      isPending
                        ? "bg-amber-100 text-amber-900"
                        : "bg-emerald-50 text-emerald-800"
                    }`}
                  >
                    {isPending
                      ? `Pending ${user.requestedRole?.toLowerCase() ?? "role"} approval`
                      : "Active"}
                  </p>
                </div>
                <label className="text-xs font-semibold text-slate-600">
                  Role
                  <select
                    value={draft.role}
                    onChange={(event) =>
                      updateDraft(user.id, "role", event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {draft.role === "STAFF" ? "Events this Staff member can scan" : "Event assignment"}
                  {draft.role === "STAFF" ? (
                    <>
                      <select
                        multiple
                        size={4}
                        value={assignedEventIds}
                        onChange={(event) =>
                          updateDraft(
                            user.id,
                            "assignedEventIds",
                            Array.from(
                              event.currentTarget.selectedOptions,
                              (option) => option.value
                            ).join(", ")
                          )
                        }
                        aria-label="Events assigned to Staff"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                      >
                        {assignedEventIds
                          .filter(
                            (id) => !eventOptions.some((item) => item.id === id)
                          )
                          .map((id) => (
                            <option key={id} value={id}>
                              Previously assigned event
                            </option>
                          ))}
                        {eventOptions.map((event) => (
                          <option key={event.id} value={event.id}>
                            {[event.title, event.city].filter(Boolean).join(" · ")}
                          </option>
                        ))}
                      </select>
                      <span className="mt-1 block font-normal">
                        Select at least one event. Staff can only scan tickets
                        for selected events.
                      </span>
                      {eventOptionsError && (
                        <span role="alert" className="mt-1 block text-rose-700">
                          Could not load events: {eventOptionsError}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="mt-1 block font-normal text-slate-400">
                      Not applicable
                    </span>
                  )}
                </label>
                <button
                  type="button"
                  disabled={
                    !changed ||
                    savingUserId === user.id ||
                    (draft.role === "STAFF" && assignedEventIds.length === 0)
                  }
                  onClick={() => saveUser(user)}
                  className="rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {savingUserId === user.id
                    ? "Saving…"
                    : isPending
                      ? "Approve & activate"
                      : "Save access"}
                </button>
                {draft.role === "STAFF" && assignedEventIds.length === 0 && (
                  <p className="text-xs text-amber-800 md:col-start-3 md:col-end-5">
                    Assign at least one event to activate Staff access.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
