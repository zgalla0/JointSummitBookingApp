"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "./ui/Button";

export default function DeleteDuplicateBookingsButton({ bookingIds }: { bookingIds: string[] }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function deleteDuplicates() {
    setDeleting(true);
    setResult(null);
    try {
      const res = await fetch("/api/admin/duplicate-bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingIds }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.formErrors?.[0] ?? "Something went wrong.");
      setResult(`Deleted ${data.deleted} stale booking${data.deleted === 1 ? "" : "s"}.`);
      setConfirming(false);
      router.refresh();
    } catch (err) {
      setResult(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setDeleting(false);
    }
  }

  if (confirming) {
    return (
      <div className="max-w-lg space-y-3 rounded-xl border-2 border-warning bg-warning-soft p-3">
        <p className="text-sm font-semibold text-warning">
          This permanently deletes the {bookingIds.length} stale cancelled booking
          {bookingIds.length === 1 ? "" : "s"} listed above. The active booking for each person is
          untouched.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="danger" onClick={deleteDuplicates} disabled={deleting}>
            {deleting ? "Deleting..." : `Delete ${bookingIds.length}`}
          </Button>
          <Button variant="ghost" onClick={() => setConfirming(false)} disabled={deleting}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <Button
        variant="secondary"
        onClick={() => {
          setResult(null);
          setConfirming(true);
        }}
        disabled={deleting || bookingIds.length === 0}
      >
        {`Delete stale cancelled duplicates (${bookingIds.length})`}
      </Button>
      {result && <p className="text-sm text-muted">{result}</p>}
    </div>
  );
}
