export default function Navbar({ user, onLogout }) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <span>Event Tickets</span>
          <span className="text-slate-300">|</span>
          <span className="text-indigo-700">My events</span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="font-medium text-slate-700">
            {user?.name ?? "Organizer"} · {user?.role?.toLowerCase() ?? "organizer"}
          </span>
          <span className="text-slate-300">|</span>
          <button
            type="button"
            onClick={onLogout}
            className="font-medium text-indigo-700 hover:text-indigo-900"
          >
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
