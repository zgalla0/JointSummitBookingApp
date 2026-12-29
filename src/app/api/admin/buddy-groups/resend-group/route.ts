import { NextResponse } from "next/server";
import { loadDraftGroups, markGroupsSent, logBuddyGroupSend } from "@/lib/buddy-group-service";
import { sendBuddyGroupEmail } from "@/lib/email";
import { buildBuddyGroupEmail } from "@/lib/buddy-group-email";
import { BUDDY_GROUP_CC_EMAILS } from "@/lib/email-config";

// Re-sends a single group's email (not automatic) - used when a member of
// an already-sent group cancels, so the admin can send the rest of the
// group an updated email without re-sending to everyone else.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const groupId = typeof (body as { groupId?: unknown })?.groupId === "string" ? (body as { groupId: string }).groupId : "";
  const sentByRaw = typeof (body as { sentBy?: unknown })?.sentBy === "string" ? (body as { sentBy: string }).sentBy.trim() : "";

  if (!groupId || !sentByRaw) {
    return NextResponse.json({ error: { formErrors: ["groupId and who is sending this are required."] } }, { status: 400 });
  }

  const { groups } = await loadDraftGroups();
  const group = groups.find((g) => g.groupId === groupId);
  if (!group) {
    return NextResponse.json({ error: { formErrors: ["No such group."] } }, { status: 404 });
  }

  const activeMembers = group.members.filter((m) => !group.cancelledMemberIds.includes(m.bookingId));
  const sorted = [...activeMembers].sort((a, b) => a.firstName.localeCompare(b.firstName));
  const starter = sorted.find((m) => m.bookingId === group.slackStarterBookingId) ?? sorted[0];
  const { subject, text } = buildBuddyGroupEmail({
    members: sorted,
    slackStarterFirstName: starter?.firstName ?? "someone in the group",
    escalationContact: "Dani V / Zahra",
  });

  const result = await sendBuddyGroupEmail({
    to: activeMembers.map((m) => m.cuestaEmail),
    cc: BUDDY_GROUP_CC_EMAILS,
    subject,
    text,
  });

  if (!result.ok) {
    return NextResponse.json({ error: { formErrors: [result.message ?? "Send failed."] } }, { status: 502 });
  }

  const sentAt = new Date();
  await markGroupsSent([group.groupId], sentAt);
  await logBuddyGroupSend({ sentBy: sentByRaw, groupCount: 1, emailCount: 1 });

  return NextResponse.json({ ok: true, sentAt: sentAt.toISOString() });
}
