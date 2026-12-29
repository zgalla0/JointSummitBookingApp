import { prisma } from "./prisma";
import { loadRosterInfoByEmail } from "./buddy-group-roster";
import { generateBuddyGroups, type BuddyPerson, type BuddyRegion, type GroupWarning, pickSlackStarter } from "./buddy-groups";

function regionLabel(location: "US_CAN_IRE" | "LATAM"): BuddyRegion {
  return location === "LATAM" ? "LATAM" : "US";
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Every active booking, as a BuddyPerson (region mapped, title resolved
 *  from the current roster upload by email). This is the full pool the
 *  grouping algorithm (and the "unassigned" list) draws from. */
export async function loadActiveBuddyPeople(): Promise<BuddyPerson[]> {
  const [bookings, rosterByEmail] = await Promise.all([
    prisma.booking.findMany({ where: { status: "ACTIVE" } }),
    loadRosterInfoByEmail(),
  ]);

  return bookings.map((b) => ({
    bookingId: b.id,
    firstName: b.firstName,
    lastName: b.lastName,
    region: regionLabel(b.location),
    cuestaEmail: b.cuestaEmail,
    title: rosterByEmail.get(normalizeEmail(b.cuestaEmail))?.title ?? null,
    employmentType: rosterByEmail.get(normalizeEmail(b.cuestaEmail))?.employmentType ?? null,
    flightArrivalAirline: b.flightArrivalAirline,
    flightArrivalNumber: b.flightArrivalNumber,
    flightArrival: b.flightArrival,
    flightDepartureAirline: b.flightDepartureAirline,
    flightDepartureNumber: b.flightDepartureNumber,
    flightDeparture: b.flightDeparture,
  }));
}

export type DraftGroup = {
  groupId: string;
  groupNumber: number;
  sentAt: Date | null;
  members: BuddyPerson[];
  cancelledMemberIds: string[]; // bookingIds in this group whose booking is no longer active
  warnings: GroupWarning[];
  slackStarterBookingId: string | null;
};

function computeWarnings(members: BuddyPerson[]): GroupWarning[] {
  const warnings: GroupWarning[] = [];
  if (members.length < 3 || members.length > 5) warnings.push("SIZE_OUT_OF_RANGE");
  const regions = new Set(members.map((m) => m.region));
  if (regions.size <= 1 && members.length > 0) warnings.push("SINGLE_REGION");
  const { usedUnknown } = pickSlackStarter(members);
  if (usedUnknown) warnings.push("UNKNOWN_TITLE_STARTER");
  return warnings;
}

/** Reads the saved draft/sent groups, joined against the *current* active
 *  booking list and roster - so a since-cancelled member shows up flagged
 *  rather than silently vanishing, and warnings (including the Slack
 *  starter) are always recomputed live rather than trusting whatever was
 *  true at generation time. */
export async function loadDraftGroups(): Promise<{ groups: DraftGroup[]; unassigned: BuddyPerson[] }> {
  const [groupRows, activePeople, rosterByEmail, allBookings] = await Promise.all([
    prisma.buddyGroup.findMany({ orderBy: { groupNumber: "asc" }, include: { members: true } }),
    loadActiveBuddyPeople(),
    loadRosterInfoByEmail(),
    prisma.booking.findMany(),
  ]);

  const activeById = new Map(activePeople.map((p) => [p.bookingId, p]));
  const bookingById = new Map(allBookings.map((b) => [b.id, b]));
  const assignedIds = new Set<string>();

  const groups: DraftGroup[] = groupRows.map((row) => {
    const members: BuddyPerson[] = [];
    const cancelledMemberIds: string[] = [];
    for (const m of row.members) {
      assignedIds.add(m.bookingId);
      const active = activeById.get(m.bookingId);
      if (active) {
        members.push(active);
      } else {
        const booking = bookingById.get(m.bookingId);
        if (booking) {
          cancelledMemberIds.push(m.bookingId);
          members.push({
            bookingId: booking.id,
            firstName: booking.firstName,
            lastName: booking.lastName,
            region: regionLabel(booking.location),
            cuestaEmail: booking.cuestaEmail,
            title: rosterByEmail.get(normalizeEmail(booking.cuestaEmail))?.title ?? null,
            employmentType: rosterByEmail.get(normalizeEmail(booking.cuestaEmail))?.employmentType ?? null,
            flightArrivalAirline: booking.flightArrivalAirline,
            flightArrivalNumber: booking.flightArrivalNumber,
            flightArrival: booking.flightArrival,
            flightDepartureAirline: booking.flightDepartureAirline,
            flightDepartureNumber: booking.flightDepartureNumber,
            flightDeparture: booking.flightDeparture,
          });
        }
      }
    }
    const { starterId } = pickSlackStarter(members.filter((m) => !cancelledMemberIds.includes(m.bookingId)));
    return {
      groupId: row.id,
      groupNumber: row.groupNumber,
      sentAt: row.sentAt,
      members,
      cancelledMemberIds,
      warnings: computeWarnings(members.filter((m) => !cancelledMemberIds.includes(m.bookingId))),
      slackStarterBookingId: starterId,
    };
  });

  const unassigned = activePeople.filter((p) => !assignedIds.has(p.bookingId));
  return { groups, unassigned };
}

/** Wipes any existing draft and regenerates fresh groups from every active
 *  booking. Sent history is lost on regenerate - the admin page warns
 *  about this before calling it if any group had already been sent. */
export async function regenerateBuddyGroups(): Promise<void> {
  const people = await loadActiveBuddyPeople();
  const generated = generateBuddyGroups(people);

  await prisma.$transaction(async (tx) => {
    await tx.buddyGroupMember.deleteMany({});
    await tx.buddyGroup.deleteMany({});
    for (const group of generated) {
      await tx.buddyGroup.create({
        data: {
          groupNumber: group.groupNumber,
          members: { create: group.members.map((m) => ({ bookingId: m.bookingId })) },
        },
      });
    }
  });
}

export async function moveMemberToGroup(bookingId: string, toGroupNumber: number | null): Promise<void> {
  if (toGroupNumber === null) {
    await prisma.buddyGroupMember.deleteMany({ where: { bookingId } });
    return;
  }

  const targetGroup = await prisma.buddyGroup.findFirst({ where: { groupNumber: toGroupNumber } });
  if (!targetGroup) throw new Error("No such group.");

  await prisma.buddyGroupMember.upsert({
    where: { bookingId },
    create: { bookingId, groupId: targetGroup.id },
    update: { groupId: targetGroup.id },
  });
}

export async function markGroupsSent(groupIds: string[], sentAt: Date): Promise<void> {
  await prisma.buddyGroup.updateMany({ where: { id: { in: groupIds } }, data: { sentAt } });
}

export async function logBuddyGroupSend(data: { sentBy: string; groupCount: number; emailCount: number }): Promise<void> {
  await prisma.buddyGroupSendLog.create({ data });
}
