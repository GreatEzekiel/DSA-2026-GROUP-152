export default function BuildOneDomainCard() {
  return (
    <section className="max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
        Build 1 · Domain Core
      </span>
      <h1 className="mt-3 text-xl font-bold text-slate-900">
        Event Ticketing &amp; Booking
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        Domain rules live in <code className="rounded bg-slate-100 px-1.5 py-0.5">src/domain/</code>{" "}
        with zero React or HTTP dependencies. Run{" "}
        <code className="rounded bg-slate-100 px-1.5 py-0.5">npm run demo</code> and{" "}
        <code className="rounded bg-slate-100 px-1.5 py-0.5">npm run benchmark</code>{" "}
        in the terminal to verify Build 1.
      </p>
    </section>
  );
}