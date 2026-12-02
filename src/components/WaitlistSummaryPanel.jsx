import { useState } from "react";

export default function WaitlistSummaryPanel({
  baseUrl = "http://127.0.0.1:3000",
  actorId = "org_1",
}) {
  const [eventId, setEventId] = useState("");
  const [summary, setSummary] = useState(null);
  const [promotion, setPromotion] = useState(null);
  const [errorText, setErrorText] = useState("");

  const headers = {
    "Content-Type": "application/json",
    "x-role": "ORGANIZER",
    "x-actor-id": actorId,
  };

  async function fetchSummary() {
    setErrorText("");
    try {
      const res = await fetch(
        `${baseUrl}/api/events/${encodeURIComponent(eventId.trim())}/summary`,
        { headers }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message ?? `HTTP ${res.status}`);
      setSummary(data.summary);
    } catch (err) {
      setErrorText(err?.message ?? "Failed to load summary");
    }
  }

  async function promoteNext() {
    setErrorText("");
    try {
      const res = await fetch(
        `${baseUrl}/api/events/${encodeURIComponent(eventId.trim())}/waitlist/promote`,
        { method: "POST", headers, body: JSON.stringify({}) }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message ?? `HTTP ${res.status}`);
      setPromotion(data);
      await fetchSummary();
    } catch (err) {
      setErrorText(err?.message ?? "Failed to promote waitlist");
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="border-b border-slate-100 pb-3">
        <span className="inline-block rounded-full bg-cyan-50 px-2.5 py-0.5 text-xs font-semibold text-cyan-800">
          Build 7 · Waitlist Promotion &amp; Summary
        </span>
        <h2 className="mt-1.5 text-lg font-semibold text-slate-900">
          Waitlist Promotion &amp; Event Summary
        </h2>
      </div>

      {errorText && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {errorText}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <input
          type="text"
          value={eventId}
          onChange={(e) => setEventId(e.target.value)}
          placeholder="Event ID (e.g. evt_...)"
          aria-label="Event ID"
          className="min-w-60 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
        />
        <button
          type="button"
          onClick={fetchSummary}
          className="rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
        >
          Load Summary
        </button>
        <button
          type="button"
          onClick={promoteNext}
          className="rounded-lg bg-cyan-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-cyan-800"
        >
          Promote Waitlist
        </button>
      </div>

      {promotion && (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Promoted {promotion.promotedEntry?.attendeeName} → Booking{" "}
          {promotion.booking?.reference}
        </p>
      )}

      {summary && (
        <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-cyan-200">
          {JSON.stringify(summary, null, 2)}
        </pre>
      )}
    </section>
  );
}