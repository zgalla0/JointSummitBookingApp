import AdminNav from "@/components/AdminNav";
import BuddyGroupsBoard from "@/components/BuddyGroupsBoard";

export const dynamic = "force-dynamic";

export default function AdminBuddyGroupsPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10">
      <AdminNav />
      <div className="space-y-6">
        <div className="animate-in space-y-1">
          <p className="eyebrow">Admin</p>
          <h1 className="text-3xl font-bold tracking-tight">Buddy groups</h1>
          <p className="text-sm text-muted">
            Splits everyone with an active booking into groups of 3-5, mixing US and LATAM
            attendees. Nothing emails until you confirm the send below.
          </p>
        </div>
        <BuddyGroupsBoard />
      </div>
    </main>
  );
}
