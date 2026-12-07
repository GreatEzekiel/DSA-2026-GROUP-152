import { useCallback, useEffect, useMemo, useState } from "react";
import AccountManagementPanel from "./components/AccountManagementPanel.jsx";
import EventDiscoveryPanel from "./components/ticketing/EventDiscoveryPanel.jsx";
import MyTicketsPanel from "./components/ticketing/MyTicketsPanel.jsx";
import OperationsAuditPanel from "./components/ticketing/OperationsAuditPanel.jsx";
import RestApiPanel from "./components/ticketing/RestApiPanel.jsx";
import WaitlistSummaryPanel from "./components/ticketing/WaitlistSummaryPanel.jsx";
import Navbar from "./components/Navbar.jsx";
import { createApiClient, requestApi } from "./components/ticketing/api.js";
import { useToast } from "./components/common/toastContext.js";
import LandingPage from "./pages/LandingPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import OrganizerEventsPage from "./pages/OrganizerEventsPage.jsx";

const ROLE_TABS = {
  OPERATOR: [
    { id: "Discover", label: "Explore events" },
    { id: "Ticketing", label: "Ticketing" },
    { id: "Waitlist", label: "Waitlist" },
    { id: "Operations", label: "Operations" },
    { id: "Accounts", label: "Accounts" },
  ],
  ATTENDEE: [
    { id: "Discover", label: "Explore events" },
    { id: "Ticketing", label: "Book tickets" },
    { id: "Tickets", label: "My tickets" },
    { id: "Waitlist", label: "Waitlist" },
  ],
  STAFF: [{ id: "Ticketing", label: "Check-in" }],
};

const LOGIN_ROLES = {
  "/login/attendee": "ATTENDEE",
  "/login/organizer": "ORGANIZER",
  "/login/staff": "STAFF",
  "/login/operator": "OPERATOR",
};

function contextForUser(user) {
  return {
    role: user.role,
    actorId: user.id,
    displayName: user.name,
    assignedEvents: (user.assignedEventIds ?? []).join(","),
    idempotencyKey: `booking-${user.id}`,
  };
}

export default function App() {
  const toast = useToast();
  const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
  const authApi = useMemo(() => createApiClient({ baseUrl }), [baseUrl]);
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [pathname, setPathname] = useState(window.location.pathname);
  const [requestedTab, setRequestedTab] = useState("Discover");
  const [events, setEvents] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [apiError, setApiError] = useState("");

  const context = useMemo(() => (user ? contextForUser(user) : null), [user]);
  const tabs = user ? ROLE_TABS[user.role] ?? [] : [];
  const activeTab = tabs.some((tab) => tab.id === requestedTab)
    ? requestedTab
    : (tabs[0]?.id ?? "Discover");

  const navigate = useCallback((path) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, "", path);
    }
    setPathname(path);
  }, []);

  useEffect(() => {
    function handlePopState() {
      setPathname(window.location.pathname);
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    let active = true;
    authApi
      .getSession()
      .then((result) => {
        if (active && result.authenticated) setUser(result.user);
      })
      .catch((error) => {
        if (active) setApiError(error.message);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authApi]);

  useEffect(() => {
    if (!user || user.role === "STAFF") return undefined;
    let active = true;
    requestApi(baseUrl, "/api/events?limit=100", { context })
      .then((data) => {
        if (!active) return;
        setEvents(data.events ?? []);
        setSelectedEvent((current) =>
          data.events?.find((event) => event.id === current?.id) ?? null
        );
        setApiError("");
      })
      .catch((error) => {
        if (active) setApiError(error.message);
      });
    return () => {
      active = false;
    };
  }, [baseUrl, context, user]);

  function handleAuthenticated(nextUser) {
    setUser(nextUser);
    setApiError("");
    setRequestedTab(nextUser.role === "STAFF" ? "Ticketing" : "Discover");
    toast.success(`Signed in as ${nextUser.name} (${nextUser.role})`);
    navigate("/");
  }

  async function handleLogout() {
    setApiError("");
    try {
      await authApi.logout();
      setUser(null);
      setEvents([]);
      setSelectedEvent(null);
      toast.info("Signed out successfully.");
      navigate("/");
    } catch (error) {
      setApiError(error.message);
      toast.error(error.message);
    }
  }

  function renderPanel() {
    if (activeTab === "Discover") {
      return (
        <EventDiscoveryPanel
          events={
            user.role === "OPERATOR"
              ? events.filter((event) => event.published)
              : events
          }
          onSelectEvent={(event) => {
            setSelectedEvent(event);
            setRequestedTab("Ticketing");
          }}
        />
      );
    }
    if (activeTab === "Ticketing") {
      return (
        <RestApiPanel
          baseUrl={baseUrl}
          context={context}
          selectedEvent={selectedEvent}
          onEventsChange={setEvents}
          onExploreEvents={() => setRequestedTab("Discover")}
        />
      );
    }
    if (activeTab === "Waitlist") {
      return (
        <WaitlistSummaryPanel
          baseUrl={baseUrl}
          context={context}
          events={events}
          selectedEvent={selectedEvent}
        />
      );
    }
    if (activeTab === "Tickets") {
      return <MyTicketsPanel baseUrl={baseUrl} context={context} />;
    }
    if (activeTab === "Operations") {
      return <OperationsAuditPanel baseUrl={baseUrl} context={context} />;
    }
    if (activeTab === "Accounts") {
      return <AccountManagementPanel baseUrl={baseUrl} context={context} />;
    }
    return null;
  }

  if (authLoading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f7f8f4]">
        <p className="text-sm font-semibold text-slate-600">
          Loading EventPulse.ng…
        </p>
      </main>
    );
  }

  if (!user) {
    const loginRole =
      LOGIN_ROLES[pathname] ?? (pathname === "/login" ? "ATTENDEE" : null);
    return loginRole ? (
      <LoginPage
        key={loginRole}
        role={loginRole}
        api={authApi}
        onAuthenticated={handleAuthenticated}
        onHome={() => navigate("/")}
      />
    ) : (
      <LandingPage baseUrl={baseUrl} onLogin={navigate} />
    );
  }

  if (user.role === "ORGANIZER") {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <Navbar user={user} onLogout={handleLogout} />
        <OrganizerEventsPage
          baseUrl={baseUrl}
          context={context}
        />
        {apiError && (
          <p role="status" className="fixed bottom-4 right-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-800 shadow-lg">
            {apiError}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4">
          <button
            type="button"
            onClick={() => setRequestedTab(tabs[0]?.id ?? "Discover")}
            className="flex items-center gap-3 text-left"
          >
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-700 text-lg font-black text-white">
              E
            </span>
            <span>
              <span className="block text-xs font-bold uppercase tracking-[0.16em] text-emerald-800">
                EventPulse.ng
              </span>
            </span>
          </button>
          <div className="flex items-center gap-4">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-slate-900">{user.name}</p>
              <p className="text-xs font-medium text-slate-500">
                {user.role.toLowerCase()}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Sign out
            </button>
          </div>
        </div>
        <nav
          aria-label="Role-aware navigation"
          className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-5 pb-3"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setRequestedTab(tab.id)}
              className={`rounded-full px-4 py-2 text-sm font-medium ${
                activeTab === tab.id
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-5 py-6">
        {apiError && (
          <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Something didn’t load. Please refresh and try again.
          </p>
        )}
        {renderPanel()}
      </main>
      <footer className="mx-auto max-w-7xl px-5 pb-8 text-xs text-slate-500">
        Find your next moment with EventPulse.ng.
      </footer>
    </div>
  );
}
