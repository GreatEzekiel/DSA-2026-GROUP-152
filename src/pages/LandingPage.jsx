import { useEffect, useMemo, useState } from "react";
import { createApiClient } from "../components/ticketing/api.js";

const PORTALS = [
  {
    title: "Attending an event?",
    description: "Create an attendee account to explore events, book tickets and view only your own bookings.",
    label: "Attendee sign in",
    path: "/login/attendee",
  },
  {
    title: "Organising an event?",
    description: "Request Organizer access to create listings, manage ticket tiers and publish your events.",
    label: "Organizer sign in",
    path: "/login/organizer",
  },
  {
    title: "Working at the door?",
    description: "Request Staff access. After approval, check in guests for events assigned to you.",
    label: "Staff sign in",
    path: "/login/staff",
  },
  {
    title: "Managing the platform?",
    description: "Manage account access, refunds and event operations.",
    label: "Operator sign in",
    path: "/login/operator",
  },
];

function formatPrice(priceCents) {
  if (typeof priceCents !== "number" || priceCents <= 0) return "Free entry";
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(priceCents / 100);
}

function formatDate(startsAt) {
  const date = new Date(startsAt);
  return Number.isNaN(date.getTime())
    ? "Date to be announced"
    : new Intl.DateTimeFormat("en-NG", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(date);
}

export default function LandingPage({ baseUrl, onLogin }) {
  const api = useMemo(() => createApiClient({ baseUrl }), [baseUrl]);
  const [events, setEvents] = useState([]);
  const [errorText, setErrorText] = useState("");

  useEffect(() => {
    let active = true;
    api
      .listEvents({ limit: 6, offset: 0 })
      .then((result) => {
        if (!active) return;
        setEvents(result.events ?? []);
        setErrorText("");
      })
      .catch((error) => {
        if (active) setErrorText(error.message);
      });
    return () => {
      active = false;
    };
  }, [api]);

  return (
    <div className="min-h-screen bg-[#f7f8f4] text-slate-950">
      <header className="border-b border-slate-200/80 bg-white/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <a href="/" className="flex items-center gap-3" aria-label="EventPulse.ng home">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-700 text-lg font-black text-white">
              E
            </span>
            <span className="text-lg font-extrabold tracking-tight">
              EventPulse<span className="text-emerald-700">.ng</span>
            </span>
          </a>
          <nav aria-label="Main navigation" className="flex items-center gap-5">
            <a
              href="#events"
              className="hidden text-sm font-medium text-slate-600 hover:text-slate-950 sm:inline"
            >
              Explore events
            </a>
            <button
              type="button"
              onClick={() => onLogin("/login/attendee")}
              className="rounded-full bg-slate-950 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800"
            >
              Attendee sign in
            </button>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative isolate overflow-hidden bg-slate-950 text-white">
          <div className="absolute -right-32 -top-40 -z-10 h-[34rem] w-[34rem] rounded-full bg-emerald-500/25 blur-3xl" />
          <div className="absolute -bottom-64 left-1/4 -z-10 h-[30rem] w-[30rem] rounded-full bg-teal-500/15 blur-3xl" />
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-[1.05fr_0.95fr]">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-2 rounded-full border border-emerald-200/20 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Find your next moment
              </p>
              <h1 className="mt-7 text-5xl font-black leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
                Good plans.
                <br />
                Great{" "}
                <span className="text-emerald-300">memories.</span>
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">
                Discover the people, ideas, music and experiences bringing
                Nigeria together. Find your event and make the day yours.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <a
                  href="#events"
                  className="rounded-full bg-emerald-400 px-6 py-3.5 text-sm font-bold text-slate-950 transition hover:bg-emerald-300"
                >
                  Explore upcoming events
                </a>
                <button
                  type="button"
                  onClick={() => onLogin("/login/organizer")}
                  className="rounded-full border border-white/20 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10"
                >
                  Organizer sign in
                </button>
              </div>
              <div className="mt-12 flex flex-wrap gap-x-8 gap-y-3 text-sm text-slate-300">
                <span>Discover local experiences</span>
                <span>Book with confidence</span>
                <span>Arrive ticket-ready</span>
              </div>
            </div>

            <div className="relative mx-auto w-full max-w-xl">
              <div className="absolute -inset-4 rotate-3 rounded-[2rem] bg-gradient-to-br from-emerald-400/30 to-cyan-400/10 blur-sm" />
              <div className="relative overflow-hidden rounded-[1.7rem] border border-white/10 bg-white p-3 shadow-2xl shadow-black/30">
                <div className="relative flex min-h-[25rem] flex-col justify-between overflow-hidden rounded-[1.25rem] bg-gradient-to-br from-emerald-800 via-teal-800 to-slate-900 p-7 sm:p-9">
                  <div className="absolute -right-16 top-9 h-56 w-56 rounded-full border-[34px] border-white/10" />
                  <div className="absolute -bottom-20 -left-12 h-64 w-64 rounded-full border-[42px] border-emerald-200/10" />
                  <div className="relative">
                    <span className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-100">
                      The city is your stage
                    </span>
                    <p className="mt-8 max-w-sm text-4xl font-black leading-tight">
                      There&apos;s always something happening.
                    </p>
                  </div>
                  <div className="relative flex items-end justify-between gap-5">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-100/70">
                        Your next story
                      </p>
                      <p className="mt-2 text-xl font-bold">Starts right here.</p>
                    </div>
                    <span className="grid h-14 w-14 place-items-center rounded-full bg-emerald-300 text-2xl font-bold text-slate-950">
                      →
                    </span>
                  </div>
                </div>
              </div>
              <div className="absolute -bottom-6 -left-5 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xl sm:-left-10">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  From Lagos to everywhere
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  Find your people. Feel the moment.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section id="events" className="mx-auto max-w-7xl px-5 py-20 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">
                The good stuff
              </p>
              <h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
                Events worth showing up for
              </h2>
              <p className="mt-3 max-w-xl text-slate-600">
                Explore what&apos;s coming up and save a spot for something
                memorable.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onLogin("/login/attendee")}
              className="text-sm font-bold text-emerald-800 hover:text-emerald-950"
            >
              Attendee sign in to book <span aria-hidden="true">→</span>
            </button>
          </div>

          {errorText && (
            <p role="status" className="mt-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Events are temporarily unavailable. Please try again shortly.
            </p>
          )}
          {events.length > 0 ? (
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {events.map((event, index) => (
                <article
                  key={event.id}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
                >
                  <div
                    className={`relative h-40 overflow-hidden ${
                      index % 3 === 0
                        ? "bg-gradient-to-br from-emerald-800 to-teal-500"
                        : index % 3 === 1
                          ? "bg-gradient-to-br from-indigo-800 to-violet-500"
                          : "bg-gradient-to-br from-orange-700 to-rose-400"
                    }`}
                  >
                    <div className="absolute -right-6 -top-12 h-44 w-44 rounded-full border-[24px] border-white/15" />
                    <div className="absolute bottom-4 left-5 rounded-full bg-black/20 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur">
                      {event.city || event.venue || "Nigeria"}
                    </div>
                  </div>
                  <div className="p-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-800">
                      {formatDate(event.startsAt)}
                    </p>
                    <h3 className="mt-2 line-clamp-2 text-lg font-bold text-slate-950">
                      {event.title}
                    </h3>
                    <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                      <span className="truncate text-sm text-slate-500">
                        {event.venue || event.city || "Venue details to follow"}
                      </span>
                      <span className="shrink-0 text-sm font-bold text-slate-900">
                        {formatPrice(event.priceCents)}
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : !errorText ? (
            <div className="mt-8 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <p className="text-lg font-bold text-slate-800">
                The next great event is just around the corner.
              </p>
              <p className="mt-2 text-sm text-slate-500">
                Check back soon or sign in to create your own event.
              </p>
              <button
                type="button"
                onClick={() => onLogin("/login/attendee")}
                className="mt-5 rounded-full bg-slate-950 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                Attendee sign in
              </button>
            </div>
          ) : null}
        </section>

        <section className="border-y border-slate-200 bg-white">
          <div className="mx-auto grid max-w-7xl gap-8 px-5 py-14 sm:px-8 md:grid-cols-3">
            {[
              ["Discover", "Find events that match your interests and your city."],
              ["Book", "Reserve your place with a simple, clear ticket flow."],
              ["Experience", "Keep your ticket handy and enjoy being there."],
            ].map(([title, description], index) => (
              <div key={title} className="flex gap-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-50 font-bold text-emerald-800">
                  0{index + 1}
                </span>
                <div>
                  <h3 className="font-bold text-slate-950">{title}</h3>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    {description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">
              Choose your portal
            </p>
            <h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
              Here for the event, or helping make it happen?
            </h2>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PORTALS.map((portal) => (
              <article
                key={portal.path}
                className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <h3 className="text-lg font-bold text-slate-950">
                  {portal.title}
                </h3>
                <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">
                  {portal.description}
                </p>
                <button
                  type="button"
                  onClick={() => onLogin(portal.path)}
                  className="mt-5 w-fit rounded-full bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800"
                >
                  {portal.label}
                </button>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="bg-slate-950 text-slate-300">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-7 text-sm sm:px-8">
          <span className="font-bold text-white">
            EventPulse<span className="text-emerald-300">.ng</span>
          </span>
          <span>Made for moments that bring us together.</span>
          <button
            type="button"
            onClick={() => onLogin("/login/attendee")}
            className="font-semibold text-emerald-300 hover:text-white"
          >
            Attendee sign in
          </button>
        </div>
      </footer>
    </div>
  );
}
