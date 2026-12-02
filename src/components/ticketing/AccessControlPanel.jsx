import { useState } from "react";

export default function AccessControlPanel({ onContextChange }) {
  const [role, setRole] = useState("ATTENDEE");
  const [actorId, setActorId] = useState("attendee_1");
  const [assignedEvents, setAssignedEvents] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("idem-key-001");

  function notify(next) {
    onContextChange?.(next);
  }

  function handleRoleChange(e) {
    const nextRole = e.target.value;
    setRole(nextRole);
    notify({ role: nextRole, actorId, assignedEvents, idempotencyKey });
  }

  function handleActorChange(e) {
    const nextActor = e.target.value;
    setActorId(nextActor);
    notify({ role, actorId: nextActor, assignedEvents, idempotencyKey });
  }

  function handleAssignedChange(e) {
    const nextAssigned = e.target.value;
    setAssignedEvents(nextAssigned);
    notify({ role, actorId, assignedEvents: nextAssigned, idempotencyKey });
  }

  function handleKeyChange(e) {
    const nextKey = e.target.value;
    setIdempotencyKey(nextKey);
    notify({ role, actorId, assignedEvents, idempotencyKey: nextKey });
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
          value={role}
          onChange={handleRoleChange}
          aria-label="Role"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        >
          <option value="ATTENDEE">ATTENDEE</option>
          <option value="ORGANIZER">ORGANIZER</option>
          <option value="STAFF">STAFF</option>
        </select>

        <input
          type="text"
          value={actorId}
          onChange={handleActorChange}
          placeholder="Actor ID (e.g. org_1 or ada)"
          aria-label="Actor ID"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
        />

        <input
          type="text"
          value={assignedEvents}
          onChange={handleAssignedChange}
          placeholder="Assigned event IDs (comma-separated)"
          aria-label="Assigned event IDs"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
        />

        <input
          type="text"
          value={idempotencyKey}
          onChange={handleKeyChange}
          placeholder="Idempotency-Key"
          aria-label="Idempotency-Key"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
        />
      </div>
    </section>
  );
}