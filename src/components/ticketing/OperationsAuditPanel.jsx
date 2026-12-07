import { useState } from "react";
import { requestApi } from "./api.js";
import PersistencePanel from "./PersistencePanel.jsx";

function formatNaira(cents) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export default function OperationsAuditPanel({ baseUrl, context }) {
  const [revenue, setRevenue] = useState(null);
  const [auditEvents, setAuditEvents] = useState([]);
  const [bookingRef, setBookingRef] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const canOperate = context.role === "OPERATOR";

  async function refreshOperations() {
    setError("");
    try {
      const [revenueResult, auditResult] = await Promise.all([
        requestApi(baseUrl, "/api/revenue", { context }),
        requestApi(baseUrl, "/api/audit", { context }),
      ]);
      setRevenue(revenueResult);
      setAuditEvents(auditResult.events ?? []);
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function expireHolds() {
    setError("");
    setStatus("");
    try {
      const result = await requestApi(baseUrl, "/api/admin/holds/expire", {
        context,
        method: "POST",
        body: JSON.stringify({}),
      });
      setStatus(`Expired ${result.count} stale hold(s).`);
      await refreshOperations();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function refundBooking(event) {
    event.preventDefault();
    setError("");
    setStatus("");
    try {
      const result = await requestApi(
        baseUrl,
        `/api/bookings/${encodeURIComponent(bookingRef)}/refund`,
        {
          context,
          method: "POST",
          body: JSON.stringify({}),
        }
      );
      setStatus(`Refunded ${formatNaira(result.refundCents)}.`);
      await refreshOperations();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <div className="space-y-5">
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-xl font-bold text-slate-950">
              Platform overview
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Review ticket sales, refunds and recent activity.
            </p>
          </div>
          <button
            type="button"
            onClick={refreshOperations}
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Refresh summary
          </button>
        </div>
        {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
        {status && <p role="status" className="text-sm text-emerald-800">{status}</p>}

        {canOperate && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["Gross", revenue?.grossCents],
                ["Refunded", revenue?.refundedCents],
                ["Net", revenue?.netCents],
              ].map(([label, amount]) => (
                <div key={label} className="rounded-lg bg-slate-50 p-4">
                  <p className="text-xs uppercase tracking-wide text-slate-500">{label}</p>
                  <p className="mt-1 text-lg font-semibold text-slate-900">
                    {amount === undefined ? "—" : formatNaira(amount)}
                  </p>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={expireHolds}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                Expire stale holds
              </button>
              <form onSubmit={refundBooking} className="flex min-w-0 flex-1 gap-2">
                <input
                  required
                  value={bookingRef}
                  onChange={(event) => setBookingRef(event.target.value)}
                  aria-label="Booking reference to refund"
                  placeholder="Paid booking reference"
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Refund full balance
                </button>
              </form>
            </div>
          </>
        )}

        <div>
          <h3 className="mb-2 font-semibold text-slate-800">Recent operations</h3>
          <ol className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
            {auditEvents.length === 0 ? (
              <li className="py-4 text-sm text-slate-500">
                Select “Refresh summary” to load the audit trail.
              </li>
            ) : (
              auditEvents.slice().reverse().map((entry) => (
                <li key={entry.id} className="flex flex-wrap justify-between gap-2 py-2 text-xs">
                  <span className="font-medium text-slate-800">
                    {entry.action} · {entry.actorId} ({entry.role})
                  </span>
                  <time className="text-slate-500" dateTime={entry.at}>
                    {new Date(entry.at).toLocaleString()}
                  </time>
                </li>
              ))
            )}
          </ol>
        </div>
      </section>
      <PersistencePanel baseUrl={baseUrl} context={context} />
    </div>
  );
}
