export default function App() {
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-lg w-full rounded-xl bg-white p-6 shadow-sm border border-slate-200">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Event Ticketing & Booking
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Build 1 domain core is active in <code>src/domain/</code>. Run{" "}
          <code className="rounded bg-slate-100 px-1.5 py-0.5">npm run demo</code>{" "}
          in the terminal to verify booking rules.
        </p>
      </div>
    </main>
  );
}