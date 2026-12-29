import type { ReactNode } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import {
  computeAdminStats,
  computePtoCoverage,
  computeFlightDetailsCoverage,
  computeDietaryByEvent,
  computeActivityInterest,
  type PtoBucketStats,
} from "@/lib/admin-stats";
import { DIETARY_OPTIONS, type DietaryOptionKey } from "@/lib/dietary-options";
import { ACTIVITY_OPTIONS, type ActivityOptionKey } from "@/lib/activity-options";
import { ROOM_TYPES } from "@/lib/room-types";
import { LOCATION_OPTIONS } from "@/lib/location-options";
import { formatMonthDay } from "@/lib/format";
import AdminNav from "@/components/AdminNav";
import FlightReminderButton from "@/components/FlightReminderButton";
import Card from "@/components/ui/Card";

export const dynamic = "force-dynamic";

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <p className="text-2xl font-bold tracking-tight">{value}</p>
      <p className="text-sm text-muted">{label}</p>
    </div>
  );
}

/** The one number that answers "how many people are actually going to be
 *  at this event" - booking holders plus their companions - called out in
 *  an accent-colored block above the attendee/companion breakdown, so it
 *  reads first without hiding the detail underneath it. */
function TotalAttendingStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-accent-soft px-3 py-2">
      <p className="text-2xl font-bold tracking-tight text-accent-dark">{value}</p>
      <p className="text-sm font-semibold text-accent-dark">{label}</p>
    </div>
  );
}

/** Like Stat, but leads with the percentage of the whole (the number that
 *  actually answers "how much interest is there") and tucks the raw count
 *  alongside it in smaller text - rather than a bare count, which doesn't
 *  say anything on its own without knowing how many people responded at
 *  all. */
function PercentStat({ label, percent, count }: { label: string; percent: number; count: number }) {
  return (
    <div>
      <p className="text-2xl font-bold tracking-tight">
        {percent}% <span className="text-sm font-semibold text-muted">({count})</span>
      </p>
      <p className="text-sm text-muted">{label}</p>
    </div>
  );
}

/** Visually clusters a handful of related Stats together (e.g. an event and
 *  its companion count) inside a card that may hold several such clusters -
 *  a "circle within a circle" so related numbers are easy to compare at a
 *  glance, instead of one undifferentiated grid of stats. Stacked
 *  vertically (rather than left-to-right) so every group reads the same
 *  way regardless of how many other groups happen to fit on the same row. */
function StatGroup({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col gap-3 rounded-xl border-2 border-accent/20 bg-background p-3">
      {children}
    </div>
  );
}

/** Collapsed by default (native <details>, no client JS needed) since three
 *  events' worth of dietary options is a lot to show all at once, and most
 *  visits only need one event at a time. */
function DietaryEventSection({
  label,
  counts,
}: {
  label: string;
  counts: Record<DietaryOptionKey, number>;
}) {
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return (
    <details className="group rounded-xl border border-hairline">
      <summary className="flex cursor-pointer items-center justify-between px-4 py-3 text-sm font-semibold text-foreground [&::-webkit-details-marker]:hidden">
        <span>{label}</span>
        <span className="flex items-center gap-2 text-xs font-medium text-muted">
          {total} response{total === 1 ? "" : "s"}
          <span className="transition-transform group-open:rotate-180">▾</span>
        </span>
      </summary>
      <div className="grid grid-cols-2 gap-4 border-t border-hairline px-4 py-4 sm:grid-cols-3">
        {DIETARY_OPTIONS.map((option) => (
          <Stat key={option.key} label={option.label} value={counts[option.key]} />
        ))}
      </div>
    </details>
  );
}

/** Same collapsed-by-default shape as DietaryEventSection, but one section
 *  per location rather than per event - lets US/Canada/Ireland and LATAM
 *  interest be compared without the overall numbers (shown above, outside
 *  this) hiding a split where the two regions actually disagree. Percents
 *  are of that location's own attending count, not the combined total. */
function ActivityLocationSection({
  label,
  percents,
  counts,
  total,
}: {
  label: string;
  percents: Record<ActivityOptionKey, number>;
  counts: Record<ActivityOptionKey, number>;
  total: number;
}) {
  return (
    <details className="group rounded-xl border border-hairline">
      <summary className="flex cursor-pointer items-center justify-between px-4 py-3 text-sm font-semibold text-foreground [&::-webkit-details-marker]:hidden">
        <span>{label}</span>
        <span className="flex items-center gap-2 text-xs font-medium text-muted">
          {total} attending
          <span className="transition-transform group-open:rotate-180">▾</span>
        </span>
      </summary>
      <div className="grid grid-cols-2 gap-4 border-t border-hairline px-4 py-4 sm:grid-cols-3">
        {ACTIVITY_OPTIONS.map((option) => (
          <PercentStat
            key={option.key}
            label={option.label}
            percent={percents[option.key]}
            count={counts[option.key]}
          />
        ))}
      </div>
    </details>
  );
}

function PtoBucketRow({ heading, bucket }: { heading: string; bucket: PtoBucketStats }) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{heading}</p>
      <div className="grid grid-cols-3 gap-4">
        <Stat label="Total" value={bucket.total} />
        {LOCATION_OPTIONS.map((loc) => (
          <Stat key={loc.key} label={loc.label} value={bucket.byLocation[loc.key]} />
        ))}
      </div>
    </div>
  );
}

export default async function AdminDashboardPage() {
  const bookings = await prisma.booking.findMany({ include: { guests: true } });
  const stats = computeAdminStats(bookings);
  const pto = computePtoCoverage(bookings);
  const flightCoverage = computeFlightDetailsCoverage(bookings);
  const dietaryByEvent = computeDietaryByEvent(bookings);
  const activityInterest = computeActivityInterest(bookings);
  const pivotLabel = formatMonthDay(pto.pivotIso);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10">
      <AdminNav />
      <div className="space-y-6">
        <div className="animate-in space-y-1">
          <p className="eyebrow">Admin</p>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        </div>

        <Card eyebrow="Overview" title="Bookings">
          <div className="flex flex-wrap gap-4">
            <StatGroup>
              <Stat label="Active bookings" value={stats.totalActive} />
              <Stat label="Not attending" value={stats.notAttending} />
              <Stat label="Cancelled" value={stats.totalCancelled} />
            </StatGroup>
            <StatGroup>
              <Stat label="Additional adults" value={stats.additionalGuestsAdult} />
              <Stat label="Additional children" value={stats.additionalGuestsChild} />
            </StatGroup>
          </div>
        </Card>

        <Card eyebrow="Attendance" title="Events">
          <div className="flex flex-wrap gap-4">
            <StatGroup>
              <TotalAttendingStat label="Total at Happy Hour" value={stats.happyHour + stats.happyHourPlusOne} />
              <Stat label="Happy Hour (booking holder)" value={stats.happyHour} />
              <Stat label="Happy Hour companion" value={stats.happyHourPlusOne} />
            </StatGroup>
            <StatGroup>
              <TotalAttendingStat label="Total at All Hands" value={stats.allHands} />
            </StatGroup>
            <StatGroup>
              <TotalAttendingStat label="Total at Dinner" value={stats.dinner + stats.dinnerPlusOne} />
              <Stat label="Dinner (booking holder)" value={stats.dinner} />
              <Stat label="Dinner companion" value={stats.dinnerPlusOne} />
            </StatGroup>
          </div>
        </Card>

        <Card eyebrow="Hotel booking" title="Room nights">
          <div className="flex flex-wrap gap-4">
            <StatGroup>
              <Stat label="Company-paid nights" value={stats.companyPaidNights} />
              <Stat label="Self-paid nights" value={stats.selfPaidNights} />
            </StatGroup>
            <StatGroup>
              <Stat label="Nights in discount window" value={stats.discountWindowNights} />
              <Stat label="Nights outside discount window" value={stats.outsideDiscountWindowNights} />
            </StatGroup>
          </div>
          <div className="mt-4 flex flex-wrap gap-4">
            <StatGroup>
              {ROOM_TYPES.map((rt) => (
                <Stat key={rt.key} label={`${rt.label} nights`} value={stats.roomTypeCounts[rt.key]} />
              ))}
            </StatGroup>
          </div>
        </Card>

        <Card eyebrow="Food" title="Dietary breakdown">
          <div className="space-y-3">
            <p className="text-sm text-muted">
              By event, since not everyone attending the Summit joins every event.
            </p>
            <DietaryEventSection label="Happy Hour" counts={dietaryByEvent.happyHour} />
            <DietaryEventSection label="All Hands" counts={dietaryByEvent.allHands} />
            <DietaryEventSection label="Dinner" counts={dietaryByEvent.dinner} />
          </div>
        </Card>

        <Card eyebrow="Interest" title="Activity interest">
          <div className="space-y-3">
            <p className="text-sm text-muted">
              Share of attending bookings ({activityInterest.total}) that selected each option - a
              poll to gauge interest, not a final decision on what we&apos;ll do.
            </p>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {ACTIVITY_OPTIONS.map((option) => (
                <PercentStat
                  key={option.key}
                  label={option.label}
                  percent={activityInterest.percents[option.key]}
                  count={activityInterest.counts[option.key]}
                />
              ))}
            </div>

            <div className="space-y-2 border-t border-hairline pt-3">
              <p className="text-xs font-semibold tracking-wide text-muted uppercase">By location</p>
              {LOCATION_OPTIONS.map((loc) => (
                <ActivityLocationSection
                  key={loc.key}
                  label={loc.label}
                  percents={activityInterest.byLocation[loc.key].percents}
                  counts={activityInterest.byLocation[loc.key].counts}
                  total={activityInterest.byLocation[loc.key].total}
                />
              ))}
            </div>

            {activityInterest.otherResponses.length > 0 && (
              <div className="space-y-2 border-t border-hairline pt-3">
                <p className="text-xs font-semibold tracking-wide text-muted uppercase">
                  &quot;Other&quot; responses
                </p>
                <div className="divide-y divide-hairline rounded-xl border border-hairline">
                  {activityInterest.otherResponses.map((r, i) => (
                    <div key={i} className="px-4 py-3">
                      <p className="text-xs font-semibold text-muted">{r.name}</p>
                      <p className="text-sm text-foreground">{r.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Card>

        <Card eyebrow="Coverage" title="PTO coverage">
          <div className="flex flex-wrap gap-4">
            <StatGroup>
              <PtoBucketRow heading="Total PTO days" bucket={pto.total} />
            </StatGroup>
            <StatGroup>
              <PtoBucketRow heading={`Before the summit (through ${pivotLabel})`} bucket={pto.before} />
            </StatGroup>
            <StatGroup>
              <PtoBucketRow heading={`On/after ${pivotLabel}`} bucket={pto.after} />
            </StatGroup>
          </div>
          <div className="mt-4 border-t border-hairline pt-4">
            <Stat label="Flagged for review" value={stats.flaggedForReview} />
          </div>
        </Card>

        <Card eyebrow="Travel" title="Flight details">
          <div className="flex flex-wrap gap-4">
            <StatGroup>
              <Stat label="Have flight details" value={flightCoverage.have} />
              <Stat label="Missing flight details" value={flightCoverage.missing} />
              <Stat label="% missing" value={`${flightCoverage.missingPercent}%`} />
            </StatGroup>
            <StatGroup>
              <p className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">
                Of those missing, by location
              </p>
              <div className="divide-y divide-hairline">
                {LOCATION_OPTIONS.map((loc) => (
                  <div key={loc.key} className="py-3 text-center first:pt-0 last:pb-0">
                    <div className="grid grid-cols-2 gap-4">
                      <Stat label="Missing" value={flightCoverage.byLocation[loc.key].missing} />
                      <Stat label="% of total" value={`${flightCoverage.byLocation[loc.key].missingShare}%`} />
                    </div>
                    <p className="mt-1 text-xs font-semibold text-muted">{loc.label}</p>
                  </div>
                ))}
              </div>
            </StatGroup>
          </div>
          <div className="mt-4 flex items-center justify-end border-t border-hairline pt-4">
            <FlightReminderButton missingCount={flightCoverage.missing} />
          </div>
        </Card>

        <Card eyebrow="Actions" title="Export">
          <div className="space-y-4">
            <div>
              <a
                href="/api/admin/export"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all duration-200 ease-out hover:bg-accent-dark hover:scale-[1.02] active:scale-[0.98]"
              >
                View All Data (.xlsx)
              </a>
              <p className="mt-2 text-sm text-muted">
                The full dataset, no filtering or highlighting - for internal reference and
                troubleshooting, not for the hotel.
              </p>
            </div>
            <div>
              <Link
                href="/admin/hotel-export"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent-soft px-4 py-2.5 text-sm font-semibold text-accent-dark shadow-sm transition-all duration-200 ease-out hover:bg-accent-soft/70 hover:scale-[1.02] active:scale-[0.98]"
              >
                Hotel Export →
              </Link>
              <p className="mt-2 text-sm text-muted">
                Diff-aware excel plus a draft email for the hotel - you send it yourself. Logs who
                pulled it and why.
              </p>
            </div>
          </div>
        </Card>
      </div>
    </main>
  );
}
