import { NextResponse } from "next/server";
import { loadDraftGroups, regenerateBuddyGroups } from "@/lib/buddy-group-service";
import { distinctRosterTitles } from "@/lib/buddy-group-roster";

export async function GET() {
  const [{ groups, unassigned }, rosterTitles] = await Promise.all([loadDraftGroups(), distinctRosterTitles()]);
  return NextResponse.json({ groups, unassigned, rosterTitles });
}

// Regenerates (or generates for the first time) the groups from every
// active booking. Wipes any existing draft/sent groups - the admin page
// confirms this with the user before calling it when anything had already
// been sent.
export async function POST() {
  await regenerateBuddyGroups();
  const [{ groups, unassigned }, rosterTitles] = await Promise.all([loadDraftGroups(), distinctRosterTitles()]);
  return NextResponse.json({ groups, unassigned, rosterTitles });
}
