import { createStore } from "../src/domain/inventory.js";
import { DomainError } from "../src/domain/errors.js";

const store = createStore();

const event = store.createEvent({
  title: "Lagos Tech & Operations Summit",
  venue: "Landmark Event Centre, Lagos",
});

const tier = store.addTier({
  eventId: event.id,
  name: "Standard Pass",
  priceCents: 1500000,
  capacity: 3,
});

const adaBooking = store.bookTickets({
  eventId: event.id,
  tierId: tier.id,
  attendeeName: "Ada",
  quantity: 2,
});
console.log("Ada booked:", adaBooking.quantity, "seats | Ref:", adaBooking.reference);

try {
  store.bookTickets({
    eventId: event.id,
    tierId: tier.id,
    attendeeName: "Bayo",
    quantity: 2,
  });
} catch (err) {
  if (err instanceof DomainError) {
    console.log("Bayo refused:", err.code, "-", err.message);
  } else {
    throw err;
  }
}

const chiomaBooking = store.bookTickets({
  eventId: event.id,
  tierId: tier.id,
  attendeeName: "Chioma",
  quantity: 1,
});
console.log("Chioma booked:", chiomaBooking.quantity, "seat | Ref:", chiomaBooking.reference);

const w1 = store.joinWaitlist({
  eventId: event.id,
  tierId: tier.id,
  attendeeName: "Tunde",
  quantity: 2,
});
const w2 = store.joinWaitlist({
  eventId: event.id,
  tierId: tier.id,
  attendeeName: "Zainab",
  quantity: 1,
});
console.log("Waitlist order:", w1.entry.attendeeName, "->", w2.entry.attendeeName);

const found = store.findBookingByReference(adaBooking.reference);
console.log("Found by reference:", found.reference, "for", found.attendeeName);

const cancelled = store.cancelBooking(adaBooking.reference);
console.log(
  "Cancelled:",
  cancelled.booking.reference,
  "| Released:",
  cancelled.releasedSeats,
  "| Next in line:",
  cancelled.nextInWaitlist?.attendeeName ?? "None"
);