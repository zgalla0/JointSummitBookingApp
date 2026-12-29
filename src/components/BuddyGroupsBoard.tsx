"use client";

import { useEffect, useState } from "react";
import Button from "./ui/Button";
import Card from "./ui/Card";
import { classifyRosterTitlesForDisplay } from "@/lib/buddy-groups";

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

function MoveToDropdown({
  groupNumbers,
  currentGroupNumber,
  busy,
  onMove,
}: {
  groupNumbers: number[];
  currentGroupNumber: number | null;
  busy: boolean;
  onMove: (toGroupNumber: number | null) => void;
}) {
  return (
    <select
      className="rounded-lg border border-hairline bg-white px-1.5 py-0.5 text-xs font-medium text-foreground"
      value=""
      disabled={busy}
      onChange={(e) => {
        const v = e.target.value;
        if (!v) return;
        onMove(v === "unassigned" ? null : Number(v));
        e.target.value = "";
      }}
    >
      <option value="">Move to...</option>
      {groupNumbers
        .filter((n) => n !== currentGroupNumber)
        .map((n) => (
          <option key={n} value={n}>
            Group {n}
          </option>
        ))}
      {currentGroupNumber !== null && <option value="unassigned">Unassigned</option>}
    </select>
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
  const [draggingBookingId, setDraggingBookingId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<number | "unassigned" | null>(null);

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

  async function move(bookingId: string, toGroupNumber: number | null) {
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
      <Card eyebrow="Step 1" title="Generate &amp; review groups">
        <p className="mb-3 text-sm text-muted">
          Nothing is emailed here. This only builds (or reshuffles) the groups so you can check
          and adjust them below before anything goes out.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {confirmingRegenerate ? (
            <div className="max-w-lg space-y-3 rounded-xl border-2 border-warning bg-warning-soft p-3">
              <p className="text-sm font-semibold text-warning">
                {anySent
                  ? "This will reshuffle everyone, including already-sent groups, and clear every group's sent status. No email is sent by this."
                  : "This will generate new groups from every active booking. No email is sent by this."}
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
          <p className="mt-4 text-sm text-muted">
            {totalPeople} people &middot; {data.groups.length} groups &middot; {usCount} US &middot; {latamCount} LATAM
          </p>
        )}
      </Card>

      {data.groups.length === 0 && (
        <Card>
          <p className="text-sm text-muted">No groups yet - click Generate groups above.</p>
        </Card>
      )}

      {data.groups.length > 0 && (
        <Card eyebrow="Step 2 - this is what emails everyone" title="Send buddy emails">
          <p className="mb-3 text-sm text-muted">
            Once the groups above look right, send one email per group (all members in the To
            line). This is the only button on this page that sends anything.
          </p>
          <div className="space-y-3">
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
                  This will send {unsentCount} group email{unsentCount === 1 ? "" : "s"} (one per not-yet-sent group), right now.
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
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {data.groups.map((group) => (
          <Card
            key={group.groupId}
            className={`space-y-3 transition-colors ${
              dragOverTarget === group.groupNumber ? "ring-2 ring-accent-dark" : ""
            }`}
          >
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

            <ul
              className="space-y-2 rounded-lg"
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverTarget(group.groupNumber);
              }}
              onDragLeave={() => setDragOverTarget((t) => (t === group.groupNumber ? null : t))}
              onDrop={(e) => {
                e.preventDefault();
                const bookingId = e.dataTransfer.getData("text/plain") || draggingBookingId;
                setDragOverTarget(null);
                setDraggingBookingId(null);
                if (bookingId) move(bookingId, group.groupNumber);
              }}
            >
              {group.members.map((m) => (
                <li
                  key={m.bookingId}
                  draggable={!busy}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", m.bookingId);
                    e.dataTransfer.effectAllowed = "move";
                    setDraggingBookingId(m.bookingId);
                  }}
                  onDragEnd={() => {
                    setDraggingBookingId(null);
                    setDragOverTarget(null);
                  }}
                  className={`flex cursor-grab items-center justify-between gap-2 rounded-md px-1 py-0.5 text-sm active:cursor-grabbing ${
                    draggingBookingId === m.bookingId ? "opacity-40" : ""
                  }`}
                  title="Drag to another group, or use the dropdown"
                >
                  <span className={group.cancelledMemberIds.includes(m.bookingId) ? "text-muted line-through" : ""}>
                    {m.firstName} {m.lastName}{" "}
                    {m.bookingId === group.slackStarterBookingId && (
                      <span className="text-xs font-semibold text-accent-dark">(Slack starter)</span>
                    )}
                  </span>
                  <span className="flex items-center gap-2">
                    <RegionBadge region={m.region} />
                    <MoveToDropdown
                      groupNumbers={groupNumbers}
                      currentGroupNumber={group.groupNumber}
                      busy={busy}
                      onMove={(toGroupNumber) => move(m.bookingId, toGroupNumber)}
                    />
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
        <Card
          eyebrow="Needs attention"
          title="Unassigned"
          className={dragOverTarget === "unassigned" ? "ring-2 ring-accent-dark" : ""}
        >
          <p className="mb-2 text-sm text-muted">
            Booked after the groups were generated. Drag a person into a group above, pick one
            from the dropdown, or regenerate to include everyone automatically. You can also drag
            someone back here to pull them out of a group.
          </p>
          <ul
            className="space-y-2 rounded-lg text-sm"
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverTarget("unassigned");
            }}
            onDragLeave={() => setDragOverTarget((t) => (t === "unassigned" ? null : t))}
            onDrop={(e) => {
              e.preventDefault();
              const bookingId = e.dataTransfer.getData("text/plain") || draggingBookingId;
              setDragOverTarget(null);
              setDraggingBookingId(null);
              if (bookingId) move(bookingId, null);
            }}
          >
            {data.unassigned.map((p) => (
              <li
                key={p.bookingId}
                draggable={!busy}
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", p.bookingId);
                  e.dataTransfer.effectAllowed = "move";
                  setDraggingBookingId(p.bookingId);
                }}
                onDragEnd={() => {
                  setDraggingBookingId(null);
                  setDragOverTarget(null);
                }}
                className={`flex cursor-grab items-center justify-between gap-2 rounded-md px-1 py-0.5 active:cursor-grabbing ${
                  draggingBookingId === p.bookingId ? "opacity-40" : ""
                }`}
              >
                <span>
                  {p.firstName} {p.lastName}
                </span>
                <span className="flex items-center gap-2">
                  <RegionBadge region={p.region} />
                  <MoveToDropdown
                    groupNumbers={groupNumbers}
                    currentGroupNumber={null}
                    busy={busy}
                    onMove={(toGroupNumber) => move(p.bookingId, toGroupNumber)}
                  />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {data.rosterTitles.length > 0 &&
        (() => {
          const { excluded, eligibleMostJuniorFirst } = classifyRosterTitlesForDisplay(data.rosterTitles);
          return (
            <Card eyebrow="For confirmation" title="Who can be picked as Slack starter">
              <p className="mb-3 text-sm text-muted">
                Based on the titles currently on the roster. The most junior eligible person in
                each group (listed first below) gets picked; anyone with a manager or senior
                leadership title is never picked. Contractors are also never picked, regardless of
                title (not reflected in the lists below, which only group by title).
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                    Can be picked (most junior first)
                  </p>
                  <ul className="text-sm text-foreground">
                    {eligibleMostJuniorFirst.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">
                    Never picked (manager / senior leadership)
                  </p>
                  <ul className="text-sm text-muted">
                    {excluded.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>
          );
        })()}
    </div>
  );
}
