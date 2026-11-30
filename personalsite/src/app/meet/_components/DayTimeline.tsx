"use client";

// One day's open times, grouped into the host's free stretches. Gaps where
// the host is unavailable collapse to a small break instead of empty hours.
// When the visitor shows their calendar, their busy time appears as a slim
// striped strip beside the times it overlaps; those times stay bookable.
import { useMemo } from "react";
import type { Interval } from "@/lib/booking/types";
import styles from "../meet.module.css";

const MIN = 60_000;
const PX_PER_MIN = 1.15;

function time(ms: number, timeZone: string, hour12: boolean) {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12 }).format(ms);
}

type Slot = { start: number; top: number; height: number; conflict: boolean };
type Group = { start: number; end: number; height: number; slots: Slot[]; busy: { top: number; height: number }[] };

export default function DayTimeline({
  slots, duration, tz, hour12, busy, showBusy, onPick,
}: {
  /** Start times on this day, sorted. */
  slots: number[];
  /** Meeting length in minutes. */
  duration: number;
  tz: string;
  hour12: boolean;
  /** The visitor's busy intervals (any range; clipped here). */
  busy: Interval[];
  /** Whether the visitor's calendar is shown. */
  showBusy: boolean;
  onPick: (start: number) => void;
}) {
  const groups = useMemo(() => {
    const len = duration * MIN;
    const out: Group[] = [];
    for (const s of slots) {
      const g = out[out.length - 1];
      if (g && s <= g.end) {
        g.end = Math.max(g.end, s + len);
        g.slots.push({ start: s, top: 0, height: 0, conflict: false });
      } else {
        out.push({ start: s, end: s + len, height: 0, slots: [{ start: s, top: 0, height: 0, conflict: false }], busy: [] });
      }
    }
    for (const g of out) {
      const y = (ms: number) => ((ms - g.start) / MIN) * PX_PER_MIN;
      g.slots.forEach((sl, i) => {
        const next = g.slots[i + 1]?.start;
        const span = Math.min(len, next ? next - sl.start : len);
        sl.top = y(sl.start);
        sl.height = (span / MIN) * PX_PER_MIN;
        sl.conflict = showBusy && busy.some((b) => b.start < sl.start + len && sl.start < b.end);
      });
      // Size the group by its buttons so the last one isn't cut off.
      const last = g.slots[g.slots.length - 1];
      g.height = last.top + last.height;
      if (showBusy) {
        g.busy = busy
          .filter((b) => b.end > g.start && b.start < g.end)
          .map((b) => {
            const top = y(Math.max(b.start, g.start));
            return { top, height: Math.max(8, Math.min(g.height, y(Math.min(b.end, g.end))) - top) };
          });
      }
    }
    return out;
  }, [slots, duration, busy, showBusy]);

  return (
    <div className={styles.timeline}>
      {groups.map((g) => (
        <div key={g.start} className={`${styles.tlGroup} ${showBusy ? styles.tlGroupOverlay : ""}`} style={{ height: g.height }}>
          {g.slots.map((sl) => (
            <button
              key={sl.start}
              type="button"
              className={`${styles.tlSlot} ${sl.conflict ? styles.tlSlotBusy : ""}`}
              style={{ top: sl.top + 2, height: Math.max(24, sl.height - 4) }}
              onClick={() => onPick(sl.start)}
              aria-label={`${time(sl.start, tz, hour12)}${sl.conflict ? ", you're busy" : ""}`}
            >
              {time(sl.start, tz, hour12)}
              {sl.conflict ? <em>busy</em> : null}
            </button>
          ))}
          {g.busy.map((b) => (
            <div key={`${b.top}-${b.height}`} className={styles.theirBusy} style={{ top: b.top + 2, height: b.height - 4 }} aria-hidden="true" />
          ))}
        </div>
      ))}
    </div>
  );
}
