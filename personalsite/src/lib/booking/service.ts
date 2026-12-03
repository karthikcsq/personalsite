import "server-only";
import { activeBookingsFor, baseSchedule, computeSlots, customSchedule, isValidTimeZone, toMinutes } from "./engine";
import { cacheGet, cacheSet } from "./cache";
import * as google from "./google";
import { sendMail } from "./mail";
import { newId, newToken } from "./auth";
import { getStore, type Store } from "./store";
import { ACTIVE_HOURS, CUSTOM_HOURS } from "./types";
import type {
  Booking, EventType, Interval, LocationKind, OutOfOffice, Question, QuestionType, Schedule, Settings, TimeRange, Weekday,
} from "./types";

const MINUTE = 60_000;
const DAY = 86_400_000;

export class BookingError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

// ── Defaults ──────────────────────────────────────────────────────────────

export const DEFAULT_SETTINGS: Settings = {
  hostName: "Karthik Thyagarajan",
  hostEmail: "",
  pageTitle: "Meet",
  busyCalendarIds: ["primary"],
  targetCalendarId: "primary",
  busyCacheSeconds: 120,
};

const nineToFive: TimeRange[] = [{ start: "09:00", end: "17:00" }];

function defaultSchedule(): Schedule {
  return {
    id: "default",
    name: "Default",
    timeZone: "America/Indiana/Indianapolis",
    weekly: { 0: [], 1: nineToFive, 2: nineToFive, 3: nineToFive, 4: nineToFive, 5: nineToFive, 6: [] },
    overrides: [],
  };
}

function defaultEventType(): EventType {
  return {
    id: "et_default",
    slug: "30min",
    title: "30 minutes",
    duration: 30,
    scheduleId: "default",
    hidden: false,
    active: true,
    location: "meet",
    minNoticeMinutes: 12 * 60,
    windowDays: 30,
    bufferBefore: 0,
    bufferAfter: 10,
    requiresConfirmation: false,
    allowGuests: true,
    maxGuests: 3,
    questions: [],
  };
}

// ── Config ────────────────────────────────────────────────────────────────

export type Config = {
  settings: Settings;
  schedules: Schedule[];
  eventTypes: EventType[];
  outOfOffice: OutOfOffice[];
};

/** Everything Karthik configures. Seeds a default schedule and link on first run. */
export async function loadConfig(store: Store = getStore()): Promise<Config> {
  const [settings, schedules, eventTypes, outOfOffice] = await Promise.all([
    store.getDoc<Settings>("settings", "main"),
    store.listDocs<Schedule>("schedule"),
    store.listDocs<EventType>("eventType"),
    store.listDocs<OutOfOffice>("ooo"),
  ]);
  if (!settings) {
    const seeded = { settings: DEFAULT_SETTINGS, schedules: [defaultSchedule()], eventTypes: [defaultEventType()], outOfOffice: [] };
    await store.putDoc("settings", "main", seeded.settings);
    if (!schedules.length) await store.putDoc("schedule", "default", seeded.schedules[0]);
    if (!eventTypes.length) await store.putDoc("eventType", seeded.eventTypes[0].id, seeded.eventTypes[0]);
    return {
      settings: seeded.settings,
      schedules: schedules.length ? schedules : seeded.schedules,
      eventTypes: eventTypes.length ? eventTypes : seeded.eventTypes,
      outOfOffice,
    };
  }
  return { settings: { ...DEFAULT_SETTINGS, ...settings }, schedules, eventTypes, outOfOffice };
}

function scheduleFor(config: Config, et: EventType) {
  // For ACTIVE_HOURS, the base hours give the host's zone.
  return customSchedule(et) ?? config.schedules.find((s) => s.id === et.scheduleId) ?? baseSchedule(config.schedules) ?? config.schedules[0] ?? defaultSchedule();
}

// ── What visitors see of a link ───────────────────────────────────────────

export type PublicEventType = {
  slug: string;
  title: string;
  description?: string;
  duration: number;
  location: LocationKind;
  locationLabel: string;
  questions: Question[];
  allowGuests: boolean;
  maxGuests: number;
  requiresConfirmation: boolean;
  hostTimeZone: string;
  windowDays: number;
  hostName: string;
};

export function locationLabel(kind: LocationKind, value?: string) {
  switch (kind) {
    case "meet":
      // The default. Not worth a label; the invite carries the link.
      return "";
    case "phone":
      return value ? `Phone, ${value}` : "Phone";
    case "in_person":
      return value ? `In person, ${value}` : "In person";
    case "link":
      return value || "Video call";
  }
}

export function toPublic(config: Config, et: EventType): PublicEventType {
  return {
    slug: et.slug,
    title: et.title,
    description: et.description,
    duration: et.duration,
    location: et.location,
    locationLabel: locationLabel(et.location, et.location === "in_person" ? undefined : et.locationValue),
    questions: et.questions,
    allowGuests: et.allowGuests,
    maxGuests: et.maxGuests,
    requiresConfirmation: et.requiresConfirmation,
    hostTimeZone: scheduleFor(config, et).timeZone,
    windowDays: et.windowDays,
    hostName: config.settings.hostName,
  };
}

export async function findEventType(slug: string) {
  const config = await loadConfig();
  const et = config.eventTypes.find((e) => e.slug === slug);
  return et ? { config, et } : null;
}

// ── Busy time from Google, cached ─────────────────────────────────────────

const BUSY_VERSION_KEY = "meet:busy:version";

async function busyVersion() {
  return (await cacheGet<number>(BUSY_VERSION_KEY)) ?? 0;
}

/** Makes every cached busy window stale (after a booking changes). */
export async function invalidateBusy() {
  await cacheSet(BUSY_VERSION_KEY, Date.now(), 7 * 86_400);
}

export async function busyBetween(settings: Settings, from: number, to: number): Promise<Interval[]> {
  // Whole UTC days, so neighbouring requests share a cache entry.
  const f = Math.floor(from / DAY) * DAY;
  const t = Math.ceil(to / DAY) * DAY;
  const key = `meet:busy:${await busyVersion()}:${settings.busyCalendarIds.join(",")}:${f}:${t}`;
  const hit = await cacheGet<Interval[]>(key);
  if (hit) return hit;
  try {
    const busy = (await google.freeBusy(settings.busyCalendarIds, f, t)) ?? [];
    await cacheSet(key, busy, settings.busyCacheSeconds);
    return busy;
  } catch (e) {
    console.error("[meet] freeBusy failed", e);
    return [];
  }
}

// ── Slots ─────────────────────────────────────────────────────────────────

async function slotsFor(store: Store, config: Config, et: EventType, from: number, to: number, ignoreBookingId?: string, fresh = false) {
  const now = Date.now();
  const lo = Math.max(from, now);
  const hi = Math.min(to, now + et.windowDays * DAY);
  if (lo >= hi) return [];
  // Caps look at the whole week either side, so fetch a little wider.
  const [busy, bookings] = await Promise.all([
    fresh ? google.freeBusy(config.settings.busyCalendarIds, lo - DAY, hi + DAY).then((b) => b ?? []).catch(() => []) : busyBetween(config.settings, lo, hi),
    store.bookingsBetween(new Date(lo - 8 * DAY).toISOString(), new Date(hi + 8 * DAY).toISOString()),
  ]);
  return computeSlots({
    eventType: et,
    schedules: config.schedules,
    outOfOffice: config.outOfOffice,
    busy,
    bookings,
    now,
    from: lo,
    to: hi,
    ignoreBookingId,
  });
}

export async function availability(slug: string, from: number, to: number, manageToken?: string) {
  const found = await findEventType(slug);
  if (!found || !found.et.active) throw new BookingError("Not found", 404);
  const store = getStore();
  let ignore: string | undefined;
  if (manageToken) ignore = (await store.getBookingByToken(manageToken))?.id;
  const span = Math.min(to - from, 62 * DAY);
  const slots = await slotsFor(store, found.config, found.et, from, from + span, ignore);
  return slots.map((s) => new Date(s).toISOString());
}

// ── Formatting for emails ─────────────────────────────────────────────────

export function formatWhen(b: Pick<Booking, "start" | "end">, timeZone: string) {
  const start = new Date(b.start);
  const end = new Date(b.end);
  const day = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(start);
  const t = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
  return `${day}, ${t.format(start)} – ${t.format(end)} (${timeZone.replace(/_/g, " ")})`;
}

export function manageUrl(base: string, b: Booking) {
  return `${base}/meet/manage/${b.manageToken}`;
}

function answerLines(b: Booking, et: EventType) {
  const lines: string[] = [];
  if (b.guests.length) lines.push(`Guests: ${b.guests.join(", ")}`);
  for (const q of et.questions) {
    const a = b.answers[q.id];
    if (a) lines.push(`${q.label}: ${a}`);
  }
  if (b.notes) lines.push(`Notes: ${b.notes}`);
  return lines;
}

// The Google event does the emailing. What it says depends on the booking:
// - confirmed: an invite to the attendee and guests, with the manage link.
// - pending: a hold on Karthik's calendar only (no attendees, so no email),
//   with a link to approve. Approving adds the attendees, which sends the invite.
// - reschedule_requested: the same invite, retitled, with Karthik's message and
//   the link to pick a new time. Google emails it as an update. It's marked
//   "free" so it no longer blocks that time.
function calendarInput(base: string, b: Booking, et: EventType, settings: Settings, withMeet: boolean): google.CalendarEventInput {
  const attendees = [{ email: b.email, displayName: b.name }, ...b.guests.map((email) => ({ email }))];
  const base_ = {
    start: b.start,
    end: b.end,
    location: et.location === "meet" ? undefined : locationLabel(et.location, et.locationValue),
    requestId: `${b.id}-${Date.now()}`,
  };
  if (b.status === "pending") {
    return {
      ...base_,
      summary: `Pending: ${b.title} with ${b.name}`,
      description: [`${b.name} <${b.email}>`, ...answerLines(b, et), "", `Approve or decline: ${base}/meet/admin`].join("\n"),
      attendees: [],
      withMeet: false,
    };
  }
  if (b.status === "reschedule_requested") {
    return {
      ...base_,
      summary: `New time needed: ${b.title} with ${settings.hostName}`,
      description: [
        `${settings.hostName} asked to move this.`,
        ...(b.rescheduleMessage ? ["", b.rescheduleMessage] : []),
        "",
        `Pick a new time: ${manageUrl(base, b)}`,
      ].join("\n"),
      attendees,
      withMeet: false,
      transparent: true,
    };
  }
  return {
    ...base_,
    summary: `${b.title}: ${b.name} and ${settings.hostName}`,
    description: [...answerLines(b, et), ...(answerLines(b, et).length ? [""] : []), `Reschedule or cancel: ${manageUrl(base, b)}`].join("\n"),
    attendees,
    withMeet,
  };
}

/** Writes the booking's current state to Google Calendar (creating or updating its event). */
async function syncToCalendar(base: string, b: Booking, et: EventType, settings: Settings) {
  // Meet links are made once the booking is confirmed (an approved hold gets one then).
  const wantMeet = et.location === "meet" && b.status === "confirmed" && !b.meetUrl;
  try {
    if (b.googleEventId) {
      const ev = await google.updateEvent(settings.targetCalendarId, b.googleEventId, calendarInput(base, b, et, settings, wantMeet));
      if (ev?.meetUrl) b.meetUrl = ev.meetUrl;
    } else {
      const ev = await google.createEvent(settings.targetCalendarId, calendarInput(base, b, et, settings, wantMeet));
      if (ev) {
        b.googleEventId = ev.id;
        b.meetUrl = ev.meetUrl;
      }
    }
  } catch (e) {
    console.error("[meet] calendar sync failed", e);
  }
  b.location = et.location === "meet" ? b.meetUrl ?? "Video call" : locationLabel(et.location, et.locationValue);
}

async function removeFromCalendar(b: Booking, settings: Settings) {
  if (!b.googleEventId) return;
  try {
    await google.deleteEvent(settings.targetCalendarId, b.googleEventId);
  } catch (e) {
    console.error("[meet] calendar delete failed", e);
  }
  b.googleEventId = undefined;
  b.meetUrl = undefined;
}

// ── Validation of what bookers send ───────────────────────────────────────

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type BookingInput = {
  slug: string;
  start: string;
  timeZone: string;
  name: string;
  email: string;
  guests?: string[];
  answers?: Record<string, string>;
  notes?: string;
};

function clean(s: unknown, max: number) {
  return typeof s === "string" ? s.trim().slice(0, max) : "";
}

function validateAnswers(et: EventType, raw: Record<string, unknown> | undefined) {
  const answers: Record<string, string> = {};
  for (const q of et.questions) {
    const v = raw?.[q.id];
    let a = q.type === "checkbox" ? (v === true || v === "true" || v === "yes" ? "yes" : "") : clean(v, q.type === "textarea" ? 4000 : 500);
    if (q.type === "select" && a && !(q.options ?? []).includes(a)) a = "";
    if (q.required && !a) throw new BookingError(`"${q.label}" is required.`);
    if (a) answers[q.id] = a;
  }
  return answers;
}

function validateGuests(et: EventType, raw: unknown, email: string) {
  if (!et.allowGuests) return [];
  const list = Array.isArray(raw) ? raw : [];
  const guests = [...new Set(list.map((g) => clean(g, 254).toLowerCase()).filter(Boolean))].filter((g) => g !== email.toLowerCase());
  if (guests.length > et.maxGuests) throw new BookingError(`At most ${et.maxGuests} guests.`);
  for (const g of guests) if (!EMAIL.test(g)) throw new BookingError(`"${g}" isn't an email address.`);
  return guests;
}

// ── Booking ───────────────────────────────────────────────────────────────

async function assertSlotOpen(store: Store, config: Config, et: EventType, start: number, ignoreBookingId?: string) {
  const slots = await slotsFor(store, config, et, start - MINUTE, start + MINUTE, ignoreBookingId, true);
  if (!slots.includes(start)) throw new BookingError("That time was just taken. Pick another.", 409);
}

export async function createBooking(input: BookingInput, base: string) {
  const found = await findEventType(clean(input.slug, 100));
  if (!found || !found.et.active) throw new BookingError("Not found", 404);
  const { config, et } = found;
  const name = clean(input.name, 200);
  const email = clean(input.email, 254).toLowerCase();
  if (!name) throw new BookingError("Your name is required.");
  if (!EMAIL.test(email)) throw new BookingError("A valid email is required.");
  const timeZone = isValidTimeZone(input.timeZone) ? input.timeZone : scheduleFor(config, et).timeZone;
  const start = Date.parse(input.start);
  if (!Number.isFinite(start)) throw new BookingError("Pick a time.");
  const answers = validateAnswers(et, input.answers);
  const guests = validateGuests(et, input.guests, email);
  const notes = clean(input.notes, 4000) || undefined;

  const booking = await getStore().exclusive(async (store) => {
    await assertSlotOpen(store, config, et, start);
    if (et.maxActivePerBooker) {
      const mine = activeBookingsFor(await store.bookingsByEmail(email), et.id, email, Date.now());
      if (mine.length >= et.maxActivePerBooker) {
        throw new BookingError(
          `You already have ${mine.length} upcoming booking${mine.length === 1 ? "" : "s"} for this. Reschedule one from its email instead.`,
          409,
        );
      }
    }
    const now = new Date().toISOString();
    const b: Booking = {
      id: newId("bk"),
      eventTypeId: et.id,
      title: et.title,
      start: new Date(start).toISOString(),
      end: new Date(start + et.duration * MINUTE).toISOString(),
      bufferBefore: et.bufferBefore,
      bufferAfter: et.bufferAfter,
      timeZone,
      name,
      email,
      guests,
      answers,
      notes,
      status: et.requiresConfirmation ? "pending" : "confirmed",
      manageToken: newToken(),
      createdAt: now,
      updatedAt: now,
    };
    await syncToCalendar(base, b, et, config.settings);
    await store.putBooking(b);
    return b;
  });
  await invalidateBusy();
  await notifyBooked(base, booking, et, config);
  return booking;
}

async function notifyBooked(base: string, b: Booking, et: EventType, config: Config) {
  const settings = config.settings;
  const when = formatWhen(b, b.timeZone);
  const pending = b.status === "pending";
  // A confirmed booking with a Google event already got Google's invite.
  if (!b.googleEventId || pending) await sendMail({
    to: b.email,
    replyTo: settings.hostEmail || undefined,
    subject: pending ? `Requested: ${b.title} with ${settings.hostName}` : `Booked: ${b.title} with ${settings.hostName}`,
    text: [
      pending ? `Your request is waiting for ${settings.hostName} to confirm.` : `You're booked with ${settings.hostName}.`,
      "",
      when,
      b.location ? `Where: ${b.location}` : "",
      "",
      `Reschedule or cancel: ${manageUrl(base, b)}`,
    ].filter((l, i, a) => l || a[i - 1]).join("\n"),
  });
  if (settings.hostEmail) {
    await sendMail({
      to: settings.hostEmail,
      replyTo: b.email,
      subject: `${pending ? "Needs approval" : "New booking"}: ${b.title} with ${b.name}`,
      text: [`${b.name} <${b.email}>`, formatWhen(b, scheduleFor(config, et).timeZone), ...answerLines(b, et), "", `${base}/meet/admin`].join("\n"),
    });
  }
}

export async function getBookingForManage(token: string) {
  const store = getStore();
  const b = await store.getBookingByToken(token);
  if (!b) return null;
  const config = await loadConfig(store);
  const et = config.eventTypes.find((e) => e.id === b.eventTypeId) ?? null;
  return { booking: b, eventType: et ? toPublic(config, et) : null, config, past: Date.parse(b.end) < Date.now() };
}

const OPEN: Booking["status"][] = ["confirmed", "pending", "reschedule_requested"];

export async function cancelByAttendee(token: string, reason: string, base: string) {
  const config = await loadConfig();
  const b = await getStore().exclusive(async (store) => {
    const b = await store.getBookingByToken(token);
    if (!b) throw new BookingError("Not found", 404);
    if (!OPEN.includes(b.status)) throw new BookingError("This booking is already closed.");
    if (Date.parse(b.end) < Date.now()) throw new BookingError("This booking is in the past.");
    await removeFromCalendar(b, config.settings);
    b.status = "cancelled";
    b.cancelReason = clean(reason, 1000) || undefined;
    b.updatedAt = new Date().toISOString();
    await store.putBooking(b);
    return b;
  });
  await invalidateBusy();
  if (config.settings.hostEmail) {
    await sendMail({
      to: config.settings.hostEmail,
      replyTo: b.email,
      subject: `Cancelled: ${b.title} with ${b.name}`,
      text: [`${b.name} cancelled.`, formatWhen(b, b.timeZone), b.cancelReason ? `Reason: ${b.cancelReason}` : "", "", `${base}/meet/admin`].join("\n"),
    });
  }
  return b;
}

export async function rescheduleByAttendee(token: string, startIso: string, timeZone: string, base: string) {
  const config = await loadConfig();
  const start = Date.parse(startIso);
  if (!Number.isFinite(start)) throw new BookingError("Pick a time.");
  let et: EventType | undefined;
  const b = await getStore().exclusive(async (store) => {
    const b = await store.getBookingByToken(token);
    if (!b) throw new BookingError("Not found", 404);
    if (!OPEN.includes(b.status)) throw new BookingError("This booking is already closed.");
    et = config.eventTypes.find((e) => e.id === b.eventTypeId);
    if (!et || !et.active) throw new BookingError("This link no longer takes bookings.");
    await assertSlotOpen(store, config, et, start, b.id);
    const hostAsked = b.status === "reschedule_requested";
    b.start = new Date(start).toISOString();
    b.end = new Date(start + et.duration * MINUTE).toISOString();
    b.bufferBefore = et.bufferBefore;
    b.bufferAfter = et.bufferAfter;
    if (isValidTimeZone(timeZone)) b.timeZone = timeZone;
    b.status = et.requiresConfirmation && !hostAsked && b.status === "pending" ? "pending" : "confirmed";
    b.rescheduleMessage = undefined;
    await syncToCalendar(base, b, et, config.settings);
    b.updatedAt = new Date().toISOString();
    await store.putBooking(b);
    return b;
  });
  await invalidateBusy();
  if (et) await notifyBooked(base, b, et, config);
  return b;
}

// ── Host actions from the dashboard ───────────────────────────────────────

export type HostAction = "approve" | "decline" | "cancel" | "request_reschedule";

export async function hostAction(id: string, action: HostAction, message: string, base: string) {
  const config = await loadConfig();
  const msg = clean(message, 2000);
  // Whether Google already emailed the attendee about this change.
  let googleSent = false;
  const b = await getStore().exclusive(async (store) => {
    const b = await store.getBooking(id);
    if (!b) throw new BookingError("Not found", 404);
    const et = config.eventTypes.find((e) => e.id === b.eventTypeId);
    switch (action) {
      case "approve":
        if (b.status !== "pending") throw new BookingError("Only pending bookings can be approved.");
        b.status = "confirmed";
        if (et) await syncToCalendar(base, b, et, config.settings);
        googleSent = Boolean(b.googleEventId);
        break;
      case "decline":
        if (b.status !== "pending") throw new BookingError("Only pending bookings can be declined.");
        // The hold has no attendees, so removing it emails no one.
        await removeFromCalendar(b, config.settings);
        b.status = "declined";
        b.cancelReason = msg || undefined;
        break;
      case "cancel":
        if (!OPEN.includes(b.status)) throw new BookingError("This booking is already closed.");
        googleSent = Boolean(b.googleEventId) && b.status !== "pending";
        await removeFromCalendar(b, config.settings);
        b.status = "cancelled";
        b.cancelReason = msg || undefined;
        break;
      case "request_reschedule":
        if (!OPEN.includes(b.status)) throw new BookingError("This booking is already closed.");
        if (b.status === "pending") await removeFromCalendar(b, config.settings);
        b.status = "reschedule_requested";
        b.rescheduleMessage = msg || undefined;
        if (b.googleEventId && et) {
          await syncToCalendar(base, b, et, config.settings);
          googleSent = true;
        }
        break;
    }
    b.updatedAt = new Date().toISOString();
    await store.putBooking(b);
    return b;
  });
  await invalidateBusy();

  const host = config.settings.hostName;
  const when = formatWhen(b, b.timeZone);
  const link = manageUrl(base, b);
  const mail = {
    approve: { subject: `Confirmed: ${b.title} with ${host}`, text: [`${host} confirmed your booking.`, "", when, b.location ? `Where: ${b.location}` : "", "", `Reschedule or cancel: ${link}`] },
    decline: { subject: `Declined: ${b.title} with ${host}`, text: [`${host} can't make this time.`, "", when, msg ? `\n${msg}` : ""] },
    cancel: { subject: `Cancelled: ${b.title} with ${host}`, text: [`${host} cancelled this booking.`, "", when, msg ? `\n${msg}` : ""] },
    request_reschedule: {
      subject: `New time needed: ${b.title} with ${host}`,
      text: [`${host} asked to move this booking.`, "", `Was: ${when}`, msg ? `\n${msg}` : "", "", `Pick a new time: ${link}`],
    },
  }[action];
  if (!googleSent) {
    await sendMail({ to: b.email, replyTo: config.settings.hostEmail || undefined, subject: mail.subject, text: mail.text.filter(Boolean).join("\n") });
  }
  return b;
}

// ── Sanitising what the dashboard saves ───────────────────────────────────

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function int(v: unknown, min: number, max: number, fallback: number) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function optInt(v: unknown, min: number, max: number) {
  if (v === null || v === undefined || v === "" || Number(v) === 0) return undefined;
  return int(v, min, max, min);
}

function ranges(v: unknown): TimeRange[] {
  if (!Array.isArray(v)) return [];
  const out = v
    .map((r) => ({ start: clean(r?.start, 5), end: clean(r?.end, 5) }))
    .filter((r) => HHMM.test(r.start) && HHMM.test(r.end) && toMinutes(r.end) > toMinutes(r.start));
  return out.sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
}

export function sanitizeSchedule(raw: Record<string, unknown>): Schedule {
  const id = clean(raw.id, 64) || newId("sch");
  const tz = clean(raw.timeZone, 64);
  if (!isValidTimeZone(tz)) throw new BookingError("Unknown time zone.");
  const weeklyRaw = (raw.weekly ?? {}) as Record<string, unknown>;
  const weekly = {} as Record<Weekday, TimeRange[]>;
  for (let d = 0; d < 7; d++) weekly[d as Weekday] = ranges(weeklyRaw[d]);
  const overrides = (Array.isArray(raw.overrides) ? raw.overrides : [])
    .map((o: Record<string, unknown>) => ({ date: clean(o?.date, 10), ranges: ranges(o?.ranges) }))
    .filter((o) => DATE.test(o.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  const dates = (Array.isArray(raw.dates) ? raw.dates : [])
    .map((d: Record<string, unknown>) => {
      const start = clean(d?.start, 10);
      return { start, end: clean(d?.end, 10) || start };
    })
    .filter((d) => DATE.test(d.start) && DATE.test(d.end) && d.start <= d.end)
    .sort((a, b) => a.start.localeCompare(b.start));
  return { id, name: clean(raw.name, 80) || "Untitled", timeZone: tz, weekly, overrides, ...(dates.length ? { dates } : {}) };
}

const QUESTION_TYPES: QuestionType[] = ["text", "textarea", "select", "checkbox", "phone"];
const LOCATIONS: LocationKind[] = ["meet", "phone", "in_person", "link"];

export function sanitizeEventType(raw: Record<string, unknown>, config: Config): EventType {
  const id = clean(raw.id, 64) || newId("et");
  const slug = clean(raw.slug, 64).toLowerCase();
  if (!SLUG.test(slug)) throw new BookingError("The link name can use lowercase letters, numbers and dashes.");
  if (["admin", "manage"].includes(slug)) throw new BookingError(`"${slug}" is reserved.`);
  if (config.eventTypes.some((e) => e.slug === slug && e.id !== id)) throw new BookingError(`Another link already uses "${slug}".`);
  const scheduleId = clean(raw.scheduleId, 64);
  if (scheduleId !== ACTIVE_HOURS && scheduleId !== CUSTOM_HOURS && !config.schedules.some((s) => s.id === scheduleId)) throw new BookingError("Pick working hours for this link.");
  let customHours: EventType["customHours"];
  if (raw.customHours && typeof raw.customHours === "object") {
    const { timeZone, weekly, overrides } = sanitizeSchedule({ ...(raw.customHours as Record<string, unknown>), id: "custom" });
    customHours = { timeZone, weekly, overrides };
  }
  if (scheduleId === CUSTOM_HOURS && !customHours) throw new BookingError("Set this link’s custom hours.");
  const location = LOCATIONS.includes(raw.location as LocationKind) ? (raw.location as LocationKind) : "meet";
  const duration = int(raw.duration, 5, 720, 30);
  const questions = (Array.isArray(raw.questions) ? raw.questions : [])
    .map((q: Record<string, unknown>): Question => ({
      id: clean(q?.id, 64) || newId("q"),
      label: clean(q?.label, 200),
      type: QUESTION_TYPES.includes(q?.type as QuestionType) ? (q.type as QuestionType) : "text",
      required: Boolean(q?.required),
      options: Array.isArray(q?.options) ? (q.options as unknown[]).map((o) => clean(o, 200)).filter(Boolean).slice(0, 30) : undefined,
    }))
    .filter((q) => q.label)
    .slice(0, 20);
  return {
    id,
    slug,
    title: clean(raw.title, 120) || slug,
    description: clean(raw.description, 4000) || undefined,
    duration,
    interval: optInt(raw.interval, 5, 720),
    scheduleId,
    ...(customHours ? { customHours } : {}),
    hidden: Boolean(raw.hidden),
    active: raw.active === undefined ? true : Boolean(raw.active),
    location,
    locationValue: clean(raw.locationValue, 500) || undefined,
    minNoticeMinutes: int(raw.minNoticeMinutes, 0, 60 * 24 * 60, 0),
    windowDays: int(raw.windowDays, 1, 365, 30),
    bufferBefore: int(raw.bufferBefore, 0, 240, 0),
    bufferAfter: int(raw.bufferAfter, 0, 240, 0),
    dayCap: optInt(raw.dayCap, 1, 100),
    weekCap: optInt(raw.weekCap, 1, 500),
    maxActivePerBooker: optInt(raw.maxActivePerBooker, 1, 50),
    requiresConfirmation: Boolean(raw.requiresConfirmation),
    allowGuests: Boolean(raw.allowGuests),
    maxGuests: int(raw.maxGuests, 0, 20, 3),
    questions,
  };
}

export function sanitizeOoo(raw: Record<string, unknown>): OutOfOffice {
  const start = clean(raw.start, 10);
  const end = clean(raw.end, 10) || start;
  if (!DATE.test(start) || !DATE.test(end) || end < start) throw new BookingError("Pick a start and end date.");
  return { id: clean(raw.id, 64) || newId("ooo"), start, end, note: clean(raw.note, 300) || undefined };
}

export function sanitizeSettings(raw: Record<string, unknown>): Settings {
  const list = (v: unknown) =>
    (Array.isArray(v) ? v : String(v ?? "").split(/[\n,]/)).map((s) => clean(s, 200)).filter(Boolean);
  const email = clean(raw.hostEmail, 254);
  if (email && !EMAIL.test(email)) throw new BookingError("Host email isn't valid.");
  const busy = list(raw.busyCalendarIds);
  return {
    hostName: clean(raw.hostName, 120) || DEFAULT_SETTINGS.hostName,
    hostEmail: email,
    pageTitle: clean(raw.pageTitle, 120) || DEFAULT_SETTINGS.pageTitle,
    busyCalendarIds: busy.length ? busy : ["primary"],
    targetCalendarId: clean(raw.targetCalendarId, 200) || "primary",
    busyCacheSeconds: int(raw.busyCacheSeconds, 10, 3600, DEFAULT_SETTINGS.busyCacheSeconds),
  };
}

/** The site's origin for links in emails: MEET_BASE_URL, else the request's. */
export function baseUrl(request: Request) {
  if (process.env.MEET_BASE_URL) return process.env.MEET_BASE_URL.replace(/\/$/, "");
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}
