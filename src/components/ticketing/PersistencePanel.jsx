import { useState } from "react";
import { requestApi } from "./api.js";

export default function PersistencePanel({
  baseUrl = "",
  context,
}) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");
  const [flushing, setFlushing] = useState(false);

  async function handleFlush() {
    setFlushing(true);
    setError("");
    try {
      const data = await requestApi(baseUrl, "/api/admin/flush", {
        context,
        method: "POST",
      });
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
          <h2 className="text-lg font-semibold text-slate-900">
            Save updates
          </h2>
          <p className="text-sm text-slate-500">
            Save recent changes to the event platform.
          </p>
        </div>
        <button
          type="button"
          onClick={handleFlush}
          disabled={flushing}
          className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {flushing ? "Saving…" : "Save changes"}
        </button>
      </div>

      {error && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}
      {info && (
        <p role="status" className="text-sm text-emerald-800">
          Your changes have been saved.
        </p>
      )}
    </section>
  );
}