import { useState } from "react";

export default function PersistencePanel({ baseUrl = "http://127.0.0.1:3000" }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");
  const [flushing, setFlushing] = useState(false);

  async function handleFlush() {
    setFlushing(true);
    setError("");
    try {
      const res = await fetch(`${baseUrl}/api/admin/flush`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message ?? `HTTP ${res.status}`);
      }
      setInfo(data);
    } catch (err) {
      setError(err?.message ?? "Failed to flush snapshot");
    } finally {
      setFlushing(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-block rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-semibold text-purple-700">
            Build 5 · Durable Persistence
          </span>
          <h2 className="mt-1.5 text-lg font-semibold text-slate-900">
            JSON Snapshot & Atomic Flush
          </h2>
          <p className="text-xs text-slate-500">
            Persists events, tiers, bookings, and FIFO waitlists across restarts.
          </p>
        </div>
        <button
          type="button"
          onClick={handleFlush}
          disabled={flushing}
          className="rounded-lg bg-purple-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-purple-800 disabled:opacity-50"
        >
          {flushing ? "Flushing..." : "Flush to Disk"}
        </button>
      </div>

      {error && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}
      {info && (
        <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-purple-200">
          {JSON.stringify(info, null, 2)}
        </pre>
      )}
    </section>
  );
}