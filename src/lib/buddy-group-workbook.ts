import ExcelJS from "exceljs";
import { formatDateDMY } from "./format";
import { WORKBOOK_HEADER_FILL } from "./workbook-helpers";
import type { GroupWarning } from "./buddy-groups";

const GROUP_SEPARATOR_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFEFEFEF" },
};

export type ExportPerson = {
  groupNumber: number;
  firstName: string;
  lastName: string;
  title: string | null;
  region: "US" | "LATAM";
  cuestaEmail: string;
  isSlackStarter: boolean;
  flightArrivalAirline: string | null;
  flightArrivalNumber: string | null;
  flightArrival: Date | null;
  flightDepartureAirline: string | null;
  flightDepartureNumber: string | null;
  flightDeparture: Date | null;
};

export type ExportGroupSummary = {
  groupNumber: number;
  size: number;
  usCount: number;
  latamCount: number;
  warnings: GroupWarning[];
  sentAt: Date | null;
};

const WARNING_LABELS: Record<GroupWarning, string> = {
  SIZE_OUT_OF_RANGE: "Outside 3 to 5 people",
  SINGLE_REGION: "Single region",
  UNKNOWN_TITLE_STARTER: "Slack starter has unknown title",
};

function formatFlightDateTime(date: Date | null): string {
  if (!date) return "";
  return `${formatDateDMY(date)} ${date.toISOString().slice(11, 16)}`;
}

/** Builds the Buddy Groups workbook: one row per person (sorted by group,
 *  then alphabetically by first name within the group, with a light gray
 *  separator row between groups), plus a second "Group Summary" sheet with
 *  one row per group (size, region counts, warnings, sent status). */
export function buildBuddyGroupWorkbook(people: ExportPerson[], groups: ExportGroupSummary[]): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Buddy Groups");
  const headers = [
    "Group number",
    "Name",
    "Title",
    "Region",
    "Work email",
    "Slack starter",
    "Airline",
    "Flight number",
    "Arrival date and time",
    "Departure date and time",
  ];
  const headerRow = sheet.addRow(headers);
  headerRow.font = { bold: true };
  headerRow.eachCell((cell) => (cell.fill = WORKBOOK_HEADER_FILL));

  const sorted = [...people].sort((a, b) => {
    if (a.groupNumber !== b.groupNumber) return a.groupNumber - b.groupNumber;
    return a.firstName.localeCompare(b.firstName);
  });

  let currentGroup: number | null = null;
  sorted.forEach((person) => {
    if (currentGroup !== null && person.groupNumber !== currentGroup) {
      const sepRow = sheet.addRow([]);
      sepRow.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = GROUP_SEPARATOR_FILL;
      });
    }
    currentGroup = person.groupNumber;

    sheet.addRow([
      person.groupNumber,
      `${person.firstName} ${person.lastName}`,
      person.title ?? "",
      person.region,
      person.cuestaEmail,
      person.isSlackStarter ? "Yes" : "",
      person.flightArrivalAirline ?? "",
      person.flightArrivalNumber ?? "",
      formatFlightDateTime(person.flightArrival),
      formatFlightDateTime(person.flightDeparture),
    ]);
  });

  sheet.columns.forEach((col) => {
    col.width = 20;
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  const summarySheet = workbook.addWorksheet("Group Summary");
  const summaryHeaders = ["Group number", "Group size", "US count", "LATAM count", "Warnings", "Sent"];
  const summaryHeaderRow = summarySheet.addRow(summaryHeaders);
  summaryHeaderRow.font = { bold: true };
  summaryHeaderRow.eachCell((cell) => (cell.fill = WORKBOOK_HEADER_FILL));

  groups
    .slice()
    .sort((a, b) => a.groupNumber - b.groupNumber)
    .forEach((group) => {
      summarySheet.addRow([
        group.groupNumber,
        group.size,
        group.usCount,
        group.latamCount,
        group.warnings.map((w) => WARNING_LABELS[w]).join(", "),
        group.sentAt ? `Yes (${formatDateDMY(group.sentAt)})` : "No",
      ]);
    });

  summarySheet.columns.forEach((col) => {
    col.width = 18;
  });
  summarySheet.views = [{ state: "frozen", ySplit: 1 }];

  return workbook;
}
