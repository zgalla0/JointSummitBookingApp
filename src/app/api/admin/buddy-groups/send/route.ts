import { NextResponse } from "next/server";
import { loadDraftGroups, markGroupsSent, logBuddyGroupSend, type DraftGroup } from "@/lib/buddy-group-service";
import { sendBuddyGroupEmail } from "@/lib/email";
import { buildBuddyGroupEmail } from "@/lib/buddy-group-email";
import { BUDDY_GROUP_CC_EMAILS } from "@/lib/email-config";

function buildTextForGroup(group: DraftGroup) {
  const activeMembers = group.members.filter((m) => !group.cancelledMemberIds.includes(m.bookingId));
  const sorted = [...activeMembers].sort((a, b) => a.firstName.localeCompare(b.firstName));
  const starter = sorted.find((m) => m.bookingId === group.slackStarterBookingId) ?? sorted[0];
  return buildBuddyGroupEmail({
    members: sorted,
    slackStarterFirstName: starter?.firstName ?? "someone in the group",
    escalationContact: "Dani V / Zahra",
  });
}

// Sends one email per not-yet-sent group (all members in To, planning team
// in Cc). Gated by the admin page's own confirm step - this route just
// requires `sentBy` (same Dani V/Tyler/Zahra/Other dropdown as the Hotel
// export log) so every send is attributable.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const sentByRaw = typeof (body as { sentBy?: unknown })?.sentBy === "string" ? (body as { sentBy: string }).sentBy.trim() : "";
  if (!sentByRaw) {
    return NextResponse.json({ error: { formErrors: ["Who is sending this is required."] } }, { status: 400 });
  }

  const { groups } = await loadDraftGroups();
  const toSend = groups.filter((g) => !g.sentAt);

  if (toSend.length === 0) {
    return NextResponse.json({ error: { formErrors: ["Every group has already been sent."] } }, { status: 400 });
  }

  const sentAt = new Date();
  let attempted = 0;
  const failedGroups: number[] = [];
  const sentGroupIds: string[] = [];
  let stopReason: string | null = null;

  for (const group of toSend) {
    attempted++;
    const { subject, text } = buildTextForGroup(group);
    const activeMembers = group.members.filter((m) => !group.cancelledMemberIds.includes(m.bookingId));
    const result = await sendBuddyGroupEmail({
      to: activeMembers.map((m) => m.cuestaEmail),
      cc: BUDDY_GROUP_CC_EMAILS,
      subject,
      text,
    });
    if (result.ok) {
      sentGroupIds.push(group.groupId);
    } else {
      failedGroups.push(group.groupNumber);
      if (result.errorName && /limit|quota/i.test(result.errorName)) {
        stopReason = result.message ?? "Resend's sending limit was reached.";
        break;
      }
    }
    if (toSend.length > 1) await new Promise((resolve) => setTimeout(resolve, 600));
  }

  if (sentGroupIds.length > 0) await markGroupsSent(sentGroupIds, sentAt);
  await logBuddyGroupSend({ sentBy: sentByRaw, groupCount: sentGroupIds.length, emailCount: sentGroupIds.length });

  return NextResponse.json({
    sentGroups: sentGroupIds.length,
    failedGroups: failedGroups.length,
    notAttempted: toSend.length - attempted,
    stopReason,
    sentAt: sentAt.toISOString(),
  });
}
