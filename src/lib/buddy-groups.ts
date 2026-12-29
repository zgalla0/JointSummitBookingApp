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

// Never pick anyone with one of these titles (exact match, trimmed,
// case-insensitive - no "contains" matching: "Associate Principal"
// contains "Associate" and "Senior Manager" contains "Manager", so a loose
// match would wrongly exclude/include people).
export const BUDDY_STARTER_EXCLUDED_TITLES = [
  "partner",
  "principal",
  "associate principal",
  "senior manager",
  "manager",
];

// Seniority order (most junior first) for titles that *are* eligible.
// Analyst before Associate per spec; anything else seen on the roster that
// isn't in the excluded list falls in after Associate (more senior than
// the two titles the spec names explicitly, but still eligible) unless/
// until a human confirms a different ordering once real roster data is
// available - see the admin page's "Title values found" note.
export const BUDDY_STARTER_SENIORITY_ORDER = ["analyst", "associate", "senior associate"];

function normalizeTitle(title: string | null | undefined): string {
  return (title ?? "").trim().toLowerCase();
}

function titleRank(title: string | null): number {
  const normalized = normalizeTitle(title);
  const idx = BUDDY_STARTER_SENIORITY_ORDER.indexOf(normalized);
  if (idx >= 0) return idx;
  // A title we don't recognize (and isn't excluded) - treat as more senior
  // than the known junior titles, but still eligible, per "fall back to
  // the next most junior person whose title is not excluded."
  return BUDDY_STARTER_SENIORITY_ORDER.length;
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
    const normalized = normalizeTitle(m.title);
    if (!normalized) return false; // unknown title - only a last resort
    return !BUDDY_STARTER_EXCLUDED_TITLES.includes(normalized);
  });

  const pool = eligible.length > 0 ? eligible : members.filter((m) => !BUDDY_STARTER_EXCLUDED_TITLES.includes(normalizeTitle(m.title)));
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
