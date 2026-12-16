import type { Booking } from "@prisma/client";

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

export type DuplicateGroup = {
  key: string;
  /** The one booking to keep - the only non-cancelled one in the group. */
  keep: Booking;
  /** The stale cancelled booking(s) left behind for the same person. */
  remove: Booking[];
};

export type AmbiguousGroup = {
  key: string;
  /** More than one booking shares this email, but it isn't the simple
   *  "one active + one or more cancelled" shape - e.g. two active
   *  bookings, or only cancelled ones with nothing current to keep. Left
   *  for manual review rather than auto-deleted. */
  bookings: Booking[];
};

/** Groups bookings by work email (cuestaEmail) to find people who ended up
 *  with more than one row - in practice, almost always a cancelled booking
 *  left behind from before booking creation started reactivating a
 *  cancelled row in place on rejoin, instead of inserting a second row.
 *  Only the clear case (exactly one non-cancelled booking plus one or more
 *  cancelled ones, all sharing the same email) is offered for automatic
 *  cleanup; anything messier is surfaced for a human to look at instead. */
export function findDuplicateBookings(bookings: Booking[]): {
  groups: DuplicateGroup[];
  ambiguous: AmbiguousGroup[];
} {
  const byEmail = new Map<string, Booking[]>();
  for (const b of bookings) {
    const key = normalize(b.cuestaEmail);
    if (!key) continue;
    if (!byEmail.has(key)) byEmail.set(key, []);
    byEmail.get(key)!.push(b);
  }

  const groups: DuplicateGroup[] = [];
  const ambiguous: AmbiguousGroup[] = [];

  for (const [key, group] of byEmail) {
    if (group.length < 2) continue;
    const nonCancelled = group.filter((b) => b.status !== "CANCELLED");
    const cancelled = group.filter((b) => b.status === "CANCELLED");
    if (nonCancelled.length === 1 && cancelled.length === group.length - 1) {
      groups.push({ key, keep: nonCancelled[0], remove: cancelled });
    } else {
      ambiguous.push({ key, bookings: group });
    }
  }

  return { groups, ambiguous };
}
