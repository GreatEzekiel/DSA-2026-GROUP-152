import { DomainError, ErrorCodes } from "../domain/errors.js";

export const BookingStatus = Object.freeze({
  HELD: "HELD",
  PAID: "PAID",
  CANCELLED: "CANCELLED",
  REFUNDED: "REFUNDED",
  EXPIRED: "EXPIRED",
});

export const ALLOWED_BOOKING_TRANSITIONS = Object.freeze({
  [BookingStatus.HELD]: Object.freeze([
    BookingStatus.PAID,
    BookingStatus.CANCELLED,
    BookingStatus.EXPIRED,
  ]),
  [BookingStatus.PAID]: Object.freeze([
    BookingStatus.CANCELLED,
    BookingStatus.REFUNDED,
  ]),
  [BookingStatus.CANCELLED]: Object.freeze([
    BookingStatus.REFUNDED,
  ]),
  [BookingStatus.REFUNDED]: Object.freeze([]),
  [BookingStatus.EXPIRED]: Object.freeze([]),
});

export function isValidBookingStatus(status) {
  return Object.values(BookingStatus).includes(status);
}

export function canTransitionBooking(fromStatus, toStatus) {
  if (!isValidBookingStatus(fromStatus) || !isValidBookingStatus(toStatus)) {
    return false;
  }
  const allowed = ALLOWED_BOOKING_TRANSITIONS[fromStatus] ?? [];
  return allowed.includes(toStatus);
}

export function transitionBooking(
  booking,
  nextStatus,
  { at = new Date().toISOString(), reason = null } = {}
) {
  if (!booking || typeof booking !== "object") {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      "booking must be a valid booking object."
    );
  }

  const currentStatus = booking.status;
  if (!isValidBookingStatus(currentStatus)) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      `Unknown current booking status: ${String(currentStatus)}`
    );
  }

  if (!isValidBookingStatus(nextStatus)) {
    throw new DomainError(
      ErrorCodes.VALIDATION,
      `Unknown target booking status: ${String(nextStatus)}`
    );
  }

  if (!canTransitionBooking(currentStatus, nextStatus)) {
    throw new DomainError(
      ErrorCodes.INVALID_TRANSITION,
      `Cannot transition booking from ${currentStatus} to ${nextStatus}.`,
      { from: currentStatus, to: nextStatus }
    );
  }

  const updated = {
    ...booking,
    status: nextStatus,
    updatedAt: at,
  };

  if (nextStatus === BookingStatus.PAID) {
    updated.paidAt = at;
  } else if (nextStatus === BookingStatus.CANCELLED) {
    updated.cancelledAt = at;
    if (reason) updated.cancelReason = reason;
  } else if (nextStatus === BookingStatus.REFUNDED) {
    updated.refundedAt = at;
  } else if (nextStatus === BookingStatus.EXPIRED) {
    updated.expiredAt = at;
  }

  return updated;
}