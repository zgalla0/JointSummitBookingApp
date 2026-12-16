import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { formatShortDate, formatDateDMY } from "@/lib/format";
import AdminNav from "@/components/AdminNav";
import Card from "@/components/ui/Card";
import ResendBookingInfoButton from "@/components/ResendBookingInfoButton";

export const dynamic = "force-dynamic";

export default async function AdminBookingsPage() {
  const bookings = await prisma.booking.findMany({
    include: { guests: true },
    orderBy: { createdAt: "desc" },
  });
  const activeCount = bookings.filter((b) => b.status === "ACTIVE").length;

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10">
      <AdminNav />
      <div className="space-y-6">
        <div className="animate-in space-y-1">
          <p className="eyebrow">Admin</p>
          <h1 className="text-3xl font-bold tracking-tight">Bookings</h1>
        </div>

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
