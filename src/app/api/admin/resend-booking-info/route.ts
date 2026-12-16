import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { magicLinkUrl } from "@/lib/magic-link";
import { sendConfirmationEmail } from "@/lib/email";

// Re-sends the exact same "you're all set" email a booking got when it was
// first submitted (magic link + their current receipt), either to one
// booking (an individual asking for it again) or to every active booking
// at once. Reuses sendConfirmationEmail so the content always matches
// what's actually on file, not a stale copy.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const bookingId = typeof (body as { bookingId?: unknown })?.bookingId === "string"
    ? (body as { bookingId: string }).bookingId
    : undefined;

  const bookings = await prisma.booking.findMany({
    where: bookingId ? { id: bookingId } : { status: "ACTIVE" },
    include: { guests: true },
  });

  if (bookingId && bookings.length === 0) {
    return NextResponse.json({ error: { formErrors: ["Booking not found."] } }, { status: 404 });
  }

  const sentAt = new Date();
  for (const booking of bookings) {
    await sendConfirmationEmail({
      to: booking.detailsEmail,
      firstName: booking.firstName,
      magicLink: magicLinkUrl(booking.magicLinkToken),
      booking,
    });
    await prisma.booking.update({ where: { id: booking.id }, data: { bookingInfoSentAt: sentAt } });
  }

  return NextResponse.json({ sent: bookings.length, sentAt: sentAt.toISOString() });
}
