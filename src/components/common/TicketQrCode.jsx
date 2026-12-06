import { useEffect, useState } from "react";
import QRCode from "qrcode";

export default function TicketQrCode({ value, title = "Ticket QR Code" }) {
  const [svgMarkup, setSvgMarkup] = useState("");
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    let active = true;
    if (!value) return;
    QRCode.toString(value, {
      type: "svg",
      margin: 1,
      color: { dark: "#090d16", light: "#ffffff" },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {
        if (active) setSvgMarkup("");
      });

    return () => {
      active = false;
    };
  }, [value]);

  if (!svgMarkup) {
    return (
      <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-slate-100 text-[10px] font-mono text-slate-400">
        QR
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="group relative flex flex-col items-center rounded-xl border border-slate-200 bg-white p-2 transition hover:border-emerald-500 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
        title="Click to enlarge ticket pass for scanning"
      >
        <div
          className="h-16 w-16"
          dangerouslySetInnerHTML={{ __html: svgMarkup }}
        />
        <span className="mt-1 text-[10px] font-bold tracking-tight text-slate-500 group-hover:text-emerald-700">
          View pass
        </span>
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => setIsOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl transition-all"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  EventPulse Entry Pass
                </p>
                <h4 className="text-base font-extrabold text-slate-950">{title}</h4>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-sm font-bold text-slate-600 hover:bg-slate-200"
                aria-label="Close pass dialog"
              >
                ✕
              </button>
            </div>

            <div className="my-6 flex flex-col items-center justify-center">
              <div
                className="h-56 w-56 rounded-2xl border border-slate-100 bg-white p-2 shadow-inner"
                dangerouslySetInnerHTML={{ __html: svgMarkup }}
              />
              <p className="mt-4 font-mono text-sm font-extrabold tracking-wider text-slate-900">
                {value}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Present this QR code to Event Staff at the door for entry.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="w-full rounded-xl bg-slate-900 py-3 text-xs font-bold text-white transition hover:bg-slate-800"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
