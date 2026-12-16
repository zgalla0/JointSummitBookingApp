import { NextResponse } from "next/server";
import { bookingFormSchema } from "@/lib/booking-schema";
import { findBookingByEmail, findCancelledBookingByEmail } from "@/lib/duplicate-check";
import { prisma } from "@/lib/prisma";
import { generateMagicLinkToken, magicLinkExpiry, magicLinkUrl } from "@/lib/magic-link";
import { sendConfirmationEmail, sendPlanningTeamNotesEmail } from "@/lib/email";
import { bookingWriteData, guestWriteData, isValidRoomType } from "@/lib/booking-write";
import { needsRoomTypeChoice } from "@/lib/stay-tiles-client";

export async function POST(req: Request) {
  const body = await req.json();
  const parsed = bookingFormSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const data = parsed.data;

  // Defense in depth: the client already ran the Step 0 duplicate check, but
  // re-verify here in case of a race or a client that skipped it. Everyone
  // is unique by email - no one submits twice under the same address.
  const existing = await findBookingByEmail(data.cuestaEmail, { excludeCancelled: true });
  if (existing) {
    return NextResponse.json(
      { error: { formErrors: ["A booking already exists for this email."] } },
      { status: 409 },
    );
  }

  const needsRoomType = data.isAttending
    ? needsRoomTypeChoice(data.stayStart, data.stayEnd, data.companyPaidNights)
    : false;
  if (needsRoomType && !isValidRoomType(data.extraNightsRoomType)) {
    return NextResponse.json(
      {
        error: {
          formErrors: ["Please choose a room type for the night(s) outside the standard rate."],
        },
      },
      { status: 400 },
    );
  }

  const magicLinkToken = generateMagicLinkToken();

  // If this email belongs to a cancelled booking, reactivate that same row
  // instead of creating a second one - otherwise every cancel-then-rejoin
  // leaves a stale cancelled row behind forever, duplicating the person in
  // every admin list and export.
  const cancelledBooking = await findCancelledBookingByEmail(data.cuestaEmail);

  const booking = cancelledBooking
    ? await prisma.$transaction(async (tx) => {
        await tx.bookingGuest.deleteMany({ where: { bookingId: cancelledBooking.id } });
        return tx.booking.update({
          where: { id: cancelledBooking.id },
          data: {
            ...bookingWriteData(data, needsRoomType),
            status: "ACTIVE",
            cancelledAt: null,
            cancelledByAdmin: false,
            hotelExportClearedAt: null,
            magicLinkToken,
            magicLinkExpiresAt: magicLinkExpiry(),
            bookingInfoSentAt: new Date(),
            guests: {
              create: guestWriteData(data.isAttending ? data.guests : []),
            },
          },
          include: { guests: true },
        });
      })
    : await prisma.booking.create({
        data: {
          ...bookingWriteData(data, needsRoomType),
          magicLinkToken,
          magicLinkExpiresAt: magicLinkExpiry(),
          bookingInfoSentAt: new Date(),
          guests: {
            create: guestWriteData(data.isAttending ? data.guests : []),
          },
        },
        include: { guests: true },
      });

  const magicLink = magicLinkUrl(magicLinkToken);

  await sendConfirmationEmail({
    to: booking.detailsEmail,
    firstName: booking.firstName,
    magicLink,
    booking,
  });

  if (booking.additionalNotes) {
    await sendPlanningTeamNotesEmail({
      fromName: `${booking.firstName} ${booking.lastName}`,
      notes: booking.additionalNotes,
      magicLink,
    });
  }

  return NextResponse.json({ id: booking.id, magicLink });
}
