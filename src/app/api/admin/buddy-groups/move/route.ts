import { NextResponse } from "next/server";
import { loadDraftGroups, moveMemberToGroup } from "@/lib/buddy-group-service";
import { distinctRosterTitles } from "@/lib/buddy-group-roster";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const bookingId = typeof (body as { bookingId?: unknown })?.bookingId === "string" ? (body as { bookingId: string }).bookingId : "";
  const toGroupNumber = Number((body as { toGroupNumber?: unknown })?.toGroupNumber);

  if (!bookingId || !Number.isFinite(toGroupNumber)) {
    return NextResponse.json({ error: { formErrors: ["bookingId and toGroupNumber are required."] } }, { status: 400 });
  }

  try {
    await moveMemberToGroup(bookingId, toGroupNumber);
  } catch {
    return NextResponse.json({ error: { formErrors: ["No such group."] } }, { status: 400 });
  }

  const [{ groups, unassigned }, rosterTitles] = await Promise.all([loadDraftGroups(), distinctRosterTitles()]);
  return NextResponse.json({ groups, unassigned, rosterTitles });
}
