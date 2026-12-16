import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatShortDate, formatDateDMY } from "@/lib/format";
import { findDuplicateBookings } from "@/lib/duplicate-bookings";
import AdminNav from "@/components/AdminNav";
import Card from "@/components/ui/Card";
import ResendBookingInfoButton from "@/components/ResendBookingInfoButton";
import DeleteDuplicateBookingsButton from "@/components/DeleteDuplicateBookingsButton";

export const dynamic = "force-dynamic";

export default async function AdminBookingsPage() {
  const bookings = await prisma.booking.findMany({
    include: { guests: true },
    orderBy: { createdAt: "desc" },
  });
  const activeCount = bookings.filter((b) => b.status === "ACTIVE").length;
  const { groups: duplicateGroups, ambiguous: ambiguousDuplicates } = findDuplicateBookings(bookings);
  const staleDuplicateIds = duplicateGroups.flatMap((g) => g.remove.map((b) => b.id));

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10">
      <AdminNav />
      <div className="space-y-6">
        <div className="animate-in space-y-1">
          <p className="eyebrow">Admin</p>
          <h1 className="text-3xl font-bold tracking-tight">Bookings</h1>
        </div>

        {(duplicateGroups.length > 0 || ambiguousDuplicates.length > 0) && (
          <Card eyebrow="Cleanup" title="Duplicate people" className="border-2 border-warning">
            <div className="space-y-4 text-sm">
              {duplicateGroups.length > 0 && (
                <div className="space-y-3">
                  <p className="text-muted">
                    Same email on more than one booking - almost always a cancel-then-rejoin from
                    before that was fixed to update the same booking instead. The active one is kept;
                    the cancelled one(s) below are safe to delete so the person doesn&apos;t get
                    duplicate emails.
                  </p>
                  <div className="overflow-x-auto rounded-xl border border-hairline">
                    <table className="w-full min-w-[640px] text-left">
                      <thead>
                        <tr className="border-b border-hairline bg-background text-left text-xs text-muted uppercase">
                          <th className="px-3 py-2 font-semibold">Name</th>
                          <th className="px-3 py-2 font-semibold">Email</th>
                          <th className="px-3 py-2 font-semibold">Keeping</th>
                          <th className="px-3 py-2 font-semibold">Deleting</th>
                        </tr>
                      </thead>
                      <tbody>
                        {duplicateGroups.map((g) => (
                          <tr key={g.key} className="border-b border-hairline last:border-0">
                            <td className="px-3 py-2 font-medium">
                              {g.keep.firstName} {g.keep.lastName}
                            </td>
                            <td className="px-3 py-2">{g.keep.cuestaEmail}</td>
                            <td className="px-3 py-2">
                              <Link
                                href={`/admin/bookings/${g.keep.id}`}
                                className="font-semibold text-accent-dark hover:underline"
                              >
                                {g.keep.status} - created {formatDateDMY(g.keep.createdAt)}
                              </Link>
                            </td>
                            <td className="px-3 py-2">
                              {g.remove.map((b) => (
                                <div key={b.id}>
                                  CANCELLED - created {formatDateDMY(b.createdAt)}
                                  {b.cancelledAt ? `, cancelled ${formatDateDMY(b.cancelledAt)}` : ""}
                                </div>
                              ))}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <DeleteDuplicateBookingsButton bookingIds={staleDuplicateIds} />
                </div>
              )}
              {ambiguousDuplicates.length > 0 && (
                <div className="space-y-2">
                  <p className="text-muted">
                    Same email on more than one booking, but not a clean one-active-plus-cancelled
                    pair (e.g. two active bookings) - review and resolve these manually:
                  </p>
                  <ul className="list-disc space-y-1 pl-5">
                    {ambiguousDuplicates.map((a) => (
                      <li key={a.key}>
                        {a.key}:{" "}
                        {a.bookings.map((b, i) => (
                          <span key={b.id}>
                            {i > 0 && ", "}
                            <Link href={`/admin/bookings/${b.id}`} className="font-semibold text-accent-dark hover:underline">
                              {b.firstName} {b.lastName} ({b.status})
                            </Link>
                          </span>
                        ))}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Card>
        )}

        <Card
          eyebrow="Booking info email"
          title="Re-send the confirmation email"
          className="text-sm text-muted"
        >
          <div className="space-y-3">
            <p>
              Sends everyone the same email they got when they submitted the form - their magic link
              plus their current booking details - to every active booking. Use the per-person button
              in the table below for someone who asks for just their own.
            </p>
            <ResendBookingInfoButton count={activeCount} />
          </div>
        </Card>

        <Card className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs font-semibold uppercase tracking-wide text-muted">
                <th className="pb-3 pr-6">Name</th>
                <th className="pb-3 pr-6">Email</th>
                <th className="pb-3 pr-6">Stay</th>
                <th className="pb-3 pr-6">Guests</th>
                <th className="pb-3 pr-6">Status</th>
                <th className="pb-3 pr-6">Flagged</th>
                <th className="pb-3 pr-6">Info last sent</th>
                <th className="pb-3 pr-6">Booking info</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id} className="border-b border-hairline/60 last:border-0">
                  <td className="max-w-[200px] truncate py-3 pr-6">
                    <Link href={`/admin/bookings/${b.id}`} className="font-semibold text-accent-dark hover:underline">
                      {b.firstName} {b.lastName}
                    </Link>
                  </td>
                  <td className="max-w-[220px] truncate py-3 pr-6 text-muted">{b.hotelEmail}</td>
                  <td className="py-3 pr-6 whitespace-nowrap">
                    {b.isAttending ? `${formatShortDate(b.stayStart)} - ${formatShortDate(b.stayEnd)}` : "-"}
                  </td>
                  <td className="py-3 pr-6 whitespace-nowrap">{b.guests.length}</td>
                  <td className="py-3 pr-6">
                    <div className="flex flex-wrap items-center gap-1">
                      <span
                        className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${
                          b.status === "ACTIVE" ? "bg-accent-soft text-accent-dark" : "bg-black/5 text-muted"
                        }`}
                      >
                        {b.status}
                      </span>
                      {!b.isAttending && (
                        <span className="whitespace-nowrap rounded-full bg-pay-self-soft px-2 py-0.5 text-xs font-semibold text-pay-self-text">
                          Not attending
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3 pr-6 whitespace-nowrap">{b.flaggedForReview ? "⚠️" : ""}</td>
                  <td className="py-3 pr-6 whitespace-nowrap text-muted">
                    {b.bookingInfoSentAt ? formatDateDMY(b.bookingInfoSentAt) : "Never"}
                  </td>
                  <td className="py-3 pr-6 whitespace-nowrap">
                    <ResendBookingInfoButton bookingId={b.id} />
                  </td>
                </tr>
              ))}
              {bookings.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-muted">
                    No bookings yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
      </div>
    </main>
  );
}
