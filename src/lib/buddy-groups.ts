// Core, pure (no Prisma/fetch) logic for the Buddy Groups feature: turning
// a flat list of attendees into balanced 3-5 person groups, and picking
// who starts each group's Slack channel. Kept pure/testable like the
// helpers in admin-stats.ts - the API routes do the DB/roster lookups and
// pass plain data in here.

export type BuddyRegion = "US" | "LATAM";

export type BuddyPerson = {
  bookingId: string;
  firstName: string;
  lastName: string;
  region: BuddyRegion;
  cuestaEmail: string;
  title: string | null; // resolved from the roster upload by email, or null if unmatched
  employmentType: string | null; // resolved from the roster upload by email, or null if unmatched
  flightArrivalAirline: string | null;
  flightArrivalNumber: string | null;
  flightArrival: Date | null;
  flightDepartureAirline: string | null;
  flightDepartureNumber: string | null;
  flightDeparture: Date | null;
};

export type GeneratedGroup = {
  groupNumber: number;
  members: BuddyPerson[];
};

export type GroupWarning = "SIZE_OUT_OF_RANGE" | "SINGLE_REGION" | "UNKNOWN_TITLE_STARTER";

export type GeneratedGroupWithWarnings = GeneratedGroup & {
  warnings: GroupWarning[];
  slackStarterBookingId: string | null;
};

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Picks group sizes (each 3-5, aiming for 4) that sum to `total`. Returns
 *  an empty array if there aren't enough people for even one group. */
export function computeGroupSizes(total: number): number[] {
  if (total < 3) return [];
  const minGroups = Math.ceil(total / 5);
  const maxGroups = Math.floor(total / 3);
  const target = Math.round(total / 4) || 1;
  const groupCount = Math.min(Math.max(target, minGroups), maxGroups);
  const base = Math.floor(total / groupCount);
  const remainder = total % groupCount;
  // `remainder` groups get one extra person so sizes sum exactly to total.
  return Array.from({ length: groupCount }, (_, i) => base + (i < remainder ? 1 : 0));
}

/** Deals a (pre-shuffled) queue of people round-robin into groups, in
 *  `groupOrder`, skipping any group that's already at its target size -
 *  repeating passes until the queue is empty. Used first for the smaller
 *  region (so it's spread one-per-group before doubling up anywhere, per
 *  the grouping rules), then again for the larger region to fill the rest. */
function dealRoundRobin(
  queue: BuddyPerson[],
  groups: { size: number; members: BuddyPerson[] }[],
  groupOrder: number[],
): void {
  let guard = 0;
  while (queue.length > 0 && guard < queue.length * groups.length + groups.length + 10) {
    guard++;
    let placedThisPass = false;
    for (const idx of groupOrder) {
      if (queue.length === 0) break;
      const group = groups[idx];
      if (group.members.length < group.size) {
        group.members.push(queue.shift()!);
        placedThisPass = true;
      }
    }
    if (!placedThisPass) break; // all groups full, nothing more to do
  }
}

/** Builds balanced buddy groups out of every active attendee. Priority
 *  order, per spec: (1) each group is 3-5 people, (2) regions spread as
 *  evenly as possible - the smaller region gets one person per group
 *  before any group gets a second, (3) if a region is too small to reach
 *  every group, groups are still generated but flagged single-region,
 *  (4) shuffled so the result isn't alphabetical/predictable. */
export function generateBuddyGroups(people: BuddyPerson[]): GeneratedGroupWithWarnings[] {
  const sizes = computeGroupSizes(people.length);
  if (sizes.length === 0) return [];

  const groups = sizes.map((size) => ({ size, members: [] as BuddyPerson[] }));
  const groupOrder = shuffle(groups.map((_, i) => i));

  const us = shuffle(people.filter((p) => p.region === "US"));
  const latam = shuffle(people.filter((p) => p.region === "LATAM"));
  const [smaller, larger] = us.length <= latam.length ? [us, latam] : [latam, us];

  dealRoundRobin(smaller, groups, groupOrder);
  dealRoundRobin(larger, groups, groupOrder);

  return groups.map((group, i) => {
    const members = shuffle(group.members);
    const warnings: GroupWarning[] = [];
    if (members.length < 3 || members.length > 5) warnings.push("SIZE_OUT_OF_RANGE");
    const regions = new Set(members.map((m) => m.region));
    if (regions.size <= 1 && members.length > 0) warnings.push("SINGLE_REGION");
    const { starterId, usedUnknown } = pickSlackStarter(members);
    if (usedUnknown) warnings.push("UNKNOWN_TITLE_STARTER");
    return { groupNumber: i + 1, members, warnings, slackStarterBookingId: starterId };
  });
}

// --- Slack-starter selection -------------------------------------------

// Never pick anyone whose title is any kind of manager (checked by
// substring, since the roster has many manager variants beyond the plain
// "Manager"/"Senior Manager" the original spec named - e.g. "Sr. Manager",
// "Manager Data Engineering", "Data Science Manager") or one of these
// senior-leadership titles (exact match, trimmed, case-insensitive).
export const BUDDY_STARTER_EXCLUDED_TITLES = [
  "partner",
  "principal",
  "associate principal",
  "controller",
  "head of people",
  "latin america chief of staff",
];

function normalizeTitle(title: string | null | undefined): string {
  return (title ?? "").trim().toLowerCase();
}

function isExcludedTitle(normalized: string): boolean {
  if (!normalized) return false;
  if (normalized.includes("manager")) return true;
  return BUDDY_STARTER_EXCLUDED_TITLES.includes(normalized);
}

function normalizeEmploymentType(employmentType: string | null | undefined): string {
  return (employmentType ?? "").trim().toLowerCase();
}

function isContractor(employmentType: string | null | undefined): boolean {
  return normalizeEmploymentType(employmentType).includes("contractor");
}

/** Excluded from being picked as Slack starter if their title is a
 *  manager/senior-leadership title (see isExcludedTitle) OR the roster
 *  marks them as a contractor, regardless of title. */
function isExcludedPerson(member: BuddyPerson): boolean {
  return isExcludedTitle(normalizeTitle(member.title)) || isContractor(member.employmentType);
}

// Seniority tiers (most junior first) for titles that *are* eligible,
// matched by keyword since the roster has many more individual-contributor
// titles than the original spec's "Analyst, Associate, Senior Associate"
// example. Within a tier, people are tied and broken alphabetically by
// first name.
const SENIORITY_KEYWORD_TIERS: { test: (t: string) => boolean }[] = [
  // Tier 0 - explicitly junior/entry titles.
  { test: (t) => t.includes("junior") || t.startsWith("jr.") || t.startsWith("jr ") },
  // Tier 1 - plain analyst-level roles.
  { test: (t) => t === "analyst" || t.includes("analyst") },
  // Tier 2 - plain associate-level roles (not senior/sr.).
  { test: (t) => (t === "associate" || t.includes("associate") || t.includes("coordinator")) && !isSeniorPrefixed(t) },
  // Tier 4 (checked after tier 3 below in titleRank) - senior/sr.-prefixed roles.
  // Tier 3 - everything else not yet matched (mid-level individual
  // contributors: engineer, scientist, architect, lead, specialist, etc).
];

function isSeniorPrefixed(t: string): boolean {
  return t.includes("senior") || t.startsWith("sr.") || t.startsWith("sr ");
}

const MID_TIER_RANK = SENIORITY_KEYWORD_TIERS.length;
const SENIOR_TIER_RANK = SENIORITY_KEYWORD_TIERS.length + 1;
const UNKNOWN_TITLE_RANK = SENIORITY_KEYWORD_TIERS.length + 2;

function titleRank(title: string | null): number {
  const normalized = normalizeTitle(title);
  if (!normalized) return UNKNOWN_TITLE_RANK;
  if (isSeniorPrefixed(normalized)) return SENIOR_TIER_RANK;
  for (let i = 0; i < SENIORITY_KEYWORD_TIERS.length; i++) {
    if (SENIORITY_KEYWORD_TIERS[i].test(normalized)) return i;
  }
  // Mid-level individual-contributor title that isn't junior/analyst/
  // associate/senior-prefixed (engineer, scientist, architect, lead, etc)
  // - more senior than associate, less senior than anything senior-prefixed.
  return MID_TIER_RANK;
}

/** Picks who starts the group's Slack channel: the most junior eligible
 *  person (Analyst before Associate before anything else not excluded),
 *  tie-broken alphabetically by first name. Falls back to an
 *  unknown-title person only if nobody else in the group is eligible, and
 *  flags that case so the admin view can warn on it. */
export function pickSlackStarter(members: BuddyPerson[]): {
  starterId: string | null;
  usedUnknown: boolean;
} {
  if (members.length === 0) return { starterId: null, usedUnknown: false };

  const eligible = members.filter((m) => {
    if (isExcludedPerson(m)) return false;
    return !!normalizeTitle(m.title); // unknown title - only a last resort
  });

  const pool = eligible.length > 0 ? eligible : members.filter((m) => !isExcludedPerson(m));
  const candidates = pool.length > 0 ? pool : members;

  const sorted = [...candidates].sort((a, b) => {
    const rankDiff = titleRank(a.title) - titleRank(b.title);
    if (rankDiff !== 0) return rankDiff;
    return a.firstName.localeCompare(b.firstName);
  });

  const starter = sorted[0];
  const usedUnknown = !normalizeTitle(starter.title);
  return { starterId: starter.bookingId, usedUnknown };
}

/** For the admin page's "roster titles on file" confirmation list - sorts
 *  the distinct titles on the roster into "won't be picked as Slack
 *  starter" vs "can be picked" (most junior first), so an admin can check
 *  the ranking at a glance instead of reading a run-on sentence. */
export function classifyRosterTitlesForDisplay(titles: string[]): {
  excluded: string[];
  eligibleMostJuniorFirst: string[];
} {
  const excluded: string[] = [];
  const eligible: string[] = [];
  for (const title of titles) {
    if (isExcludedTitle(normalizeTitle(title))) excluded.push(title);
    else eligible.push(title);
  }
  eligible.sort((a, b) => titleRank(a) - titleRank(b) || a.localeCompare(b));
  excluded.sort((a, b) => a.localeCompare(b));
  return { excluded, eligibleMostJuniorFirst: eligible };
}
