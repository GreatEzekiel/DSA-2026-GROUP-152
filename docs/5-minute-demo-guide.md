# EventPulse.ng Full Demo Runbook

This runbook prepares a local demo, gives a concise five-minute presentation path, and lists optional workflows for a longer review. The app has separate Attendee, Organizer, Staff, and Operator experiences. Sample listings and demo credentials are local-only.

## Prepare the demo

Run these commands from the project directory before launching the app:

```bash
npm install
npm run seed:demo
ALLOW_DEMO_ACCOUNTS=true npm run seed:demo:accounts
npm run dev:all
```

The catalog seeder creates 200 published sample events across 20 cities in Nigeria, each with two ticket tiers. The account seeder requires at least one event and assigns demo Staff to a published event; it prints that event's title. Both seeders use `data/store.json` and `data/auth.json` by default, or the paths in `DATA_FILE` and `AUTH_DATA_FILE`. Seed before starting the servers so the API loads the prepared data. Open `http://localhost:5173`.

The demo seeder refuses to mix its records into a catalog containing non-demo events. Use a separate local data file for a fresh demo if your existing store contains your own events. Do not run demo-account seeding in production.

### Demo sign-ins

Use the **Use demo** button on the login form to fill credentials, or enter these values:

| Role | Portal | Email | Password |
| :-- | :-- | :-- | :-- |
| Attendee | `/login/attendee` | `attendeedemo@example.test` | `Attendee-Demo-2026!N7` |
| Organizer | `/login/organizer` | `organizerdemo@example.test` | `Organizer-Demo-2026!R4` |
| Staff | `/login/staff` | `staffdemo@example.test` | `Staff-Demo-2026!T9` |
| Operator | `/login/operator` | `operatordemo@example.test` | `Operator-Demo-2026!K2` |

The sign-in buttons use seeded accounts. If they are unavailable, confirm both seed commands completed and restart the API. Staff access is limited to the event title printed by `seed:demo:accounts`.

## Five-minute presentation

### 0:00–1:00 — Product and architecture

**Show:** Public landing page, then point out the event discovery experience.

**Say:** “EventPulse.ng connects event discovery, ticket booking, organizer management, door check-in, and platform operations. The app separates pure ticketing rules from application services, persistence, the HTTP API, and the React interface. Money is represented in whole kobo, and authenticated sessions determine each user's permissions.”

### 1:00–2:00 — Explore events and book

**Show:** Sign in as Attendee, open **Explore events**, search for a city such as `Lagos`, and try a price sort. Select an event and use **Book tickets** to reserve one ticket. Complete the mock payment if the booking is held, then open **My tickets** and show **View pass**.

**Say:** “Attendees can search and filter the published catalog, book only against available capacity, and see their own bookings. The ticket pass contains a QR code for check-in. Sorting uses a custom stable merge sort, and price values remain integer kobo through the domain and API.”

### 2:00–3:00 — Organizer event management

**Show:** Sign out, sign in as Organizer, and open **My events**. Create a draft with a title, city, and future start date. Add a ticket tier with a Naira price and capacity, then publish it. Show its sold/capacity information and event bookings if available.

**Say:** “An Organizer can create a private draft, define ticket inventory, and publish when it's ready. Unpublished events stay out of attendee discovery. Organizer event and booking views are scoped to events owned by that account.”

### 3:00–4:00 — Staff check-in

**Show:** Sign out and sign in as Staff. Use a booking reference or the attendee QR contents for a ticket belonging to the Staff account's assigned event. Submit **Check in ticket** and show the result. For a quick end-to-end scan, first book a ticket for the assigned event as Attendee.

**Say:** “Staff have a focused check-in screen. The server checks the Staff member's stored event assignment and the ticket state before accepting a scan, so a ticket cannot be checked in twice or scanned outside the assigned event.”

### 4:00–5:00 — Operator controls and close

**Show:** Sign in as Operator, open **Operations** to review revenue and recent activity, then open **Accounts** to show role and Staff assignment management.

**Say:** “The Operator manages account approvals and assignments and can review platform operations. Booking lifecycle changes are recorded in the audit feed, while revenue is reported as gross, refunded, and net whole-kobo totals. EventPulse brings the attendee, organizer, venue, and platform workflows into one system.”

## Optional extended workflows

Use these if the review allows extra time:

- **Waitlist:** As Attendee, open **Waitlist**, choose an event, and join its queue. The queue is FIFO and backed by a linked-list implementation. Seeded events have ample capacity, so use the terminal lifecycle demo below to show sold-out behavior and promotion without changing the sample catalog.
- **Cancellation and refund:** In **My tickets**, cancel an eligible booking before the event date begins. A paid booking receives an automatic refund for its remaining balance; released seats may promote a fitting waitlist entry.
- **Operator refund:** In **Operations**, enter a paid booking reference to issue a full or partial refund and refresh revenue and audit details.
- **Account approval:** Register a new Organizer or Staff account from its role portal. The request remains pending; an Operator can review it in **Accounts** and approve it. Staff also needs an event assignment before activation.
- **Organizer booking list:** As Organizer, expand bookings on an event you own to show attendee reservations scoped to that event.
- **Persistence:** Restart the API and show that events, tiers, bookings, and account sessions use separate file-backed stores. The operations audit feed is in-memory and starts fresh after an API restart.

### Terminal lifecycle demo

The scripted service-level demonstration runs the main domain transitions against an in-memory repository, independently of the web demo accounts:

```bash
npm run demo:5min
```

It illustrates event publication, booking and payment, sold-out rejection, FIFO waitlisting, assigned Staff scanning, and cancellation/refund. To show the full HTTP-backed e2e walkthrough instead, run:

```bash
npm run test:e2e
```

## Shutdown

Stop the combined development servers with `Ctrl+C` in the terminal running `npm run dev:all`.
