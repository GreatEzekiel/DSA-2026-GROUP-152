export default function AccessControlPanel({ context, onContextChange }) {
  function update(field, value) {
    onContextChange({ ...context, [field]: value });
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
      <div className="border-b border-slate-100 pb-3">
        <span className="inline-block rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
          Build 6 · RBAC &amp; Idempotency
        </span>
        <h2 className="mt-1.5 text-lg font-semibold text-slate-900">
          Role Scope &amp; Idempotency Headers
        </h2>
        <p className="text-xs text-slate-500">
          Organizer owns events; Attendee books/cancels/joins waitlist; Staff scans assigned events only.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <select
          value={context.role}
          onChange={(event) => update("role", event.target.value)}
          aria-label="Role"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="OPERATOR">OPERATOR</option>
          <option value="ATTENDEE">ATTENDEE</option>
          <option value="ORGANIZER">ORGANIZER</option>
          <option value="STAFF">STAFF</option>
        </select>

        <input
          type="text"
          value={context.actorId}
          onChange={(event) => update("actorId", event.target.value)}
          placeholder="Actor ID"
          aria-label="Actor ID"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
        />

        <input
          type="text"
          value={context.assignedEvents}
          onChange={(event) => update("assignedEvents", event.target.value)}
          placeholder="Assigned event IDs (comma-separated)"
          aria-label="Assigned event IDs"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
        />

        <input
          type="text"
          value={context.idempotencyKey}
          onChange={(event) => update("idempotencyKey", event.target.value)}
          placeholder="Idempotency-Key"
          aria-label="Idempotency-Key"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
        />
      </div>
    </section>
  );
}