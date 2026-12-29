"use client";

import { useEffect, useState } from "react";
import Button from "./ui/Button";
import Card from "./ui/Card";

type Person = {
  bookingId: string;
  firstName: string;
  lastName: string;
  region: "US" | "LATAM";
  cuestaEmail: string;
  title: string | null;
};

type Group = {
  groupId: string;
  groupNumber: number;
  sentAt: string | null;
  members: Person[];
  cancelledMemberIds: string[];
  warnings: ("SIZE_OUT_OF_RANGE" | "SINGLE_REGION" | "UNKNOWN_TITLE_STARTER")[];
  slackStarterBookingId: string | null;
};

type BoardData = { groups: Group[]; unassigned: Person[]; rosterTitles: string[] };

const WARNING_LABELS: Record<Group["warnings"][number], string> = {
  SIZE_OUT_OF_RANGE: "Outside 3 to 5 people",
  SINGLE_REGION: "Single region",
  UNKNOWN_TITLE_STARTER: "Slack starter has an unknown title",
};

function RegionBadge({ region }: { region: "US" | "LATAM" }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
        region === "US" ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-800"
      }`}
    >
      {region}
    </span>
  );
}

export default function BuddyGroupsBoard() {
  const [data, setData] = useState<BoardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmingRegenerate, setConfirmingRegenerate] = useState(false);
  const [confirmingSend, setConfirmingSend] = useState(false);
  const [sentBy, setSentBy] = useState("Dani V");
  const [sentByOther, setSentByOther] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [resendingGroupId, setResendingGroupId] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/buddy-groups");
    setData(await res.json());
    setLoading(false);
  }

  useEffect(() => {
    fetch("/api/admin/buddy-groups")
      .then((res) => res.json())
      .then((json) => setData(json))
      .finally(() => setLoading(false));
  }, []);

  async function regenerate() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/buddy-groups", { method: "POST" });
      setData(await res.json());
      setConfirmingRegenerate(false);
    } finally {
      setBusy(false);
    }
  }

  async function move(bookingId: string, toGroupNumber: number) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/buddy-groups/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, toGroupNumber }),
      });
      setData(await res.json());
    } finally {
      setBusy(false);
    }
  }

  async function sendAll() {
    setBusy(true);
    setMessage(null);
    const who = sentBy === "Other" ? sentByOther.trim() : sentBy;
    try {
      const res = await fetch("/api/admin/buddy-groups/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sentBy: who }),
      });
      const json = await res.json();
      if (!res.ok) {
        setMessage(json?.error?.formErrors?.[0] ?? "Something went wrong.");
      } else {
        const parts = [`Sent ${json.sentGroups} group email${json.sentGroups === 1 ? "" : "s"}.`];
        if (json.failedGroups > 0) parts.push(`${json.failedGroups} group(s) failed.`);
        if (json.stopReason) parts.push(`Stopped early - ${json.stopReason}`);
        setMessage(parts.join(" "));
      }
      setConfirmingSend(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function resendGroup(groupId: string) {
    const who = sentBy === "Other" ? sentByOther.trim() : sentBy;
    if (!who) {
      setMessage("Pick who is sending this first.");
      return;
    }
    setResendingGroupId(groupId);
    try {
      const res = await fetch("/api/admin/buddy-groups/resend-group", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groupId, sentBy: who }),
      });
      const json = await res.json();
      setMessage(res.ok ? "Updated email sent to that group." : json?.error?.formErrors?.[0] ?? "Send failed.");
      await load();
    } finally {
      setResendingGroupId(null);
    }
  }

  if (loading || !data) {
    return (
      <Card>
        <p className="text-sm text-muted">Loading...</p>
      </Card>
    );
  }

  const totalPeople = data.groups.reduce((sum, g) => sum + g.members.filter((m) => !g.cancelledMemberIds.includes(m.bookingId)).length, 0);
  const usCount = data.groups.reduce(
    (sum, g) => sum + g.members.filter((m) => !g.cancelledMemberIds.includes(m.bookingId) && m.region === "US").length,
    0,
  );
  const latamCount = totalPeople - usCount;
  const anySent = data.groups.some((g) => g.sentAt);
  const unsentCount = data.groups.filter((g) => !g.sentAt).length;
  const groupNumbers = data.groups.map((g) => g.groupNumber);

  return (
    <div className="space-y-6">
      <Card eyebrow="Actions" title="Generate &amp; send">
        <div className="flex flex-wrap items-center gap-3">
          {confirmingRegenerate ? (
            <div className="max-w-lg space-y-3 rounded-xl border-2 border-warning bg-warning-soft p-3">
              <p className="text-sm font-semibold text-warning">
                {anySent
                  ? "This will reshuffle everyone, including already-sent groups, and clear every group's sent status."
                  : "This will generate new groups from every active booking."}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={regenerate} disabled={busy}>
                  {busy ? "Working..." : data.groups.length === 0 ? "Generate groups" : "Regenerate"}
                </Button>
                <Button variant="ghost" onClick={() => setConfirmingRegenerate(false)} disabled={busy}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="secondary" onClick={() => setConfirmingRegenerate(true)} disabled={busy}>
              {data.groups.length === 0 ? "Generate groups" : "Regenerate"}
            </Button>
          )}
          <a
            href="/api/admin/buddy-groups/export"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent-soft px-4 py-2.5 text-sm font-semibold text-accent-dark transition-all duration-200 ease-out hover:bg-accent-soft/70 hover:scale-[1.02] active:scale-[0.98]"
          >
            Download groups (Excel)
          </a>
        </div>

        {data.groups.length > 0 && (
          <div className="mt-4 space-y-3">
            <p className="text-sm text-muted">
              {totalPeople} people &middot; {data.groups.length} groups &middot; {usCount} US &middot; {latamCount} LATAM
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <label className="text-sm font-semibold text-foreground">Who is sending this?</label>
              <select
                className="rounded-lg border border-hairline px-2 py-1 text-sm"
                value={sentBy}
                onChange={(e) => setSentBy(e.target.value)}
              >
                {["Dani V", "Tyler", "Zahra", "Other"].map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
              {sentBy === "Other" && (
                <input
                  className="rounded-lg border border-hairline px-2 py-1 text-sm"
                  placeholder="Name"
                  value={sentByOther}
                  onChange={(e) => setSentByOther(e.target.value)}
                />
              )}
            </div>

            {confirmingSend ? (
              <div className="max-w-lg space-y-3 rounded-xl border-2 border-warning bg-warning-soft p-3">
                <p className="text-sm font-semibold text-warning">
                  This will send {unsentCount} group email{unsentCount === 1 ? "" : "s"} (one per not-yet-sent group).
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    onClick={sendAll}
                    disabled={busy || (sentBy === "Other" && !sentByOther.trim())}
                  >
                    {busy ? "Sending..." : `Send ${unsentCount} email${unsentCount === 1 ? "" : "s"}`}
                  </Button>
                  <Button variant="ghost" onClick={() => setConfirmingSend(false)} disabled={busy}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="dark" onClick={() => setConfirmingSend(true)} disabled={busy || unsentCount === 0}>
                {unsentCount === 0 ? "All groups sent" : "Send buddy emails"}
              </Button>
            )}
            {message && <p className="text-sm font-semibold text-warning">{message}</p>}
          </div>
        )}
      </Card>

      {data.groups.length === 0 && (
        <Card>
          <p className="text-sm text-muted">No groups yet - click Generate groups above.</p>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {data.groups.map((group) => (
          <Card key={group.groupId} className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Group {group.groupNumber}</h3>
              <span className="text-xs text-muted">
                {group.sentAt ? `Sent ${new Date(group.sentAt).toLocaleDateString()}` : "Not sent"}
              </span>
            </div>

            {group.warnings.length > 0 && (
              <div className="space-y-1">
                {group.warnings.map((w) => (
                  <p key={w} className="text-xs font-semibold text-warning">
                    {WARNING_LABELS[w]}
                  </p>
                ))}
              </div>
            )}
            {group.cancelledMemberIds.length > 0 && (
              <p className="text-xs font-semibold text-red-700">Member cancelled - review this group</p>
            )}

            <ul className="space-y-2">
              {group.members.map((m) => (
                <li key={m.bookingId} className="flex items-center justify-between gap-2 text-sm">
                  <span className={group.cancelledMemberIds.includes(m.bookingId) ? "text-muted line-through" : ""}>
                    {m.firstName} {m.lastName}{" "}
                    {m.bookingId === group.slackStarterBookingId && (
                      <span className="text-xs font-semibold text-accent-dark">(Slack starter)</span>
                    )}
                  </span>
                  <span className="flex items-center gap-2">
                    <RegionBadge region={m.region} />
                    <select
                      className="rounded-lg border border-hairline px-1.5 py-0.5 text-xs"
                      value={group.groupNumber}
                      disabled={busy}
                      onChange={(e) => move(m.bookingId, Number(e.target.value))}
                    >
                      {groupNumbers.map((n) => (
                        <option key={n} value={n}>
                          Move to group {n}
                        </option>
                      ))}
                    </select>
                  </span>
                </li>
              ))}
            </ul>

            {group.cancelledMemberIds.length > 0 && group.sentAt && (
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => resendGroup(group.groupId)}
                disabled={resendingGroupId === group.groupId}
              >
                {resendingGroupId === group.groupId ? "Sending..." : "Re-send updated email to this group"}
              </Button>
            )}
          </Card>
        ))}
      </div>

      {data.unassigned.length > 0 && (
        <Card eyebrow="Needs attention" title="Unassigned">
          <p className="mb-2 text-sm text-muted">
            Booked after the groups were generated. Move them into a group above using the
            per-person dropdown once they&apos;re added, or regenerate to include them automatically.
          </p>
          <ul className="space-y-1 text-sm">
            {data.unassigned.map((p) => (
              <li key={p.bookingId} className="flex items-center gap-2">
                {p.firstName} {p.lastName} <RegionBadge region={p.region} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {data.rosterTitles.length > 0 && (
        <Card eyebrow="For confirmation" title="Roster title values on file">
          <p className="text-sm text-muted">
            Slack-starter seniority uses this order (most junior first), excluding Partner,
            Principal, Associate Principal, Senior Manager, and Manager: Analyst, Associate, Senior
            Associate, then anything else not in that excluded list. Titles currently on the
            roster: {data.rosterTitles.join(", ")}.
          </p>
        </Card>
      )}
    </div>
  );
}
