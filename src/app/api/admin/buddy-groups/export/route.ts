import { NextResponse } from "next/server";
import { loadDraftGroups } from "@/lib/buddy-group-service";
import { buildBuddyGroupWorkbook, type ExportGroupSummary, type ExportPerson } from "@/lib/buddy-group-workbook";

export async function GET() {
  const { groups } = await loadDraftGroups();

  const people: ExportPerson[] = groups.flatMap((group) =>
    group.members.map((m) => ({
      groupNumber: group.groupNumber,
      firstName: m.firstName,
      lastName: m.lastName,
      title: m.title,
      region: m.region,
      cuestaEmail: m.cuestaEmail,
      isSlackStarter: m.bookingId === group.slackStarterBookingId,
      flightArrivalAirline: m.flightArrivalAirline,
      flightArrivalNumber: m.flightArrivalNumber,
      flightArrival: m.flightArrival,
      flightDepartureAirline: m.flightDepartureAirline,
      flightDepartureNumber: m.flightDepartureNumber,
      flightDeparture: m.flightDeparture,
    })),
  );

  const summaries: ExportGroupSummary[] = groups.map((group) => {
    const activeMembers = group.members.filter((m) => !group.cancelledMemberIds.includes(m.bookingId));
    return {
      groupNumber: group.groupNumber,
      size: activeMembers.length,
      usCount: activeMembers.filter((m) => m.region === "US").length,
      latamCount: activeMembers.filter((m) => m.region === "LATAM").length,
      warnings: group.warnings,
      sentAt: group.sentAt,
    };
  });

  const workbook = buildBuddyGroupWorkbook(people, summaries);
  const buffer = await workbook.xlsx.writeBuffer();

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": "attachment; filename=\"buddy-groups.xlsx\"",
    },
  });
}
