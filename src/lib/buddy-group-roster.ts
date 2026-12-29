import { prisma } from "./prisma";
import { ROSTER_UPLOAD_ID } from "./roster-check-service";
import type { RosterRow } from "./roster-compare";

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Reads the current RosterUpload (same one used by the Roster check
 *  page) and returns a lookup from normalized work email -> Title, for
 *  resolving each buddy group member's Title (Excel export column + the
 *  Slack-starter seniority logic). Returns an empty map if no roster has
 *  been uploaded yet. */
export async function loadRosterTitlesByEmail(): Promise<Map<string, string>> {
  const upload = await prisma.rosterUpload.findUnique({ where: { id: ROSTER_UPLOAD_ID } });
  if (!upload) return new Map();
  const rows: RosterRow[] = JSON.parse(upload.rows);
  const byEmail = new Map<string, string>();
  for (const row of rows) {
    if (row.cuestaEmail) byEmail.set(normalizeEmail(row.cuestaEmail), row.title ?? "");
  }
  return byEmail;
}

/** Distinct Title values currently on the roster, for the admin page's
 *  "confirm the seniority order" note. */
export async function distinctRosterTitles(): Promise<string[]> {
  const byEmail = await loadRosterTitlesByEmail();
  const titles = new Set<string>();
  for (const title of byEmail.values()) {
    if (title.trim()) titles.add(title.trim());
  }
  return Array.from(titles).sort((a, b) => a.localeCompare(b));
}
