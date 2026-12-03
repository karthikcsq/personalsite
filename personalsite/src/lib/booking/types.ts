// Shapes shared by the booking engine, the store, the API and the UI.
// Times are ISO strings in UTC; dates are "YYYY-MM-DD" in the schedule's zone.

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday

/** A span of wall-clock time inside one day, "HH:MM" to "HH:MM". */
export type TimeRange = { start: string; end: string };

export type DateOverride = {
  date: string;
  /** Empty means unavailable all day. */
  ranges: TimeRange[];
};

/** Whole days, inclusive, "YYYY-MM-DD". */
export type DateSpan = { start: string; end: string };

/**
 * Named working hours ("Purdue", "California"). With `dates`, they are in effect
 * only on those days; undated hours are the base, in effect on every other day.
 * A link picks one set (open only while it is in effect), ACTIVE_HOURS, or
 * CUSTOM_HOURS (its own hours, in effect every day).
 */
export type Schedule = {
  id: string;
  name: string;
  timeZone: string;
  weekly: Record<Weekday, TimeRange[]>;
  overrides: DateOverride[];
  dates?: DateSpan[];
};

/** Blocks every link for whole days, inclusive. */
export type OutOfOffice = {
  id: string;
  start: string;
  end: string;
  note?: string;
};

export type QuestionType = "text" | "textarea" | "select" | "checkbox" | "phone";

export type Question = {
  id: string;
  label: string;
  type: QuestionType;
  required: boolean;
  /** For "select". */
  options?: string[];
};

export type LocationKind = "meet" | "phone" | "in_person" | "link";

/** A link's scheduleId meaning "whichever hours are in effect that day". */
export const ACTIVE_HOURS = "active";
/** A link's scheduleId meaning "its own customHours, every day". */
export const CUSTOM_HOURS = "custom";

/** Weekly hours without a name or dates: a link's own custom hours. */
export type Hours = Pick<Schedule, "timeZone" | "weekly" | "overrides">;

/** One bookable link: /meet/<slug>. */
export type EventType = {
  id: string;
  slug: string;
  title: string;
  description?: string;
  /** Minutes. */
  duration: number;
  /** Minutes between possible start times. Defaults to the duration. */
  interval?: number;
  scheduleId: string;
  /** The link's own hours, used when scheduleId is CUSTOM_HOURS. */
  customHours?: Hours;
  /** Not listed on /meet but bookable from its link. */
  hidden: boolean;
  /** Switched off: the link shows nothing bookable. */
  active: boolean;
  location: LocationKind;
  /** Phone number, address or URL, depending on the location. */
  locationValue?: string;
  minNoticeMinutes: number;
  /** How far ahead people can book, in days. */
  windowDays: number;
  bufferBefore: number;
  bufferAfter: number;
  /** Most bookings of this link on one day / in one week (Mon–Sun). */
  dayCap?: number;
  weekCap?: number;
  /** Most upcoming bookings one email address can hold on this link. */
  maxActivePerBooker?: number;
  requiresConfirmation: boolean;
  allowGuests: boolean;
  maxGuests: number;
  questions: Question[];
};

export type BookingStatus = "confirmed" | "pending" | "cancelled" | "declined" | "reschedule_requested";

export type Booking = {
  id: string;
  eventTypeId: string;
  title: string;
  start: string;
  end: string;
  bufferBefore: number;
  bufferAfter: number;
  /** The booker's zone, for their emails. */
  timeZone: string;
  name: string;
  email: string;
  guests: string[];
  answers: Record<string, string>;
  notes?: string;
  status: BookingStatus;
  /** Secret part of the attendee's manage link. */
  manageToken: string;
  googleEventId?: string;
  meetUrl?: string;
  location?: string;
  cancelReason?: string;
  /** What the host wrote when asking for a new time. */
  rescheduleMessage?: string;
  createdAt: string;
  updatedAt: string;
};

export type Settings = {
  hostName: string;
  hostEmail: string;
  /** Heading on /meet. */
  pageTitle: string;
  /** Google calendars whose busy times block slots. */
  busyCalendarIds: string[];
  /** Calendar new bookings are written to. */
  targetCalendarId: string;
  /** Seconds Google busy times stay cached. */
  busyCacheSeconds: number;
};

/** A busy interval in UTC milliseconds. */
export type Interval = { start: number; end: number };
