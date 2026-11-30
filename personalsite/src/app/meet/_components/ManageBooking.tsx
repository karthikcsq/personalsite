"use client";

import { useState } from "react";
import type { BookingStatus } from "@/lib/booking/types";
import type { PublicEventType } from "@/lib/booking/service";
import Booker, { formatRange, useZoneAndClock } from "./Booker";
import styles from "../meet.module.css";

export type ManageView = {
  token: string;
  start: string;
  end: string;
  status: BookingStatus;
  name: string;
  location?: string;
  guests: string[];
  rescheduleMessage?: string;
  cancelReason?: string;
  past: boolean;
};

const STATUS: Record<BookingStatus, string> = {
  confirmed: "Confirmed",
  pending: "Waiting for confirmation",
  cancelled: "Cancelled",
  declined: "Declined",
  reschedule_requested: "Needs a new time",
};

export default function ManageBooking({
  view,
  eventType,
  googleClientId,
}: {
  view: ManageView;
  eventType: PublicEventType | null;
  googleClientId?: string;
}) {
  const { tz, hour12 } = useZoneAndClock(eventType?.hostTimeZone ?? "UTC");
  const [status, setStatus] = useState(view.status);
  const [mode, setMode] = useState<"view" | "reschedule" | "cancel">(view.status === "reschedule_requested" ? "reschedule" : "view");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = (status === "confirmed" || status === "pending" || status === "reschedule_requested") && !view.past;

  async function cancel() {
    setBusy(true);
    setError(null);
    const r = await fetch("/api/meet/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: view.token, action: "cancel", reason }),
    });
    const json = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(json.error || "Couldn't cancel.");
    setStatus("cancelled");
    setMode("view");
  }

  return (
    <>
      <dl className={styles.summary}>
        {status !== "confirmed" || view.past ? (
          <div>
            <dt>Status</dt>
            <dd>{view.past && open ? "Past" : STATUS[status]}</dd>
          </div>
        ) : null}
        <div>
          <dt>{status === "reschedule_requested" ? "Was" : "When"}</dt>
          <dd>{formatRange(view.start, view.end, tz, hour12)}</dd>
        </div>
        {view.location && status === "confirmed" && !/^https?:\/\//.test(view.location) && view.location !== "Video call" ? (
          <div>
            <dt>Where</dt>
            <dd>{view.location}</dd>
          </div>
        ) : null}
        {view.guests.length ? (
          <div>
            <dt>Guests</dt>
            <dd>{view.guests.join(", ")}</dd>
          </div>
        ) : null}
      </dl>

      {status === "reschedule_requested" && view.rescheduleMessage ? <p className={styles.message}>{view.rescheduleMessage}</p> : null}

      {open && mode === "view" ? (
        <div className={`${styles.actions} ${styles.section}`}>
          {status === "confirmed" && view.location && /^https?:\/\//.test(view.location) ? (
            <a className={styles.primary} href={view.location} target="_blank" rel="noreferrer">
              Join call
            </a>
          ) : null}
          {eventType ? (
            <button type="button" className={styles.secondary} onClick={() => setMode("reschedule")}>
              Reschedule
            </button>
          ) : null}
          <button type="button" className={styles.secondary} onClick={() => setMode("cancel")}>
            Cancel
          </button>
          {status === "confirmed" ? (
            <a className={styles.secondary} href={`/api/meet/ics/${view.token}`}>
              Add to calendar
            </a>
          ) : null}
        </div>
      ) : null}

      {open && mode === "cancel" ? (
        <div className={styles.form}>
          <label className={styles.field}>
            <span className={styles.label}>Reason</span>
            <textarea className={styles.textarea} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
          {error ? <p className={styles.error}>{error}</p> : null}
          <div className={styles.actions}>
            <button type="button" className={`${styles.primary} ${styles.danger}`} disabled={busy} onClick={cancel}>
              {busy ? "Cancelling…" : "Cancel booking"}
            </button>
            <button type="button" className={styles.secondary} onClick={() => setMode("view")}>
              Keep it
            </button>
          </div>
        </div>
      ) : null}

      {open && mode === "reschedule" && eventType ? (
        <div className={styles.section}>
          {status !== "reschedule_requested" ? (
            <button type="button" className={styles.secondary} onClick={() => setMode("view")}>
              ← Back
            </button>
          ) : null}
          <Booker eventType={eventType} mode={{ kind: "reschedule", token: view.token, current: { start: view.start, end: view.end } }} googleClientId={googleClientId} />
        </div>
      ) : null}
    </>
  );
}
