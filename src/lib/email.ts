import { Resend } from "resend";
import type { Booking, BookingGuest } from "@prisma/client";
import { buildBookingReceiptText } from "./booking-receipt";
import { formatMonthDay, formatShortDate } from "./format";
import { config } from "./config";
import { HOTEL_NAME, HOTEL_URL, HOTEL_ADDRESS } from "./hotel-info";
import { appHomeUrl } from "./magic-link";
import { RESEND_API_KEY, RESEND_FROM_EMAIL, HOTEL_CONTACT_EMAIL, ADMIN_NOTIFICATION_EMAILS } from "./email-config";

type BookingWithGuests = Booking & { guests?: BookingGuest[] };

type BookingEmailData = {
  to: string;
  firstName: string;
  magicLink: string;
  /** Full booking record (with guests, where available) to render as a
   *  plain-text receipt attendees can keep for their records - not just a
   *  bare confirmation with a link and nothing to show for it. */
  booking: BookingWithGuests;
};

const resend = RESEND_API_KEY ? new Resend(RESEND_API_KEY) : null;

/** Short "at a glance" summary of the event itself (not this attendee's
 *  booking) - prepended to the confirmation/edit emails so the key facts
 *  (dates, hotel, schedule) are visible right away without needing to open
 *  the app. The year is read from the actual configured date rather than
 *  hardcoded, unlike the site's own TLDR card. */
function summitInfoAtAGlanceText(): string {
  const year = config.happyHourDate.getUTCFullYear();
  return [
    `Here's the summit information at a glance, if you need other information check out the main page of the app (${appHomeUrl()}).`,
    "",
    `   • Dates: ${formatMonthDay(config.happyHourDate)}–${formatMonthDay(config.allHandsDate)}, ${year}`,
    `   • Hotel: ${HOTEL_NAME} (${HOTEL_URL}), ${HOTEL_ADDRESS}`,
    "   • Airport to hotel: About 30-60 minutes by car, depending on traffic",
    `   • Approximate schedule: Happy Hour (6/7-10pm, ${formatShortDate(config.happyHourDate)}), All Hands (8am-3pm, ${formatShortDate(config.allHandsDate)}), Dinner (6/7-10pm, ${formatShortDate(config.dinnerDate)})`,
  ].join("\n");
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type SendResult = { ok: true } | { ok: false; errorName?: string; message?: string };

/** Every outbound email goes through here. With no RESEND_API_KEY set (e.g.
 *  local dev without one configured), this falls back to logging exactly
 *  what would have been sent, so the rest of the app behaves the same with
 *  or without real sending wired up. A Resend-side failure is logged rather
 *  than thrown - a notification email failing to send should never break
 *  the booking/cancel/edit flow it's attached to. Retries once, since
 *  Resend's per-second rate limit is easy to trip during a bulk send and
 *  shows up as a transient error - but NOT for a daily/monthly sending-
 *  limit error (errorName containing "limit" or "quota"), since that won't
 *  resolve on retry and the caller needs to know right away, not after a
 *  pointless wait. Returns the outcome (not just a boolean) so a caller
 *  sending to many people at once (see /api/admin/resend-booking-info) can
 *  report real counts, and tell a hard cap apart from an ordinary blip. */
async function sendEmail({
  to,
  cc,
  subject,
  text,
}: {
  to: string | string[];
  cc?: string[];
  subject: string;
  text: string;
}): Promise<SendResult> {
  if (!resend) {
    console.log(`[email stub - no RESEND_API_KEY set] would send "${subject}" to ${to}${cc?.length ? ` (cc: ${cc})` : ""}`);
    return { ok: true };
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    const { error } = await resend.emails.send({ from: RESEND_FROM_EMAIL, to, cc, subject, text });
    if (!error) return { ok: true };
    console.error(`[email] Resend error (attempt ${attempt}/2) sending "${subject}" to ${to}:`, error);
    const isHardLimit = /limit|quota/i.test(`${error.name} ${error.message}`);
    if (isHardLimit || attempt === 2) return { ok: false, errorName: error.name, message: error.message };
    await sleep(1100);
  }
  return { ok: false };
}

/** Like sendEmail, but for the two admin-facing notices whose destination
 *  address(es) come from env config that may not be set yet - skips (with a
 *  warning) instead of sending to an empty recipient list. */
async function sendToConfiguredAddress(
  addresses: string | string[] | undefined,
  envVarName: string,
  { subject, text }: { subject: string; text: string },
) {
  const to = Array.isArray(addresses) ? addresses : addresses ? [addresses] : [];
  if (to.length === 0) {
    console.warn(`[email] ${envVarName} is not set - skipping "${subject}"`);
    return;
  }
  await sendEmail({ to, subject, text });
}

export async function sendConfirmationEmail(data: BookingEmailData): Promise<SendResult> {
  return sendEmail({
    to: data.to,
    subject: "You're all set for the Q1 Summit!",
    text: [
      `Hi ${data.firstName},`,
      "",
      "Thanks for filling out the Q1 Joint All Hands Summit attendance & hotel booking form. You're all set!",
      "",
      "Save this link to make any changes later (update your dates, flight info, room, or guests) - no need to fill out the form again:",
      data.magicLink,
      "",
      summitInfoAtAGlanceText(),
      "",
      "Here's what you submitted, for your records:",
      "",
      buildBookingReceiptText(data.booking),
      "",
      "Thanks,",
      "Q1 Summit Planning Team",
    ].join("\n"),
  });
}

export async function sendDuplicateWarningEmail(data: Omit<BookingEmailData, "booking">) {
  await sendEmail({
    to: data.to,
    subject: "You've already submitted a Q1 Summit booking",
    text: [
      `Hi ${data.firstName},`,
      "",
      "Looks like you've already submitted the Q1 Joint All Hands Summit attendance & hotel booking form. Here's your personal link to review or update it:",
      data.magicLink,
      "",
      "If this wasn't you, or you think this is a mistake, reach out to the planning team directly.",
      "",
      "Thanks,",
      "Q1 Summit Planning Team",
    ].join("\n"),
  });
}

export async function sendEditConfirmationEmail(data: BookingEmailData) {
  await sendEmail({
    to: data.to,
    subject: "Your Q1 Summit booking was updated",
    text: [
      `Hi ${data.firstName},`,
      "",
      "Your Q1 Joint All Hands Summit booking has been updated.",
      "",
      summitInfoAtAGlanceText(),
      "",
      "Here's what's on file now:",
      "",
      buildBookingReceiptText(data.booking),
      "",
      "Your personal link (save this to make future changes):",
      data.magicLink,
      "",
      "Thanks,",
      "Q1 Summit Planning Team",
    ].join("\n"),
  });
}

export async function sendCancellationEmail(data: BookingEmailData) {
  await sendEmail({
    to: data.to,
    subject: "Your Q1 Summit booking has been cancelled",
    text: [
      `Hi ${data.firstName},`,
      "",
      "This confirms your Q1 Joint All Hands Summit booking has been cancelled.",
      "",
      "For your records, here's what was cancelled:",
      "",
      buildBookingReceiptText(data.booking),
      "",
      "Changed your mind? Just submit the form again anytime to rejoin:",
      data.magicLink,
      "",
      "Thanks,",
      "Q1 Summit Planning Team",
    ].join("\n"),
  });
}

export async function sendResendLinkEmail(data: Omit<BookingEmailData, "booking">) {
  await sendEmail({
    to: data.to,
    subject: "Your Q1 Summit booking link",
    text: [
      `Hi ${data.firstName},`,
      "",
      "Here's your personal link to view or update your Q1 Joint All Hands Summit booking:",
      data.magicLink,
      "",
      "Thanks,",
      "Q1 Summit Planning Team",
    ].join("\n"),
  });
}

type HotelCancellationNotice = {
  reservationFirstName: string;
  reservationLastName: string;
  stayStart: Date;
  stayEnd: Date;
};

export async function sendHotelCancellationNotice(data: HotelCancellationNotice) {
  await sendToConfiguredAddress(HOTEL_CONTACT_EMAIL, "HOTEL_CONTACT_EMAIL", {
    subject: "Q1 Summit - reservation cancellation",
    text: [
      "Please cancel the following reservation for the Q1 Joint All Hands Summit block:",
      "",
      `Name: ${data.reservationFirstName} ${data.reservationLastName}`,
      `Dates: ${formatMonthDay(data.stayStart)} - ${formatMonthDay(data.stayEnd)}`,
      "",
      "Thank you.",
    ].join("\n"),
  });
}

type AdminCancellationNotice = {
  fullName: string;
  stayStart: Date;
  stayEnd: Date;
  daysOut: number;
  byAdmin: boolean;
  hotelNotifiedNote: string;
};

export async function sendAdminCancellationNotice(data: AdminCancellationNotice) {
  await sendToConfiguredAddress(ADMIN_NOTIFICATION_EMAILS, "ADMIN_NOTIFICATION_EMAIL", {
    subject: `Cancellation: ${data.fullName}`,
    text: [
      `${data.fullName} has cancelled their Q1 Summit booking (${data.byAdmin ? "cancelled by an admin" : "self-cancelled"}).`,
      "",
      `Original stay: ${formatMonthDay(data.stayStart)} - ${formatMonthDay(data.stayEnd)}`,
      `Days before check-in: ${data.daysOut}`,
      `Hotel notified automatically: ${data.hotelNotifiedNote}`,
    ].join("\n"),
  });
}

// Admin-triggered (bulk, from the Flights page), not sent automatically: a
// reminder to attendees who haven't finished entering flight details, so
// carpool groups can be finalized closer to the event. `body` is already
// the per-recipient rendered text (see flight-reminder-email.ts) - the
// admin previews and can edit it before any of these go out, same pattern
// as sendFormReminderEmail.
export async function sendFlightDetailsReminderEmail(data: { to: string; body: string }) {
  await sendEmail({
    to: data.to,
    subject: "Add your flight details for the Q1 Summit",
    text: data.body,
  });
}

// Admin-triggered (bulk, from the Roster check page): a reminder to
// employees on the uploaded roster who don't have a submission yet. Unlike
// sendFlightDetailsReminderEmail, there's no existing booking (and so no
// magic link) to reference - this person hasn't submitted at all. `body`
// is already the per-recipient rendered text (see roster-reminder-email.ts)
// - the admin previews and can edit it before any of these go out.
export async function sendFormReminderEmail(data: { to: string; body: string }) {
  await sendEmail({
    to: data.to,
    subject: "Q1 Joint All Hands Summit - action needed",
    text: data.body,
  });
}

// Auto-sent to the planning team whenever an attendee fills in the
// "anything else" note on submit or edit - not sent when that field is
// left blank.
export async function sendPlanningTeamNotesEmail(data: { fromName: string; notes: string; magicLink: string }) {
  await sendToConfiguredAddress(ADMIN_NOTIFICATION_EMAILS, "ADMIN_NOTIFICATION_EMAIL", {
    subject: `Note from ${data.fromName} - Q1 Summit form`,
    text: [
      `${data.fromName} added a note on their Q1 Summit booking form:`,
      "",
      `"${data.notes}"`,
      "",
      `Their link: ${data.magicLink}`,
    ].join("\n"),
  });
}

// Admin-triggered (from the Buddy Groups page): one email per group, every
// member in `to` so everyone can reply-all, planning team on `cc`.
export async function sendBuddyGroupEmail(data: {
  to: string[];
  cc: string[];
  subject: string;
  text: string;
}): Promise<SendResult> {
  return sendEmail({ to: data.to, cc: data.cc, subject: data.subject, text: data.text });
}
