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
  const failed: string[] = [];
  let stopReason: string | null = null;
  let attempted = 0;

  for (const booking of bookings) {
    attempted++;
    const result = await sendConfirmationEmail({
      to: booking.detailsEmail,
      firstName: booking.firstName,
      magicLink: magicLinkUrl(booking.magicLinkToken),
      booking,
    });
    if (result.ok) {
      await prisma.booking.update({ where: { id: booking.id }, data: { bookingInfoSentAt: sentAt } });
    } else {
      failed.push(booking.detailsEmail);
      // A per-day/per-month sending cap (not a transient rate limit - that's
      // already retried inside sendEmail) means every remaining send will
      // fail the same way, so stop instead of burning through the rest of
      // the list to find that out one at a time.
      if (result.errorName && /limit|quota/i.test(result.errorName)) {
        stopReason = result.message ?? "Resend's sending limit was reached.";
        break;
      }
    }
    // Resend's rate limit is 2 requests/second - pace a bulk send well under
    // that instead of firing every one back-to-back, so a big list doesn't
    // silently lose a chunk of sends to 429s (sendEmail already retries
    // once on its own, but spacing these out means it rarely needs to).
    if (bookings.length > 1) await new Promise((resolve) => setTimeout(resolve, 600));
  }

  return NextResponse.json({
    sent: attempted - failed.length,
    failed: failed.length,
    failedEmails: failed,
    notAttempted: bookings.length - attempted,
    stopReason,
    sentAt: sentAt.toISOString(),
  });
}
