import { useCallback, useEffect, useState } from "react";

const organizerHeaders = {
  "Content-Type": "application/json",
  "x-role": "ORGANIZER",
  "x-actor-id": "operations-ui",
};

export default function OperationsAuditPanel({
  baseUrl = "http://127.0.0.1:3000",
}) {
  const [olderThanMs, setOlderThanMs] = useState("900000");
  const [events, setEvents] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`${baseUrl}/api/admin/audit`, { headers: organizerHeaders })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.message ?? `HTTP ${response.status}`);
        }
        if (active) setEvents(data.events);
      })
      .catch((err) => {
        if (active) setError(err?.message ?? "Unable to load the audit log.");
      });
    return () => {
      active = false;
    };
  }, [baseUrl]);

  const refreshAudit = useCallback(async () => {
    const response = await fetch(`${baseUrl}/api/admin/audit`, {
      headers: organizerHeaders,
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data?.message ?? `HTTP ${response.status}`);
    }
    setEvents(data.events);
  }, [baseUrl]);

  async function handleExpire() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${baseUrl}/api/admin/holds/expire`, {
        method: "POST",
        headers: organizerHeaders,
        body: JSON.stringify({ olderThanMs: Number(olderThanMs) }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.message ?? `HTTP ${response.status}`);
      }
      setResult(data);
      await refreshAudit();
    } catch (err) {
      setError(err?.message ?? "Unable to expire stale holds.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRefresh() {
    setError("");
    try {
      await refreshAudit();
    } catch (err) {
      setError(err?.message ?? "Unable to load the audit log.");
    }
  }

  return (
    <section
      aria-labelledby="operations-audit-title"
      className="mx-auto my-12 max-w-6xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-700">
            Build 8 · Operations
          </p>
          <h2
            className="mt-1 text-2xl font-semibold text-slate-900"
            id="operations-audit-title"
          >
            Holds &amp; audit trail
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Release unpaid holds past the selected age and review recent
            operational actions.
          </p>
        </div>
        <button
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          onClick={handleRefresh}
          type="button"
        >
          Refresh audit
        </button>
      </div>

      <div className="mt-5 flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-medium text-slate-700">
          Expire holds older than (milliseconds)
          <input
            className="w-56 rounded-lg border border-slate-300 px-3 py-2"
            min="0"
            onChange={(event) => setOlderThanMs(event.target.value)}
            step="1"
            type="number"
            value={olderThanMs}
          />
        </label>
        <button
          className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={busy || olderThanMs === ""}
          onClick={handleExpire}
          type="button"
        >
          {busy ? "Sweeping..." : "Run expiration sweep"}
        </button>
      </div>

      {error && (
        <p
          aria-live="polite"
          className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700"
        >
          {error}
        </p>
      )}
      {result && (
        <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Expired {result.expiredCount} hold(s) and released {result.releasedSeats} seat(s).
        </p>
      )}

      <div className="mt-6 overflow-hidden rounded-xl border border-slate-200">
        <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-800">
            Operational audit events
          </h3>
        </div>
        {events.length === 0 ? (
          <p className="px-4 py-5 text-sm text-slate-500">
            No operational events recorded yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {events.map((event, index) => (
              <li
                className="grid gap-1 px-4 py-3 sm:grid-cols-[minmax(9rem,1fr)_minmax(0,2fr)]"
                key={`${event.at}-${event.type}-${index}`}
              >
                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    {event.type}
                  </p>
                  <p className="text-xs text-slate-500">
                    {new Date(event.at).toLocaleString()} · {event.actorId}
                  </p>
                </div>
                <pre className="overflow-x-auto text-xs text-slate-600">
                  {JSON.stringify(event.details)}
                </pre>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
