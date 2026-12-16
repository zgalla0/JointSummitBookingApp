import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { findDuplicateBookings } from "@/lib/duplicate-bookings";
import { formatDateDMY } from "@/lib/format";
import AdminNav from "@/components/AdminNav";
import Card from "@/components/ui/Card";
import DeleteDuplicateBookingsButton from "@/components/DeleteDuplicateBookingsButton";

export const dynamic = "force-dynamic";

export default async function AdminDuplicateBookingsPage() {
  const bookings = await prisma.booking.findMany({ orderBy: { createdAt: "asc" } });
  const { groups, ambiguous } = findDuplicateBookings(bookings);
  const removeIds = groups.flatMap((g) => g.remove.map((b) => b.id));

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10">
      <AdminNav />
      <div className="space-y-6">
        <div className="animate-in space-y-1">
          <p className="eyebrow">Admin</p>
          <h1 className="text-3xl font-bold tracking-tight">Duplicate bookings</h1>
        </div>

        <Card
          eyebrow="Cleanup"
          title={`Stale cancelled duplicates (${groups.length})`}
          className="text-sm text-muted"
        >
          <div className="space-y-4">
            <p>
              Someone who cancelled and later rejoined under the same email used to end up as two rows
              - the old cancelled one, and a brand new one. Booking creation now reactivates the
              cancelled row instead, but these are left over from before that fix. For each person
              below, the active booking is kept and the cancelled row(s) can be deleted.
            </p>
            {groups.length === 0 ? (
              <p>No stale duplicates found.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-hairline">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-hairline bg-background text-left text-xs text-muted uppercase">
                      <th className="px-3 py-2 font-semibold">Name</th>
                      <th className="px-3 py-2 font-semibold">Email</th>
                      <th className="px-3 py-2 font-semibold">Keeping</th>
                      <th className="px-3 py-2 font-semibold">Deleting</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groups.map((g) => (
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
            )}
            <DeleteDuplicateBookingsButton bookingIds={removeIds} />
          </div>
        </Card>

        {ambiguous.length > 0 && (
          <Card
            eyebrow="Needs a human"
            title={`Shared emails that don't fit the simple case (${ambiguous.length})`}
            className="text-sm text-muted"
          >
            <div className="space-y-4">
              <p>
                These share an email across more than one booking, but it isn&apos;t a clean
                &quot;one active + one or more cancelled&quot; pair (e.g. two active bookings, or only
                cancelled ones with nothing current to keep) - nothing here is deleted automatically.
                Review each in the Bookings page and merge or delete manually as needed.
              </p>
              <div className="overflow-x-auto rounded-xl border border-hairline">
                <table className="w-full min-w-[640px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-hairline bg-background text-left text-xs text-muted uppercase">
                      <th className="px-3 py-2 font-semibold">Email</th>
                      <th className="px-3 py-2 font-semibold">Bookings</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ambiguous.map((a) => (
                      <tr key={a.key} className="border-b border-hairline last:border-0">
                        <td className="px-3 py-2">{a.key}</td>
                        <td className="px-3 py-2">
                          <div className="flex flex-col gap-1">
                            {a.bookings.map((b) => (
                              <Link
                                key={b.id}
                                href={`/admin/bookings/${b.id}`}
                                className="font-semibold text-accent-dark hover:underline"
                              >
                                {b.firstName} {b.lastName} - {b.status} - created {formatDateDMY(b.createdAt)}
                              </Link>
                            ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Card>
        )}
      </div>
    </main>
  );
}
