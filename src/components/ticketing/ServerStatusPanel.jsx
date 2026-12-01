import { useState } from "react";

export default function ServerStatusPanel({ baseUrl = "http://127.0.0.1:3000" }) {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function checkHealth() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      setHealth(data);
    } catch (err) {
      setError(err?.message ?? "Unable to reach /health");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
            Build 3 · Architecture &amp; Server
          </span>
          <h2 className="mt-1.5 text-lg font-semibold text-slate-900">
            Server &amp; State Machine Status
          </h2>
          <p className="text-xs text-slate-500">
            Layers: Domain → Application (State Machine) → Server (/health &amp; static)
          </p>
        </div>
        <button
          type="button"
          onClick={checkHealth}
          disabled={loading}
          className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? "Checking..." : "Check /health"}
        </button>
      </div>

      {error && (
        <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      {health && (
        <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-emerald-300">
          {JSON.stringify(health, null, 2)}
        </pre>
      )}
    </section>
  );
}