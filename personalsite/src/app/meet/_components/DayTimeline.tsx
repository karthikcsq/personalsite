"use client";

// One day's open times, grouped into the host's free stretches. Gaps where
// the host is unavailable collapse to a small break instead of empty hours.
// When the visitor shows their calendar, a time they're busy shrinks to the
// left half and their event fills the right half; those times stay bookable.
import { useEffect, useMemo, useRef, useState } from "react";
import type { BusyBlock } from "./useGoogleOverlay";
import styles from "../meet.module.css";

const MIN = 60_000;
/** Scale for 30-minute steps; closer start times stretch it so each row stays readable. */
const BASE_PX_PER_MIN = 1.15;
const MIN_ROW_PX = 34;

function time(ms: number, timeZone: string, hour12: boolean) {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12 }).format(ms);
}

type Slot = { start: number; top: number; height: number; conflict: boolean };
type Placed = { top: number; height: number; title: string; col: number; cols: number };
type Group = { start: number; end: number; height: number; slots: Slot[]; busy: Placed[] };

/** Side-by-side columns for events that overlap each other. */
function placeColumns(items: { start: number; end: number }[]) {
  const col: number[] = [];
  const cols: number[] = [];
  let cluster: number[] = [];
  let clusterEnd = -Infinity;
  const ends: number[] = [];
  const flush = () => {
    const n = Math.max(1, ...cluster.map((i) => col[i] + 1));
    for (const i of cluster) cols[i] = n;
    cluster = [];
    ends.length = 0;
  };
  items.forEach((it, i) => {
    if (it.start >= clusterEnd) flush();
    let c = ends.findIndex((e) => e <= it.start);
    if (c < 0) c = ends.length;
    ends[c] = it.end;
    col[i] = c;
    cluster.push(i);
    clusterEnd = Math.max(clusterEnd === -Infinity ? it.end : clusterEnd, it.end);
  });
  flush();
  return { col, cols };
}

export default function DayTimeline({
  slots, duration, tz, hour12, busy, showBusy, onPick,
}: {
  /** Start times on this day, sorted. */
  slots: number[];
  /** Meeting length in minutes. */
  duration: number;
  tz: string;
  hour12: boolean;
  /** The visitor's events (any range; clipped here). */
  busy: BusyBlock[];
  /** Whether the visitor's calendar is shown. */
  showBusy: boolean;
  onPick: (start: number) => void;
}) {
  const groups = useMemo(() => {
    const len = duration * MIN;
    // The tightest gap between neighbouring start times sets the scale.
    let step = len;
    for (let i = 1; i < slots.length; i++) step = Math.min(step, slots[i] - slots[i - 1]);
    const PX_PER_MIN = Math.max(BASE_PX_PER_MIN, MIN_ROW_PX / (step / MIN));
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
        const span = Math.min(len, next ? next - sl.start : step);
        sl.top = y(sl.start);
        sl.height = (span / MIN) * PX_PER_MIN;
        sl.conflict = showBusy && busy.some((b) => b.start < sl.start + len && sl.start < b.end);
      });
      // Size the group by its buttons so the last one isn't cut off.
      const last = g.slots[g.slots.length - 1];
      g.height = last.top + last.height;
      if (showBusy) {
        const inside = busy
          .filter((b) => b.end > g.start && b.start < g.end)
          .map((b) => ({ start: Math.max(b.start, g.start), end: Math.min(b.end, g.end), title: b.title }))
          .sort((a, b) => a.start - b.start || b.end - a.end);
        const { col, cols } = placeColumns(inside);
        g.busy = inside.map((b, i) => {
          const top = y(b.start);
          return { top, height: Math.max(24, Math.min(g.height, y(b.end)) - top), title: b.title, col: col[i], cols: cols[i] };
        });
      }
    }
    return out;
  }, [slots, duration, busy, showBusy]);

  // Whether more times sit below the fold, for the "More times" cue.
  const scroller = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const check = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 8);
    check();
    el.addEventListener("scroll", check, { passive: true });
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", check);
      ro.disconnect();
    };
  }, [groups]);

  return (
    <div className={styles.timelineWrap}>
    <div ref={scroller} className={`${styles.timeline} ${more ? styles.timelineMore : ""}`}>
      {groups.map((g) => (
        <div key={g.start} className={styles.tlGroup} style={{ height: g.height }}>
          {g.slots.map((sl) => (
            <button
              key={sl.start}
              type="button"
              className={`${styles.tlSlot} ${sl.conflict ? styles.tlSlotBusy : ""}`}
              style={{ top: sl.top + 2, height: sl.height - 4 }}
              onClick={() => onPick(sl.start)}
              aria-label={`${time(sl.start, tz, hour12)}${sl.conflict ? ", you're busy" : ""}`}
            >
              {time(sl.start, tz, hour12)}
            </button>
          ))}
          {g.busy.map((b, i) => (
            <div
              key={`${i}-${b.top}`}
              className={styles.theirBusy}
              style={{
                top: b.top + 2,
                height: b.height - 4,
                left: `calc(50% + 4px + (50% - 4px) * ${b.col / b.cols})`,
                width: `calc((50% - 4px) / ${b.cols} - ${b.cols > 1 ? 4 : 0}px)`,
              }}
              title={b.title || "Busy"}
            >
              <span>{b.title || "Busy"}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
      {more ? (
        <button
          type="button"
          className={styles.moreTimes}
          aria-label="More times"
          onClick={() => scroller.current?.scrollBy({ top: scroller.current.clientHeight * 0.8, behavior: "smooth" })}
        >
          ↓
        </button>
      ) : null}
    </div>
  );
}