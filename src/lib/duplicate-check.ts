import { prisma } from "./prisma";

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Exact (non-fuzzy) match on email alone, case-insensitive - everyone is
 * unique by email, so this is the one lookup used everywhere a booking
 * needs to be found or a duplicate needs to be blocked: the Step 0 "have I
 * already submitted?" check, the "resend my link" lookup, and create/edit
 * enforcement that nobody submits twice under the same email. Matches
 * against hotelEmail, detailsEmail, or cuestaEmail - in practice all three
 * hold the same value (the form only collects one email now), but a
 * booking created before that consolidation could still have them differ.
 *
 * A cancelled booking can't be edited back to life (the edit form just
 * shows "this booking has been cancelled, submit again"), so anywhere this
 * is used to decide whether someone may submit a *fresh* booking,
 * `excludeCancelled` must be true - otherwise someone who cancelled and
 * wants to rejoin gets stuck in a loop: blocked from submitting again, but
 * routed to an edit link for a booking that can't be un-cancelled.
 */
export async function findBookingByEmail(
  email: string,
  options?: { excludeId?: string; excludeCancelled?: boolean },
) {
  const em = normalize(email);
  const { excludeId, excludeCancelled } = options ?? {};

  // The attendee list for one event is small, so fetch everything and
  // compare case-insensitively in JS rather than relying on the DB's
  // (possibly case-sensitive) text comparison.
  const candidates = await prisma.booking.findMany();

  return (
    candidates.find(
      (b) =>
        b.id !== excludeId &&
        (!excludeCancelled || b.status !== "CANCELLED") &&
        (normalize(b.hotelEmail) === em ||
          normalize(b.detailsEmail) === em ||
          normalize(b.cuestaEmail) === em),
    ) ?? null
  );
}

/** The cancelled-booking counterpart to findBookingByEmail's excludeCancelled
 *  - used by the booking-creation route to find a cancelled booking to
 *  *reactivate* in place rather than leaving it behind as a second, stale
 *  row once someone rejoins under the same email. */
export async function findCancelledBookingByEmail(email: string) {
  const em = normalize(email);
  const candidates = await prisma.booking.findMany({ where: { status: "CANCELLED" } });
  return (
    candidates.find(
      (b) =>
        normalize(b.hotelEmail) === em || normalize(b.detailsEmail) === em || normalize(b.cuestaEmail) === em,
    ) ?? null
  );
}
