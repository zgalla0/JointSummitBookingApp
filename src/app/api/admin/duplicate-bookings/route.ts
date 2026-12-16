import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { findDuplicateBookings } from "@/lib/duplicate-bookings";

// Deletes stale cancelled bookings left behind by a cancel-then-rejoin from
// before booking creation started reactivating the cancelled row in place
// (see POST /api/bookings). Only ever deletes a booking that is (a) still
// status CANCELLED right now and (b) actually identified as the stale half
// of a clear duplicate pair by findDuplicateBookings - never anything an
// admin merely lists an id for, and never an active booking.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const requestedIds = new Set(
    Array.isArray((body as { bookingIds?: unknown })?.bookingIds)
      ? (body as { bookingIds: unknown[] }).bookingIds.filter((x): x is string => typeof x === "string")
      : [],
  );
  if (requestedIds.size === 0) {
    return NextResponse.json({ error: { formErrors: ["No bookings selected."] } }, { status: 400 });
  }

  const bookings = await prisma.booking.findMany();
  const { groups } = findDuplicateBookings(bookings);
  const removable = new Set(groups.flatMap((g) => g.remove.map((b) => b.id)));
  const idsToDelete = [...requestedIds].filter((id) => removable.has(id));

  for (const id of idsToDelete) {
    await prisma.$transaction([
      prisma.bookingGuest.deleteMany({ where: { bookingId: id } }),
      // BookingEditLog has no DB-level relation to Booking (it's meant to
      // outlive edits to the same row), so it isn't cascade-deleted - clean
      // it up explicitly rather than leaving orphaned audit rows behind.
      prisma.bookingEditLog.deleteMany({ where: { bookingId: id } }),
      prisma.booking.delete({ where: { id } }),
    ]);
  }

  return NextResponse.json({ deleted: idsToDelete.length });
}
