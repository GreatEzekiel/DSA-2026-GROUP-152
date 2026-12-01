# Event Ticketing & Booking Platform (Capstone)

A performant event ticketing and booking platform built with **React 19**, **Vite 8**, **Tailwind CSS v4**, and native ES modules. This project implements core domain logic for event inventory, ticket reservation rules, first-in-first-out (FIFO) waitlists, fast O(1) booking lookups, custom stable merge sorting, and multi-criteria event search/filtering.

---

## Table of Contents

- [Project Overview](#project-overview)
- [Key Features](#key-features)
- [Architecture & Data Structures](#architecture--data-structures)
- [Tech Stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Installation](#installation)
- [Available Scripts](#available-scripts)
- [Project Structure](#project-structure)
- [Documentation & Testing](#documentation--testing)
- [License](#license)

---

## Project Overview

The capstone project models an event ticketing system designed for high reliability, algorithmic efficiency, and zero inventory overselling:

1. **Capacity & Overselling Prevention**: Ensures total bookings never exceed defined tier capacities.
2. **Whole-Cent Currency**: Prices are stored strictly in whole cents (integers) to prevent floating-point rounding errors.
3. **Queue-Based Waitlist**: Implements a dedicated FIFO linked-list queue for sold-out events with $O(1)$ operations.
4. **Fast Lookups**: Employs `Map` collections for $O(1)$ constant-time booking retrieval by reference.
5. **Algorithmic Search & Sort**: Custom, non-mutating stable Merge Sort and pure search/filter utilities.

---

## Key Features

- **Event & Tier Creation**: Organizers can create events and configure multiple ticket tiers with fixed capacities and prices.
- **Ticket Booking & Validation**: Validates booking quantities (1–10 tickets per order) and enforces capacity constraints atomically.
- **Waitlist Management**: Automatically queues attendees in arrival order when tiers sell out; releases seats upon cancellation.
- **Reference Lookups**: Instant booking verification by unique reference codes (e.g., `BK-...`).
- **Search & Filtering**:
  - Case-insensitive search across event title, venue, and description.
  - Multi-attribute filtering (seat availability, price range in cents, venue, date window).
- **Custom Stable Merge Sort**: Deterministic sorting by date, price, or custom comparator while preserving relative order on ties ($O(n \log n)$ time, stable).

---

## Architecture & Data Structures

| Domain Module      | Primary Data Structure / Algorithm  | Time Complexity                  | Purpose                                                  |
| :----------------- | :---------------------------------- | :------------------------------- | :------------------------------------------------------- |
| `waitlistQueue.js` | Doubly / Singly Linked-List `Queue` | $O(1)$ enqueue, dequeue, peek    | FIFO waitlist without `Array.prototype.shift()` overhead |
| `inventory.js`     | Hash Map (`Map`)                    | $O(1)$ lookup, set, delete       | Fast booking lookups by reference code                   |
| `searchSort.js`    | Custom Stable **Merge Sort**        | $O(n \log n)$ guaranteed, stable | Deterministic sorting without mutating source data       |
| `searchSort.js`    | Pure Filter & Search Pipelines      | $O(n)$                           | Fast event filtering and keyword queries                 |

---

## Tech Stack

- **Runtime**: Node.js `>=22.13.0`
- **UI Framework**: [React 19](https://react.dev/)
- **Build Tool**: [Vite 8](https://vite.dev/) with React Compiler optimization
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com/) (`@tailwindcss/vite`)
- **Linting**: [ESLint 10](https://eslint.org/)
- **Test Runner**: Native Node.js Test Runner (`node:test`)

---

## Prerequisites

Ensure your environment satisfies:

- **Node.js**: `>= 22.13.0`
- **npm**: `>= 10.x`

You can verify your installed versions by running:

```bash
node -v
npm -v
```

---

## Installation

1. Clone the repository:

   ```bash
   git clone <repository-url>
   cd DSA-2026-GROUP-152/event-ticketing-capstone
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

---

## Available Scripts

In the project root directory, you can run:

### Development & Build

| Command           | Description                                                            |
| :---------------- | :--------------------------------------------------------------------- |
| `npm run dev`     | Starts the Vite development server with HMR at `http://localhost:5173` |
| `npm run build`   | Compiles and bundles production-ready assets into `dist/`              |
| `npm run preview` | Locally serves the production build                                    |
| `npm run lint`    | Runs ESLint across all source and script files                         |

### Domain Scripts & Benchmarks

| Command             | Description                                                                                                        |
| :------------------ | :----------------------------------------------------------------------------------------------------------------- |
| `npm run demo`      | Runs the domain scenario walkthrough (event creation, booking, waitlist, cancellation)                             |
| `npm run benchmark` | Executes performance benchmarks comparing `Array.find` ($O(n)$) against `Map.get` ($O(1)$) across 100,000+ records |
| `npm run test`      | Runs the automated domain test suite using Node's native test runner (`node --test`)                               |

---

## Project Structure

```text
event-ticketing-capstone/
├── docs/                       # Project specifications & user stories
│   ├── ai-log.md               # AI collaboration and prompt audit log
│   └── user-stories.md         # User stories and acceptance criteria
├── public/                     # Static assets and icons
├── scripts/
│   ├── benchmark-lookup.js     # O(n) Array vs O(1) Map lookup benchmark
│   └── demo.js                 # Terminal demo of ticketing and waitlist flows
├── src/
│   ├── assets/                 # Images and SVG assets
│   ├── domain/                 # Core domain logic & data structures
│   │   ├── errors.js           # Domain error codes & validation classes
│   │   ├── ids.js              # Reference and ID generators
│   │   ├── inventory.js        # Event store, tier capacity, and bookings
│   │   ├── searchSort.js       # Search, filter, and custom stable merge sort
│   │   └── waitlistQueue.js    # O(1) Linked-list FIFO queue implementation
│   ├── App.jsx                 # Root UI component
│   ├── index.css               # Tailwind CSS v4 styling entrypoint
│   └── main.jsx                # Application DOM mounting point
├── test/
│   └── domain.test.js          # Unit tests covering domain logic, sorting, and queues
├── eslint.config.js            # Flat ESLint configuration
├── index.html                  # HTML entry point
├── package.json                # Project manifest and scripts
└── vite.config.js              # Vite configuration with Tailwind CSS v4 and React
```

---

## Documentation & Testing

- **User Stories & Acceptance Criteria**: See [`docs/user-stories.md`](docs/user-stories.md) for full role definitions (Organizer, Attendee, Staff) and acceptance criteria.
- **AI Collaboration Log**: See [`docs/ai-log.md`](docs/ai-log.md) for prompt tracking and architectural decisions.
- **Running Tests**:
  ```bash
  npm run test
  ```
  All domain tests use Node's built-in `node:test` and `node:assert/strict` with zero external test dependencies.

---

## License

This project is developed for educational and capstone assessment purposes.
