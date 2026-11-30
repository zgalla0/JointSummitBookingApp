import { prisma } from "./prisma";
import { compareRosterToBookings, type RosterComparison, type RosterRow } from "./roster-compare";

// Single row, replaced wholesale on every upload - see RosterUpload in
// schema.prisma for why there's no history of past uploads.
export const ROSTER_UPLOAD_ID = "current";

/** Compares a roster against every booking's Cuesta email, regardless of
 *  status or attendance - someone who submitted the form and then cancelled,
 *  or marked themselves not attending, still filled it out, so they count
 *  as "submitted" here, not "missing." Shared by the roster-check GET/POST
 *  routes and the export route so all three build the exact same three-way
 *  split. Server-only (touches prisma directly) - never import this from a
 *  client component. */
export async function compareAgainstCurrentBookings(roster: RosterRow[]): Promise<RosterComparison> {
  const bookings = await prisma.booking.findMany({
    select: { id: true, cuestaEmail: true, firstName: true, lastName: true, isAttending: true, status: true },
  });

  return compareRosterToBookings(
    roster,
    bookings.map((b) => ({
      bookingId: b.id,
      name: `${b.firstName} ${b.lastName}${
        b.status === "CANCELLED" ? " (cancelled)" : !b.isAttending ? " (not attending)" : ""
      }`,
      cuestaEmail: b.cuestaEmail,
    })),
  );
}
