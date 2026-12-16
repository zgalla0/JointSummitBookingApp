"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "./ui/Button";

type Props = { bookingId: string } | { bookingId?: undefined; count: number };
type SingleStatus = "idle" | "sending" | "sent" | "error";

/** Re-sends the booking confirmation email (magic link + their current
 *  receipt) - either to one booking (the per-row "Resend info" button) or
 *  to every active booking at once (the bulk button above the table). Both
 *  modes hit the same route; which one fires is decided by whether a
 *  bookingId is passed. */
export default function ResendBookingInfoButton(props: Props) {
  const router = useRouter();
  const isBulk = props.bookingId === undefined;
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [resultHasIssue, setResultHasIssue] = useState(false);
  const [singleStatus, setSingleStatus] = useState<SingleStatus>("idle");

  async function send() {
    setSending(true);
    setResult(null);
    setResultHasIssue(false);
    try {
      const res = await fetch("/api/admin/resend-booking-info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isBulk ? {} : { bookingId: props.bookingId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.formErrors?.[0] ?? "Something went wrong.");
      const parts = [`Sent ${data.sent} email${data.sent === 1 ? "" : "s"}.`];
      if (data.failed > 0) parts.push(`${data.failed} failed.`);
      if (data.stopReason) {
        parts.push(
          `Stopped early - ${data.stopReason}${
            data.notAttempted > 0 ? ` ${data.notAttempted} more weren't attempted yet - try again once that clears.` : ""
          }`,
        );
      }
      setResult(parts.join(" "));
      setResultHasIssue(data.failed > 0 || Boolean(data.stopReason));
      setConfirming(false);
      router.refresh();
    } catch (err) {
      setResult(err instanceof Error ? err.message : "Something went wrong.");
      setResultHasIssue(true);
    } finally {
      setSending(false);
    }
  }

  // Single-booking mode reflects success/failure in the button itself
  // (text + color), rather than a separate line of text next to it - a
  // second line next to a one-off per-row button in a table reads as a
  // layout glitch, not a status update.
  async function sendSingle(bookingId: string) {
    setSingleStatus("sending");
    try {
      const res = await fetch("/api/admin/resend-booking-info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId }),
      });
      if (!res.ok) throw new Error();
      setSingleStatus("sent");
      router.refresh();
    } catch {
      setSingleStatus("error");
    } finally {
      setTimeout(() => setSingleStatus("idle"), 2500);
    }
  }

  if (isBulk) {
    const count = props.count;
    if (confirming) {
      return (
        <div className="max-w-lg space-y-3 rounded-xl border-2 border-warning bg-warning-soft p-3">
          <p className="text-sm font-semibold text-warning">
            This will re-send the booking confirmation email - their magic link plus their current
            booking details - to everyone with an active booking ({count}).
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={send} disabled={sending}>
              {sending ? "Sending..." : `Send to ${count}`}
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)} disabled={sending}>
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
            setResultHasIssue(false);
            setConfirming(true);
          }}
          disabled={sending || count === 0}
        >
          {`Email everyone their booking info (${count})`}
        </Button>
        {result && (
          <p className={`text-sm ${resultHasIssue ? "font-semibold text-warning" : "text-muted"}`}>{result}</p>
        )}
      </div>
    );
  }

  const SINGLE_LABEL: Record<SingleStatus, string> = {
    idle: "Resend info",
    sending: "Sending...",
    sent: "Sent",
    error: "Error - retry",
  };
  // Same size/shape in every state, including "Sent" - only the color and
  // label change (via Button's own variant, not an ad-hoc className
  // override that could fight with it), so every row's button always looks
  // like the same button.
  const SINGLE_VARIANT: Record<SingleStatus, "secondary" | "primary" | "danger"> = {
    idle: "secondary",
    sending: "secondary",
    sent: "primary",
    error: "danger",
  };

  return (
    <Button
      variant={SINGLE_VARIANT[singleStatus]}
      className="px-2.5 py-1 text-xs"
      onClick={() => sendSingle(props.bookingId)}
      disabled={singleStatus === "sending"}
    >
      {SINGLE_LABEL[singleStatus]}
    </Button>
  );
}
