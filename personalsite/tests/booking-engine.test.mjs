import test from "node:test";
import assert from "node:assert/strict";
import { computeSlots, zonedToUtc, dateInZone, weekStart, activeBookingsFor, buildIcs } from "../src/lib/booking/engine.ts";

const TZ = "America/New_York";
const nine = [{ start: "09:00", end: "12:00" }];
const schedule = {
  id: "s", name: "S", timeZone: TZ,
  weekly: { 0: [], 1: nine, 2: nine, 3: nine, 4: nine, 5: nine, 6: [] },
  overrides: [],
};
const et = {
  id: "et", slug: "chat", title: "Chat", duration: 30, scheduleId: "s", hidden: false, active: true, location: "meet",
  minNoticeMinutes: 0, windowDays: 365, bufferBefore: 0, bufferAfter: 0, requiresConfirmation: false,
  allowGuests: false, maxGuests: 0, questions: [],
};
// Monday 2027-03-01 to Sunday 2027-03-07, viewed from far in the past.
const NOW = Date.parse("2027-02-01T00:00:00Z");
const from = Date.parse("2027-03-01T00:00:00Z");
const to = Date.parse("2027-03-08T05:00:00Z");
const base = { eventType: et, schedules: [schedule], outOfOffice: [], busy: [], bookings: [], now: NOW, from, to };
const iso = (ms) => new Date(ms).toISOString();
const booking = (start, extra = {}) => ({
  id: "b" + start, eventTypeId: "et", title: "Chat", start, end: iso(Date.parse(start) + 30 * 60000),
  bufferBefore: 0, bufferAfter: 0, timeZone: TZ, name: "A", email: "a@x.com", guests: [], answers: {},
  status: "confirmed", manageToken: "t", createdAt: start, updatedAt: start, ...extra,
});

test("time zone conversion handles both sides of a DST change", () => {
  assert.equal(iso(zonedToUtc("2027-03-01", 9 * 60, TZ)), "2027-03-01T14:00:00.000Z");
  assert.equal(iso(zonedToUtc("2027-03-15", 9 * 60, TZ)), "2027-03-15T13:00:00.000Z");
  assert.equal(dateInZone(Date.parse("2027-03-02T03:00:00Z"), TZ), "2027-03-01");
  assert.equal(weekStart("2027-03-07"), "2027-03-01");
});

test("weekly hours produce slots on working days only", () => {
  const slots = computeSlots(base);
  assert.equal(slots.length, 5 * 6);
  assert.equal(iso(slots[0]), "2027-03-01T14:00:00.000Z");
  assert.equal(iso(slots.at(-1)), "2027-03-05T16:30:00.000Z");
});

test("interval separate from duration", () => {
  const slots = computeSlots({ ...base, eventType: { ...et, interval: 15 } });
  assert.equal(slots.length, 5 * 11);
});

test("overrides, out of office and busy time remove slots", () => {
  const s = { ...schedule, overrides: [{ date: "2027-03-02", ranges: [] }, { date: "2027-03-06", ranges: [{ start: "10:00", end: "11:00" }] }] };
  const slots = computeSlots({
    ...base, schedules: [s],
    outOfOffice: [{ id: "o", start: "2027-03-03", end: "2027-03-04" }],
    busy: [{ start: Date.parse("2027-03-01T14:00:00Z"), end: Date.parse("2027-03-01T15:00:00Z") }],
  });
  const days = slots.map((x) => dateInZone(x, TZ));
  assert.equal(days.filter((d) => d === "2027-03-01").length, 4);
  assert.ok(!days.includes("2027-03-02") && !days.includes("2027-03-03") && !days.includes("2027-03-04"));
  assert.equal(days.filter((d) => d === "2027-03-06").length, 2);
});

test("buffers keep a gap around existing bookings", () => {
  const slots = computeSlots({
    ...base, eventType: { ...et, bufferAfter: 15 },
    bookings: [booking("2027-03-01T15:00:00.000Z")],
  });
  const monday = slots.filter((x) => dateInZone(x, TZ) === "2027-03-01").map(iso);
  // 9:30 would end at 10:00 + 15 min buffer, overlapping the 10:00 booking.
  assert.ok(!monday.includes("2027-03-01T14:30:00.000Z"));
  assert.ok(!monday.includes("2027-03-01T15:00:00.000Z"));
  assert.ok(monday.includes("2027-03-01T15:30:00.000Z"));
});

test("day and week caps close days once reached; cancelled bookings don't count", () => {
  const bookings = [booking("2027-03-01T14:00:00.000Z"), booking("2027-03-02T14:00:00.000Z"), booking("2027-03-03T14:00:00.000Z", { status: "cancelled" })];
  const dayCapped = computeSlots({ ...base, eventType: { ...et, dayCap: 1 }, bookings });
  const days = new Set(dayCapped.map((x) => dateInZone(x, TZ)));
  assert.deepEqual([...days], ["2027-03-03", "2027-03-04", "2027-03-05"]);
  assert.equal(computeSlots({ ...base, eventType: { ...et, weekCap: 2 }, bookings }).length, 0);
});

test("minimum notice, booking window and the rescheduled booking itself", () => {
  const now = Date.parse("2027-03-01T14:10:00Z");
  const slots = computeSlots({ ...base, now, eventType: { ...et, minNoticeMinutes: 60, windowDays: 1 } });
  assert.equal(iso(slots[0]), "2027-03-01T15:30:00.000Z");
  assert.ok(slots.every((s) => s <= now + 86400000));
  const b = booking("2027-03-01T14:00:00.000Z");
  assert.ok(computeSlots({ ...base, bookings: [b], ignoreBookingId: b.id }).includes(Date.parse(b.start)));
});

test("active bookings per booker ignore past and closed bookings", () => {
  const now = Date.parse("2027-03-01T00:00:00Z");
  const list = [booking("2027-03-02T14:00:00.000Z", { email: "A@x.com" }), booking("2027-02-01T14:00:00.000Z"), booking("2027-03-03T14:00:00.000Z", { status: "cancelled" })];
  assert.equal(activeBookingsFor(list, "et", "a@x.com", now).length, 1);
});

test("ics escapes text", () => {
  const ics = buildIcs({ uid: "x", title: "Hi, there; you", start: 0, end: 60000 });
  assert.ok(ics.includes(String.raw`SUMMARY:Hi\, there\; you`));
});

// "CA" hours cover Tue–Wed in Los Angeles, 13:00–14:00 local; New York 9–12 is the base.
const one = [{ start: "13:00", end: "14:00" }];
const ca = {
  id: "ca", name: "CA", timeZone: "America/Los_Angeles",
  weekly: { 0: one, 1: one, 2: one, 3: one, 4: one, 5: one, 6: one },
  overrides: [], dates: [{ start: "2027-03-02", end: "2027-03-03" }],
};

test("a link on active hours follows whichever hours are in effect", () => {
  const slots = computeSlots({ ...base, eventType: { ...et, scheduleId: "active" }, schedules: [schedule, ca] }).map(iso);
  // Mon, Thu, Fri: New York 9–12 (6 each). Tue, Wed: LA 13:00–14:00 (2 each).
  assert.equal(slots.length, 3 * 6 + 2 * 2);
  assert.ok(slots.includes("2027-03-02T21:00:00.000Z"));
  assert.ok(!slots.includes("2027-03-02T14:00:00.000Z"));
});

test("a link on one set of hours is open only while they are in effect", () => {
  const home = computeSlots({ ...base, schedules: [schedule, ca] });
  assert.equal(home.length, 3 * 6);
  const away = computeSlots({ ...base, eventType: { ...et, scheduleId: "ca" }, schedules: [schedule, ca] });
  assert.equal(away.length, 2 * 2);
});

test("a link on custom hours follows its own hours every day", () => {
  const customHours = { timeZone: TZ, weekly: { 0: [], 1: one, 2: one, 3: one, 4: one, 5: one, 6: [] }, overrides: [{ date: "2027-03-05", ranges: [] }] };
  const slots = computeSlots({ ...base, eventType: { ...et, scheduleId: "custom", customHours }, schedules: [schedule, ca] }).map(iso);
  // Mon–Thu 13:00–14:00 New York, even on the CA days; Friday is off.
  assert.equal(slots.length, 4 * 2);
  assert.ok(slots.includes("2027-03-02T18:00:00.000Z"));
  assert.equal(computeSlots({ ...base, eventType: { ...et, scheduleId: "custom" } }).length, 0);
});
