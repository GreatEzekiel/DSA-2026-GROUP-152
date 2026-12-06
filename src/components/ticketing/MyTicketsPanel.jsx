import { useCallback, useEffect, useMemo, useState } from "react";
import { createApiClient } from "./api.js";
import TicketQrCode from "../common/TicketQrCode.jsx";
import { useToast } from "../common/toastContext.js";

function formatNaira(amountCents) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

function formatDate(value) {
  if (!value) return "Date to be confirmed";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date to be confirmed"
    : new Intl.DateTimeFormat("en-NG", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

export default function MyTicketsPanel({ baseUrl, context }) {
  const toast = useToast();
  const api = useMemo(
    () => createApiClient({ baseUrl, context }),
    [baseUrl, context]
  );
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");
  const [cancellingRef, setCancellingRef] = useState(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setErrorText("");
    try {
      const result = await api.listOwnBookings();
      setBookings(result.bookings ?? []);
    } catch (error) {
      setErrorText(error.message);
    } finally {
      setLoading(false);
    }
  }, [api]);

  async function handleCancel(booking) {
    if (
      !window.confirm(
        `Are you sure you want to cancel your booking for "${booking.eventTitle}"? Released seats will become available to other attendees.`
      )
    ) {
      return;
    }
    setCancellingRef(booking.reference);
    setErrorText("");
    try {
      const result = await api.cancelBooking(booking.reference);
      const refundMsg =
        result?.refundCents > 0
          ? ` ${formatNaira(result.refundCents)} has been refunded.`
          : "";
      toast.success(
        `Booking ${booking.reference} cancelled successfully.${refundMsg}`
      );
      await loadBookings();
    } catch (error) {
      setErrorText(error.message);
      toast.error(error.message);
    } finally {
      setCancellingRef(null);
    }
  }

  useEffect(() => {
    let active = true;
    api
      .listOwnBookings()
      .then((result) => {
        if (active) setBookings(result.bookings ?? []);
      })
      .catch((error) => {
        if (active) setErrorText(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api]);

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-950">Your tickets</h2>
          <p className="mt-1 text-sm text-slate-600">
            Your bookings are private to your account.
          </p>
        </div>
        <button
          type="button"
          onClick={loadBookings}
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
      {loading ? (
        <p className="py-6 text-sm text-slate-500">Loading your tickets…</p>
      ) : bookings.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 px-5 py-10 text-center">
          <h3 className="font-semibold text-slate-900">No tickets yet</h3>
          <p className="mt-2 text-sm text-slate-600">
            Your event bookings will appear here after you reserve tickets.
          </p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {bookings.map((booking) => (
            <li
              key={booking.id}
              className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 p-4"
            >
              <div>
                <h3 className="font-semibold text-slate-900">
                  {booking.eventTitle}
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  {booking.tierName} · {booking.quantity} ticket(s)
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Ref: <span className="font-mono font-semibold">{booking.reference}</span> · {formatDate(booking.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-4">
                {booking.status !== "CANCELLED" && (
                  <TicketQrCode
                    value={booking.reference}
                    title={`${booking.eventTitle} · ${booking.tierName}`}
                  />
                )}
                <div className="flex flex-col items-end gap-2">
                  <div className="text-right">
                    <p className="font-semibold text-slate-900">
                      {formatNaira(booking.totalCents)}
                    </p>
                    <span
                      className={`mt-1 inline-block rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${
                        booking.status === "CONFIRMED"
                          ? "bg-emerald-100 text-emerald-800"
                          : booking.status === "CANCELLED"
                          ? "bg-rose-100 text-rose-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {booking.status.toLowerCase()}
                    </span>
                  </div>
                  {booking.status !== "CANCELLED" && (
                    <button
                      type="button"
                      disabled={cancellingRef === booking.reference}
                      onClick={() => handleCancel(booking)}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100 hover:border-rose-300 disabled:opacity-50"
                    >
                      {cancellingRef === booking.reference
                        ? "Cancelling…"
                        : "Cancel booking"}
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
