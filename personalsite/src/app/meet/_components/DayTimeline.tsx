"use client";

// One day as a vertical timeline: the host's open windows, the visitor's own
// busy blocks (when they've shown their calendar) drawn over the same hours,
// and every start time as a button. Times the visitor is busy stay bookable;
// they're just marked, so people can still choose to move something.
import { useEffect, useMemo, useRef } from "react";
import { zonedToUtc } from "@/lib/booking/engine";
import type { Interval } from "@/lib/booking/types";
import styles from "../meet.module.css";

const MIN = 60_000;
const PX_PER_MIN = 1.15;

function time(ms: number, timeZone: string, hour12: boolean, compact = false) {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: compact ? undefined : "2-digit", hour12 }).format(ms);
}

export default function DayTimeline({
  date, slots, duration, tz, hour12, busy, showBusy, onPick,
}: {
  /** "YYYY-MM-DD" in `tz`. */
  date: string;
  /** Start times on this day, sorted. */
  slots: number[];
  /** Meeting length in minutes. */
  duration: number;
  tz: string;
  hour12: boolean;
  /** The visitor's busy intervals (any range; clipped here). */
  busy: Interval[];
  /** Whether the visitor's calendar is shown (drives the legend). */
  showBusy: boolean;
  onPick: (start: number) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);

  const layout = useMemo(() => {
    const midnight = zonedToUtc(date, 0, tz);
    const len = duration * MIN;
    const first = slots[0];
    const lastEnd = slots[slots.length - 1] + len;
    // Whole hours around the open times, with an hour of context either side.
    const startMin = Math.max(0, Math.floor((first - midnight) / MIN / 60) * 60 - 60);
    const endMin = Math.min(24 * 60, Math.ceil((lastEnd - midnight) / MIN / 60) * 60 + 60);
    const top = midnight + startMin * MIN;
    const bottom = midnight + endMin * MIN;
    const y = (ms: number) => ((ms - top) / MIN) * PX_PER_MIN;

    // Merge back-to-back slots into the host's open windows.
    const windows: Interval[] = [];
    for (const s of slots) {
      const last = windows[windows.length - 1];
      if (last && s <= last.end) last.end = Math.max(last.end, s + len);
      else windows.push({ start: s, end: s + len });
    }

    const mine = busy
      .filter((b) => b.end > top && b.start < bottom)
      .map((b) => ({ start: Math.max(b.start, top), end: Math.min(b.end, bottom) }));

    const hours: number[] = [];
    for (let m = startMin; m <= endMin; m += 60) hours.push(midnight + m * MIN);

    const buttons = slots.map((s, i) => {
      const next = slots[i + 1];
      const span = Math.min(len, next && next > s ? next - s : len);
      const conflict = mine.some((b) => b.start < s + len && s < b.end);
      return { start: s, top: y(s), height: (span / MIN) * PX_PER_MIN, conflict };
    });

    return { height: y(bottom), y, windows, mine, hours, buttons };
  }, [date, slots, duration, tz, busy]);

  // Start the view at the first open time.
  useEffect(() => {
    const el = scroller.current;
    if (el && layout.buttons[0]) el.scrollTop = Math.max(0, layout.buttons[0].top - 24);
  }, [layout]);

  return (
    <div className={styles.timeline}>
      {showBusy ? (
        <div className={styles.legend}>
          <span><i className={styles.swatchFree} /> Both free</span>
          <span><i className={styles.swatchBusy} /> You’re busy</span>
        </div>
      ) : null}
      <div ref={scroller} className={styles.timelineScroll}>
        <div className={styles.timelineGrid} style={{ height: layout.height }}>
          {layout.hours.map((h) => (
            <div key={h} className={styles.hourLine} style={{ top: layout.y(h) }}>
              <span className={styles.hourLabel}>{time(h, tz, hour12, true)}</span>
            </div>
          ))}
          <div className={styles.track}>
            {layout.windows.map((w) => (
              <div key={w.start} className={styles.window} style={{ top: layout.y(w.start), height: layout.y(w.end) - layout.y(w.start) }} />
            ))}
            {layout.mine.map((b) => (
              <div key={`${b.start}-${b.end}`} className={styles.theirBusy} style={{ top: layout.y(b.start), height: Math.max(6, layout.y(b.end) - layout.y(b.start)) }}>
                <span>Busy</span>
              </div>
            ))}
            {layout.buttons.map((b) => (
              <button
                key={b.start}
                type="button"
                className={`${styles.tlSlot} ${b.conflict ? styles.tlSlotBusy : ""}`}
                style={{ top: b.top + 1, height: Math.max(20, b.height - 2) }}
                onClick={() => onPick(b.start)}
                aria-label={`${time(b.start, tz, hour12)}${b.conflict ? ", you're busy" : ""}`}
              >
                {time(b.start, tz, hour12)}
                {b.conflict ? <em>busy</em> : null}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
