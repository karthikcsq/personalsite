// The scheduling engine: time-zone math and slot generation. Pure functions
// with no I/O, so tests can run them directly (`node --experimental-strip-types`).
import { ACTIVE_HOURS, CUSTOM_HOURS, type Booking, type EventType, type Interval, type OutOfOffice, type Schedule, type TimeRange, type Weekday } from "./types.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

// ── Time zones ─────────────────────────────────────────────────────────────

const partsFormatters = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(timeZone: string) {
  let f = partsFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    partsFormatters.set(timeZone, f);
  }
  return f;
}

/** Wall-clock fields of an instant in a zone. */
export function zonedParts(ms: number, timeZone: string) {
  const out: Record<string, number> = {};
  for (const p of partsFormatter(timeZone).formatToParts(new Date(ms))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return { year: out.year, month: out.month, day: out.day, hour: out.hour % 24, minute: out.minute, second: out.second };
}

/** Offset of a zone from UTC at an instant, in milliseconds. */
export function zoneOffset(ms: number, timeZone: string): number {
  const p = zonedParts(ms, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

/** The instant a wall-clock time happens in a zone. Times skipped by a DST jump move forward. */
export function zonedToUtc(date: string, minutes: number, timeZone: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d) + minutes * MINUTE;
  let ms = guess - zoneOffset(guess, timeZone);
  const second = guess - zoneOffset(ms, timeZone);
  if (second !== ms) ms = second;
  return ms;
}

/** "YYYY-MM-DD" of an instant in a zone. */
export function dateInZone(ms: number, timeZone: string): string {
  const p = zonedParts(ms, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

export function pad(n: number) {
  return String(n).padStart(2, "0");
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

export function weekdayOf(date: string): Weekday {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() as Weekday;
}

/** Monday of the week containing a date. */
export function weekStart(date: string): string {
  return addDays(date, -((weekdayOf(date) + 6) % 7));
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// ── Availability ──────────────────────────────────────────────────────────

/** Working ranges on a date: the override if there is one, else the weekly hours. */
export function rangesForDate(schedule: Schedule, date: string): TimeRange[] {
  const override = schedule.overrides.find((o) => o.date === date);
  if (override) return override.ranges;
  return schedule.weekly[weekdayOf(date)] ?? [];
}

export function isOutOfOffice(ooo: OutOfOffice[], date: string): OutOfOffice | undefined {
  return ooo.find((o) => o.start <= date && date <= o.end);
}

export function overlaps(a: Interval, b: Interval) {
  return a.start < b.end && b.start < a.end;
}

/** Bookings that still hold their time. */
export function holdsTime(b: Booking) {
  return b.status === "confirmed" || b.status === "pending";
}

/** A booking's interval including its own buffers. */
export function bookingInterval(b: Booking): Interval {
  return {
    start: Date.parse(b.start) - b.bufferBefore * MINUTE,
    end: Date.parse(b.end) + b.bufferAfter * MINUTE,
  };
}

export function inDates(schedule: Schedule, date: string): boolean {
  return (schedule.dates ?? []).some((d) => d.start <= date && date <= d.end);
}

/** The undated hours in effect when no dated hours cover a day. */
export function baseSchedule(all: Schedule[]): Schedule | undefined {
  const undated = all.filter((s) => !s.dates?.length);
  return undated.find((s) => s.id === "default") ?? undated[0];
}

/** A link's own custom hours as a schedule, when it uses them. */
export function customSchedule(et: Pick<EventType, "id" | "title" | "scheduleId" | "customHours">): Schedule | undefined {
  if (et.scheduleId !== CUSTOM_HOURS || !et.customHours) return undefined;
  return { id: `${CUSTOM_HOURS}:${et.id}`, name: et.title, ...et.customHours };
}

/**
 * Which hours a link follows, and on which days. Dated hours are in effect on
 * their dates, undated hours on every other day. A link on one set is open only
 * while it is in effect; a link on ACTIVE_HOURS follows whichever is. A link on
 * CUSTOM_HOURS follows its own hours every day.
 */
export function scheduleSegments(et: Pick<EventType, "id" | "title" | "scheduleId" | "customHours">, all: Schedule[]): { schedule: Schedule; covers: (date: string) => boolean }[] {
  const linkSchedule = et.scheduleId;
  if (linkSchedule === CUSTOM_HOURS) {
    const custom = customSchedule(et);
    return custom ? [{ schedule: custom, covers: () => true }] : [];
  }
  const dated = all.filter((s) => s.dates?.length);
  const elsewhere = (d: string) => dated.some((s) => inDates(s, d));
  const own = (s: Schedule) => ({ schedule: s, covers: s.dates?.length ? (d: string) => inDates(s, d) : (d: string) => !elsewhere(d) });
  if (linkSchedule === ACTIVE_HOURS) {
    const base = baseSchedule(all);
    return [...(base ? [own(base)] : []), ...dated.map(own)];
  }
  const s = all.find((x) => x.id === linkSchedule);
  return s ? [own(s)] : [];
}

export type SlotInput = {
  eventType: EventType;
  /** Every set of working hours; the link's scheduleId picks among them. */
  schedules: Schedule[];
  outOfOffice: OutOfOffice[];
  /** Busy time from Google Calendar. */
  busy: Interval[];
  /** Every booking that might matter: any link, any status. */
  bookings: Booking[];
  now: number;
  /** Instants bounding the request (e.g. the month the booker is looking at). */
  from: number;
  to: number;
  /** A booking being rescheduled: its own time doesn't block, and it doesn't count toward caps. */
  ignoreBookingId?: string;
};

/** Start times (UTC ms) open for an event type in [from, to). */
export function computeSlots(input: SlotInput): number[] {
  const { eventType: et, now } = input;
  if (!et.active) return [];
  const duration = et.duration * MINUTE;
  const step = Math.max(5, et.interval || et.duration) * MINUTE;
  const earliest = Math.max(input.from, now + et.minNoticeMinutes * MINUTE);
  const latest = Math.min(input.to, now + et.windowDays * DAY);
  if (earliest >= latest) return [];

  const live = input.bookings.filter((b) => holdsTime(b) && b.id !== input.ignoreBookingId);
  const blocked: Interval[] = [...input.busy, ...live.map(bookingInterval)];
  blocked.sort((a, b) => a.start - b.start);

  const slots: number[] = [];
  for (const { schedule, covers } of scheduleSegments(et, input.schedules)) {
    const tz = schedule.timeZone;
    // Caps count this link's bookings per day and per week, in these hours' zone.
    const perDay = new Map<string, number>();
    const perWeek = new Map<string, number>();
    for (const b of live) {
      if (b.eventTypeId !== et.id) continue;
      const d = dateInZone(Date.parse(b.start), tz);
      perDay.set(d, (perDay.get(d) ?? 0) + 1);
      const w = weekStart(d);
      perWeek.set(w, (perWeek.get(w) ?? 0) + 1);
    }

    const firstDate = addDays(dateInZone(earliest, tz), -1);
    const lastDate = addDays(dateInZone(latest, tz), 1);
    for (let date = firstDate; date <= lastDate; date = addDays(date, 1)) {
      if (!covers(date)) continue;
      if (isOutOfOffice(input.outOfOffice, date)) continue;
      if (et.dayCap && (perDay.get(date) ?? 0) >= et.dayCap) continue;
      if (et.weekCap && (perWeek.get(weekStart(date)) ?? 0) >= et.weekCap) continue;
      for (const range of rangesForDate(schedule, date)) {
        const rangeStart = zonedToUtc(date, toMinutes(range.start), tz);
        const rangeEnd = zonedToUtc(date, toMinutes(range.end), tz);
        for (let start = rangeStart; start + duration <= rangeEnd; start += step) {
          if (start < earliest || start >= latest) continue;
          const padded = { start: start - et.bufferBefore * MINUTE, end: start + duration + et.bufferAfter * MINUTE };
          if (blocked.some((b) => overlaps(b, padded))) continue;
          slots.push(start);
        }
      }
    }
  }
  return [...new Set(slots)].sort((a, b) => a - b);
}

/** Bookings by this email on this link that are still ahead. */
export function activeBookingsFor(bookings: Booking[], eventTypeId: string, email: string, now: number, ignoreBookingId?: string) {
  const e = email.trim().toLowerCase();
  return bookings.filter(
    (b) => b.eventTypeId === eventTypeId && b.id !== ignoreBookingId && holdsTime(b) && b.email.toLowerCase() === e && Date.parse(b.end) > now,
  );
}

// ── Calendar files ────────────────────────────────────────────────────────

function icsDate(ms: number) {
  return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function icsText(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** A single-event .ics file for "Add to calendar". */
export function buildIcs(opts: {
  uid: string;
  title: string;
  start: number;
  end: number;
  description?: string;
  location?: string;
  organizer?: { name: string; email: string };
  cancelled?: boolean;
}) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//karthikthyagarajan.com//meet//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${opts.cancelled ? "CANCEL" : "PUBLISH"}`,
    "BEGIN:VEVENT",
    `UID:${opts.uid}@karthikthyagarajan.com`,
    `DTSTAMP:${icsDate(Date.now())}`,
    `DTSTART:${icsDate(opts.start)}`,
    `DTEND:${icsDate(opts.end)}`,
    `SUMMARY:${icsText(opts.title)}`,
  ];
  if (opts.description) lines.push(`DESCRIPTION:${icsText(opts.description)}`);
  if (opts.location) lines.push(`LOCATION:${icsText(opts.location)}`);
  if (opts.organizer?.email) lines.push(`ORGANIZER;CN=${icsText(opts.organizer.name)}:mailto:${opts.organizer.email}`);
  if (opts.cancelled) lines.push("STATUS:CANCELLED");
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
