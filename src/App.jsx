import { useMemo, useState } from "react";
import OperationsAuditPanel from "./components/ticketing/OperationsAuditPanel.jsx";
import "./App.css";

const events = [
  {
    id: "after-hours",
    category: "Music",
    title: "After Hours",
    venue: "The Glasshouse",
    city: "Brooklyn, NY",
    date: "JAN 23",
    price: 32,
    art: "violet",
    label: "LIVE MUSIC",
  },
  {
    id: "table-for-two",
    category: "Food & drink",
    title: "A Table for Two",
    venue: "Juniper Room",
    city: "New York, NY",
    date: "FEB 07",
    price: 48,
    art: "orange",
    label: "DINNER CLUB",
  },
  {
    id: "slow-sunday",
    category: "Wellness",
    title: "Slow Sunday",
    venue: "The Loft Studio",
    city: "Queens, NY",
    date: "FEB 14",
    price: 24,
    art: "green",
    label: "RESET & RESTORE",
  },
  {
    id: "make-something",
    category: "Arts",
    title: "Make Something",
    venue: "Atelier 09",
    city: "Brooklyn, NY",
    date: "MAR 02",
    price: 36,
    art: "blue",
    label: "CREATIVE WORKSHOP",
  },
];

const categories = ["Everything", "Music", "Arts", "Food & drink", "Wellness"];

function EventCard({ event, isSaved, onToggleSave }) {
  return (
    <article className="event-card">
      <div className={`event-art event-art--${event.art}`}>
        <span className="event-art__label">{event.label}</span>
        <span className="event-date">{event.date}</span>
        <button
          aria-label={isSaved ? `Remove ${event.title} from saved events` : `Save ${event.title}`}
          aria-pressed={isSaved}
          className={`save-button${isSaved ? " is-saved" : ""}`}
          onClick={() => onToggleSave(event.id)}
          type="button"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M20.8 4.7a5.5 5.5 0 0 0-7.8 0L12 5.8l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.4 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z" />
          </svg>
        </button>
      </div>
      <div className="event-card__body">
        <div>
          <p className="event-card__category">{event.category}</p>
          <h3>{event.title}</h3>
          <p className="event-card__venue">
            {event.venue} <span aria-hidden="true">·</span> {event.city}
          </p>
        </div>
        <p className="event-card__price">
          <strong>${event.price}</strong>
          <span> / person</span>
        </p>
      </div>
    </article>
  );
}

export default function App() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Everything");
  const [savedIds, setSavedIds] = useState([]);

  const visibleEvents = useMemo(() => {
    const searchTerm = query.trim().toLowerCase();
    return events.filter((event) => {
      const matchesCategory =
        category === "Everything" || event.category === category;
      const matchesSearch =
        searchTerm.length === 0 ||
        `${event.title} ${event.venue} ${event.city} ${event.category}`
          .toLowerCase()
          .includes(searchTerm);
      return matchesCategory && matchesSearch;
    });
  }, [category, query]);

  function toggleSaved(id) {
    setSavedIds((current) =>
      current.includes(id)
        ? current.filter((savedId) => savedId !== id)
        : [...current, id]
    );
  }

  return (
    <div className="site-shell">
      <header className="site-header">
        <a aria-label="Gather home" className="brand" href="#home">
          <span aria-hidden="true" className="brand-mark">
            g
          </span>
          <span>gather</span>
        </a>
        <nav aria-label="Main navigation" className="main-nav">
          <a className="main-nav__active" href="#events">
            Discover
          </a>
          <a href="#how-it-works">How it works</a>
        </nav>
        <a className="header-cta" href="#events">
          Explore events <span aria-hidden="true">↗</span>
        </a>
      </header>

      <main id="home">
        <section aria-labelledby="hero-title" className="hero">
          <div className="hero-copy">
            <p className="eyebrow">
              <span aria-hidden="true" className="eyebrow-dot" />
              GOOD THINGS HAPPEN WHEN WE GATHER
            </p>
            <h1 id="hero-title">
              Make room for
              <br />
              <span>a little</span> wonder.
            </h1>
            <p className="hero-description">
              Find the moments, people, and places that make your city feel
              like yours.
            </p>
            <a className="primary-button" href="#events">
              Explore events <span aria-hidden="true">↓</span>
            </a>
            <p className="hero-note">
              Small plans. Great stories. All in one place.
            </p>
          </div>

          <div aria-label="Featured event preview" className="hero-art">
            <div className="hero-art__sun" />
            <div className="hero-art__disc hero-art__disc--back" />
            <div className="hero-art__disc hero-art__disc--front" />
            <div className="hero-art__caption">
              <span>THE WEEKEND EDIT</span>
              <strong>Take the scenic route.</strong>
            </div>
            <span className="hero-art__stamp">OUT<br />THERE</span>
            <span className="hero-art__spark hero-art__spark--one">✳</span>
            <span className="hero-art__spark hero-art__spark--two">✳</span>
          </div>

          <div className="search-bar">
            <label className="search-field" htmlFor="event-search">
              <span aria-hidden="true" className="search-icon">
                <svg viewBox="0 0 24 24">
                  <circle cx="10.8" cy="10.8" r="6.8" />
                  <path d="m16 16 4.2 4.2" />
                </svg>
              </span>
              <span className="search-field__text">
                <span className="search-field__label">WHAT SOUNDS GOOD?</span>
                <input
                  autoComplete="off"
                  id="event-search"
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Try live music, dinner..."
                  type="search"
                  value={query}
                />
              </span>
            </label>
            <div aria-hidden="true" className="search-divider" />
            <div className="location-field">
              <span aria-hidden="true" className="location-icon">
                <svg viewBox="0 0 24 24">
                  <path d="M19 10.1c0 5-7 11-7 11s-7-6-7-11a7 7 0 1 1 14 0Z" />
                  <circle cx="12" cy="10" r="2.2" />
                </svg>
              </span>
              <span>
                <span className="search-field__label">WHERE</span>
                <span className="location-value">New York City</span>
              </span>
            </div>
            <a className="search-submit" href="#events">
              Search <span aria-hidden="true">↗</span>
            </a>
          </div>
        </section>

        <section aria-labelledby="events-title" className="events-section" id="events">
          <div className="section-heading">
            <div>
              <p className="eyebrow">YOUR NEXT GOOD MEMORY</p>
              <h2 id="events-title">A few things to look forward to.</h2>
            </div>
            <p className="section-aside">
              Fresh ideas for your calendar
              <span aria-hidden="true"> ↗</span>
            </p>
          </div>

          <div aria-label="Filter events by category" className="category-list">
            {categories.map((item) => (
              <button
                aria-pressed={category === item}
                className={`category-chip${category === item ? " is-active" : ""}`}
                key={item}
                onClick={() => setCategory(item)}
                type="button"
              >
                {item}
              </button>
            ))}
            <span aria-live="polite" className="saved-count">
              {savedIds.length > 0 ? `${savedIds.length} saved` : ""}
            </span>
          </div>

          <div aria-live="polite" className="event-grid">
            {visibleEvents.length > 0 ? (
              visibleEvents.map((event) => (
                <EventCard
                  event={event}
                  isSaved={savedIds.includes(event.id)}
                  key={event.id}
                  onToggleSave={toggleSaved}
                />
              ))
            ) : (
              <p className="empty-state">
                No events match that search. Try another name or category.
              </p>
            )}
          </div>
          <p className="preview-note">
            Preview events shown for design demonstration.
          </p>
        </section>

        <section aria-labelledby="how-title" className="how-section" id="how-it-works">
          <div className="how-section__intro">
            <p className="eyebrow">LESS SCROLLING, MORE LIVING</p>
            <h2 id="how-title">Your kind of plans, made simple.</h2>
          </div>
          <div className="how-step">
            <span className="step-number">01</span>
            <h3>Find your thing</h3>
            <p>Browse one-of-a-kind events made for the way you like to spend time.</p>
          </div>
          <div className="how-step">
            <span className="step-number">02</span>
            <h3>Bring your people</h3>
            <p>Pick a date, save a spot, and make the group chat plans official.</p>
          </div>
          <div className="how-step">
            <span className="step-number">03</span>
            <h3>Be right there</h3>
            <p>Show up curious. Leave with a story you’ll tell more than once.</p>
          </div>
        </section>

        <OperationsAuditPanel />
      </main>

      <footer className="site-footer">
        <a aria-label="Gather home" className="brand brand--footer" href="#home">
          <span aria-hidden="true" className="brand-mark">g</span>
          <span>gather</span>
        </a>
        <p>Make today a little more memorable.</p>
        <a href="#home">Back to top ↑</a>
      </footer>
    </div>
  );
}
