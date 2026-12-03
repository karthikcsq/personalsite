"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ACTIVE_HOURS, CUSTOM_HOURS, type Booking, type DateSpan, type EventType, type Hours, type OutOfOffice, type Question, type QuestionType, type Schedule, type Settings, type TimeRange, type Weekday } from "@/lib/booking/types";
import { formatRange } from "./Booker";
import { QuestionInput } from "./QuestionInput";
import styles from "../admin.module.css";
import meet from "../meet.module.css";

type AdminState = {
  settings: Settings;
  schedules: Schedule[];
  eventTypes: EventType[];
  outOfOffice: OutOfOffice[];
  bookings: Booking[];
  status: {
    store: "postgres" | "file";
    google: { configured: boolean; connected: boolean };
    calendars: { id: string; summary: string; primary?: boolean }[];
    email: "smtp" | "resend" | null;
  };
};

type Post = (op: string, payload?: Record<string, unknown>) => Promise<Record<string, unknown>>;

const TABS = ["Bookings", "Links", "Hours", "Away", "Settings"] as const;
type Tab = (typeof TABS)[number];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ZONES: string[] = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
const noop = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const tempId = (p: string) => `${p}_new_${Math.random().toString(36).slice(2, 8)}`;
const isNew = (id: string) => id.includes("_new_");

export default function Dashboard({ googleResult }: { googleResult?: string }) {
  const [data, setData] = useState<AdminState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("Bookings");
  const [flash, setFlash] = useState<string | null>(() =>
    googleResult === "connected"
      ? "Google Calendar connected."
      : googleResult === "failed"
        ? "Couldn't connect Google. Check the server log."
        : googleResult === "denied"
          ? "Google access was denied."
          : null,
  );

  const load = useCallback(async () => {
    const r = await fetch("/api/meet/admin", { cache: "no-store" });
    if (r.status === 401) {
      window.location.reload();
      return;
    }
    const json = await r.json();
    if (!r.ok) {
      setError(json.error || "Couldn't load.");
      return;
    }
    setError(null);
    setData(json);
  }, []);

  useEffect(() => {
    let live = true;
    fetch("/api/meet/admin", { cache: "no-store" })
      .then(async (r) => {
        if (!live) return;
        if (r.status === 401) return window.location.reload();
        const json = await r.json();
        if (!r.ok) setError(json.error || "Couldn't load.");
        else setData(json);
      })
      .catch(() => live && setError("Couldn't load."));
    return () => {
      live = false;
    };
  }, []);

  const post: Post = useCallback(
    async (op, payload = {}) => {
      const r = await fetch("/api/meet/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op, ...payload }),
      });
      const json = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(json.error || "Couldn't save.");
      await load();
      return json;
    },
    [load],
  );

  const pendingCount = data?.bookings.filter((b) => b.status === "pending").length ?? 0;

  async function signOut() {
    await fetch("/api/meet/admin/session", { method: "DELETE" });
    window.location.reload();
  }

  return (
    <>
      <div className={styles.top}>
        <Link className={meet.back} href="/meet">
          ← Booking page
        </Link>
        <button type="button" className={styles.act} onClick={signOut}>
          Sign out
        </button>
      </div>
      <h1 className={styles.title}>Bookings</h1>
      <div className={styles.tabs} role="tablist">
        {TABS.map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={styles.tab} onClick={() => setTab(t)}>
            {t}
            {t === "Bookings" && pendingCount ? <span className={styles.badge}>{pendingCount}</span> : null}
          </button>
        ))}
      </div>
      {flash ? (
        <p className={styles.flash} onClick={() => setFlash(null)}>
          {flash}
        </p>
      ) : null}
      {error ? <p className={meet.error}>{error}</p> : null}
      {!data ? (
        <p className={meet.note}>Loading…</p>
      ) : (
        <div className={styles.panel}>
          {tab === "Bookings" && <BookingsPanel data={data} post={post} />}
          {tab === "Links" && <LinksPanel data={data} post={post} />}
          {tab === "Hours" && <HoursPanel data={data} post={post} />}
          {tab === "Away" && <AwayPanel data={data} post={post} />}
          {tab === "Settings" && <SettingsPanel data={data} post={post} />}
        </div>
      )}
    </>
  );
}

// ── Bookings ──────────────────────────────────────────────────────────────

type Filter = "upcoming" | "pending" | "past" | "closed";

function BookingsPanel({ data, post }: { data: AdminState; post: Post }) {
  const tz = useSyncExternalStore(noop, browserZone, () => "UTC");
  const [filter, setFilter] = useState<Filter>(() => (data.bookings.some((b) => b.status === "pending") ? "pending" : "upcoming"));
  const [now] = useState(() => Date.now());
  const lists = useMemo(() => {
    const open = (b: Booking) => b.status === "confirmed" || b.status === "pending" || b.status === "reschedule_requested";
    const byStart = (a: Booking, b: Booking) => a.start.localeCompare(b.start);
    return {
      upcoming: data.bookings.filter((b) => open(b) && Date.parse(b.end) >= now).sort(byStart),
      pending: data.bookings.filter((b) => b.status === "pending" && Date.parse(b.end) >= now).sort(byStart),
      past: data.bookings.filter((b) => open(b) && Date.parse(b.end) < now).sort((a, b) => byStart(b, a)),
      closed: data.bookings.filter((b) => !open(b)).sort(byStart),
    };
  }, [data.bookings, now]);
  const labels: Record<Filter, string> = { upcoming: "Upcoming", pending: "Needs approval", past: "Past", closed: "Cancelled" };
  const list = lists[filter];
  return (
    <>
      <div className={styles.toolbar}>
        {(Object.keys(labels) as Filter[]).map((f) => (
          <button key={f} type="button" className={styles.filter} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {labels[f]} ({lists[f].length})
          </button>
        ))}
      </div>
      {list.length ? (
        <ul className={styles.list}>
          {list.map((b) => (
            <BookingRow key={b.id} b={b} et={data.eventTypes.find((e) => e.id === b.eventTypeId)} tz={tz} now={now} post={post} />
          ))}
        </ul>
      ) : (
        <p className={meet.note}>Nothing here.</p>
      )}
    </>
  );
}

const STATUS_LABEL: Record<Booking["status"], string> = {
  confirmed: "Confirmed",
  pending: "Needs approval",
  cancelled: "Cancelled",
  declined: "Declined",
  reschedule_requested: "New time requested",
};

function BookingRow({ b, et, tz, now, post }: { b: Booking; et?: EventType; tz: string; now: number; post: Post }) {
  const [composing, setComposing] = useState<null | "decline" | "cancel" | "request_reschedule">(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = b.status === "confirmed" || b.status === "pending" || b.status === "reschedule_requested";
  const future = Date.parse(b.end) > now;

  async function run(action: "approve" | "decline" | "cancel" | "request_reschedule") {
    setBusy(true);
    setError(null);
    try {
      await post("booking", { id: b.id, action, message });
      setComposing(null);
      setMessage("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const statusCls = b.status === "pending" ? styles.statusPending : b.status === "reschedule_requested" ? styles.statusReschedule : "";
  const composeLabel = { decline: "Decline", cancel: "Cancel booking", request_reschedule: "Ask for a new time" };

  return (
    <li className={styles.row}>
      <div className={styles.rowHead}>
        <span className={styles.rowTitle}>{formatRange(b.start, b.end, tz, true)}</span>
        {b.status !== "confirmed" ? <span className={`${styles.status} ${statusCls}`}>{STATUS_LABEL[b.status]}</span> : null}
      </div>
      <div className={styles.rowMeta}>
        {b.name} · <a href={`mailto:${b.email}`}>{b.email}</a>
        {b.guests.length ? ` + ${b.guests.join(", ")}` : ""}
      </div>
      {(et?.questions.some((q) => b.answers[q.id]) || b.notes || b.cancelReason || b.rescheduleMessage) && (
        <dl className={styles.details}>
          {et?.questions.map((q) =>
            b.answers[q.id] ? (
              <span key={q.id}>
                <dt>{q.label}</dt>
                <dd>{b.answers[q.id]}</dd>
              </span>
            ) : null,
          )}
          {b.notes ? <dd>{b.notes}</dd> : null}
          {b.cancelReason ? (
            <>
              <dt>Reason</dt>
              <dd>{b.cancelReason}</dd>
            </>
          ) : null}
          {b.rescheduleMessage ? (
            <>
              <dt>You asked</dt>
              <dd>{b.rescheduleMessage}</dd>
            </>
          ) : null}
        </dl>
      )}
      {open && future && !composing ? (
        <div className={styles.rowActions}>
          {b.meetUrl && b.status === "confirmed" ? (
            <a className={`${styles.act} ${styles.actStrong}`} href={b.meetUrl} target="_blank" rel="noreferrer">
              Join
            </a>
          ) : null}
          {b.status === "pending" ? (
            <>
              <button type="button" className={`${styles.act} ${styles.actStrong}`} disabled={busy} onClick={() => run("approve")}>
                Approve
              </button>
              <button type="button" className={styles.act} onClick={() => setComposing("decline")}>
                Decline
              </button>
            </>
          ) : null}
          {b.status !== "reschedule_requested" ? (
            <button type="button" className={styles.act} onClick={() => setComposing("request_reschedule")}>
              Ask for a new time
            </button>
          ) : null}
          <button type="button" className={styles.act} onClick={() => setComposing("cancel")}>
            Cancel
          </button>
        </div>
      ) : null}
      {composing ? (
        <div className={styles.composer}>
          <textarea
            className={styles.textarea}
            placeholder={composing === "request_reschedule" ? "Message to them (optional)" : "Reason (optional)"}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <div className={styles.rowActions}>
            <button type="button" className={`${styles.act} ${styles.actStrong}`} disabled={busy} onClick={() => run(composing)}>
              {busy ? "Sending…" : composeLabel[composing]}
            </button>
            <button type="button" className={styles.act} onClick={() => setComposing(null)}>
              Never mind
            </button>
          </div>
        </div>
      ) : null}
      {error ? <p className={meet.error}>{error}</p> : null}
    </li>
  );
}

// ── Small fields ──────────────────────────────────────────────────────────

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      {children}
      {hint ? <span className={styles.hint}>{hint}</span> : null}
    </label>
  );
}

function Num({ label, hint, value, onChange, optional }: { label: string; hint?: string; value: number | undefined; onChange: (n: number | undefined) => void; optional?: boolean }) {
  return (
    <Field label={label} hint={hint}>
      <input
        className={styles.input}
        type="number"
        min={0}
        step="any"
        placeholder={optional ? "No limit" : undefined}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))}
      />
    </Field>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={meet.check}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/**
 * Saves `value` on its own a moment after it stops changing. Saves never
 * overlap: an edit made mid-save is picked up by one more save right after.
 * Pending edits are flushed when the editor unmounts (switching tabs or items).
 */
type AutosaveRefs = {
  saved: { current: string };
  latest: { current: string };
  save: { current: () => Promise<void> };
  running: { current: boolean };
  again: { current: boolean };
  report: { current: (state: "saving" | "saved" | "error", error?: string) => void };
};

async function runAutosave(r: AutosaveRefs): Promise<void> {
  if (r.running.current) {
    r.again.current = true;
    return;
  }
  r.running.current = true;
  const snapshot = r.latest.current;
  r.report.current("saving");
  try {
    await r.save.current();
    r.saved.current = snapshot;
    r.report.current("saved");
  } catch (e) {
    r.report.current("error", (e as Error).message);
  } finally {
    r.running.current = false;
    if (r.again.current) {
      r.again.current = false;
      if (r.latest.current !== r.saved.current) void runAutosave(r);
    }
  }
}

function useAutosave(value: unknown, save: () => Promise<void>, enabled: boolean) {
  const json = JSON.stringify(value);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const refs = useRef<AutosaveRefs | null>(null);
  refs.current ??= {
    saved: { current: json },
    latest: { current: json },
    save: { current: save },
    running: { current: false },
    again: { current: false },
    report: { current: () => {} },
  };

  useEffect(() => {
    const r = refs.current!;
    r.save.current = save;
    r.latest.current = json;
  });

  useEffect(() => {
    const r = refs.current!;
    r.report.current = (st, err) => {
      setState(st);
      setError(err ?? null);
    };
    return () => {
      r.report.current = () => {};
      // Flush edits that hadn't saved yet (switching tabs or items).
      if (enabled && r.latest.current !== r.saved.current) void r.save.current().catch(() => {});
    };
  }, [enabled]);

  useEffect(() => {
    const r = refs.current!;
    if (!enabled || json === r.saved.current) return;
    const t = setTimeout(() => void runAutosave(r), 800);
    return () => clearTimeout(t);
  }, [json, enabled]);

  return { state, error };
}

function SaveBar({
  value, fresh = false, onSave, onDelete, deleteLabel = "Delete",
}: {
  /** What gets saved; a change to it triggers an autosave. */
  value: unknown;
  /** Not created yet: show a Create button instead of saving every keystroke. */
  fresh?: boolean;
  onSave: () => Promise<void>;
  onDelete?: () => Promise<void>;
  deleteLabel?: string;
}) {
  const auto = useAutosave(value, onSave, !fresh);
  const [manual, setManual] = useState<"idle" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);
  async function wrap(fn: () => Promise<void>) {
    setManual("saving");
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setManual("idle");
    }
  }
  const shownError = error ?? (auto.state === "error" ? auto.error : null);
  return (
    <div className={meet.actions}>
      {fresh ? (
        <button type="button" className={meet.primary} disabled={manual === "saving"} onClick={() => wrap(onSave)}>
          {manual === "saving" ? "Creating…" : "Create"}
        </button>
      ) : (
        <span className={meet.note} aria-live="polite">
          {auto.state === "saving" ? "Saving…" : auto.state === "saved" ? "Saved" : auto.state === "error" ? "Not saved" : "Changes save automatically"}
        </span>
      )}
      {onDelete ? (
        <button
          type="button"
          className={meet.secondary}
          onClick={() => {
            if (window.confirm("Delete this?")) wrap(onDelete);
          }}
        >
          {deleteLabel}
        </button>
      ) : null}
      {shownError ? <p className={meet.error}>{shownError}</p> : null}
    </div>
  );
}

// ── Links (event types) ───────────────────────────────────────────────────

function blankEventType(scheduleId: string): EventType {
  return {
    id: tempId("et"),
    slug: "",
    title: "",
    duration: 30,
    scheduleId,
    hidden: false,
    active: true,
    location: "meet",
    minNoticeMinutes: 12 * 60,
    windowDays: 30,
    bufferBefore: 0,
    bufferAfter: 0,
    requiresConfirmation: false,
    allowGuests: true,
    maxGuests: 3,
    questions: [],
  };
}

function LinksPanel({ data, post }: { data: AdminState; post: Post }) {
  const [selected, setSelected] = useState<string | null>(data.eventTypes[0]?.id ?? null);
  const [draftNew, setDraftNew] = useState<EventType | null>(null);
  const current = draftNew ?? data.eventTypes.find((e) => e.id === selected) ?? null;
  return (
    <div className={styles.split}>
      <div>
        <ul className={styles.side}>
          {data.eventTypes.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className={styles.sideBtn}
                aria-current={!draftNew && selected === e.id}
                onClick={() => {
                  setDraftNew(null);
                  setSelected(e.id);
                }}
              >
                {e.title}
                <small>
                  /meet/{e.slug}
                  {!e.active ? " · off" : e.hidden ? " · hidden" : ""}
                </small>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className={styles.addBtn} onClick={() => setDraftNew(blankEventType(data.schedules[0]?.id ?? "default"))}>
          + New link
        </button>
      </div>
      {current ? (
        <EventTypeEditor
          key={current.id}
          initial={current}
          data={data}
          post={post}
          onSaved={(id) => {
            setDraftNew(null);
            setSelected(id);
          }}
          onDeleted={() => {
            setDraftNew(null);
            setSelected(data.eventTypes.find((e) => e.id !== current.id)?.id ?? null);
          }}
        />
      ) : (
        <p className={meet.note}>No links yet.</p>
      )}
    </div>
  );
}

function EventTypeEditor({
  initial, data, post, onSaved, onDeleted,
}: {
  initial: EventType;
  data: AdminState;
  post: Post;
  onSaved: (id: string) => void;
  onDeleted: () => void;
}) {
  const [et, setEt] = useState<EventType>(initial);
  const set = <K extends keyof EventType>(k: K, v: EventType[K]) => setEt((x) => ({ ...x, [k]: v }));
  const fresh = isNew(et.id);
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  /** Switching to custom hours starts from the hours the link had. */
  function pickHours(id: string) {
    setEt((x) => {
      if (id !== CUSTOM_HOURS || x.customHours) return { ...x, scheduleId: id };
      const from = data.schedules.find((s) => s.id === x.scheduleId) ?? data.schedules.find((s) => !s.dates?.length) ?? data.schedules[0];
      const day: TimeRange[] = [{ start: "09:00", end: "17:00" }];
      const customHours: Hours = from
        ? { timeZone: from.timeZone, weekly: from.weekly, overrides: [] }
        : { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, weekly: { 0: [], 1: day, 2: day, 3: day, 4: day, 5: day, 6: [] }, overrides: [] };
      return { ...x, scheduleId: id, customHours };
    });
  }

  function setQuestion(i: number, patch: Partial<Question>) {
    setEt((x) => ({ ...x, questions: x.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) }));
  }

  async function save() {
    const payload = { ...et, id: fresh ? "" : et.id };
    const res = await post("saveEventType", { data: payload });
    const saved = res.eventType as EventType;
    onSaved(saved.id);
  }

  return (
    <div className={styles.editor}>
      {!fresh ? <span className={styles.copy}>{`${origin}/meet/${initial.slug}`}</span> : null}
      <div className={styles.group}>
        <div className={styles.cols}>
          <Field label="Title">
            <input className={styles.input} value={et.title} onChange={(e) => set("title", e.target.value)} />
          </Field>
          <Field label="Link" hint="Lowercase letters, numbers, dashes">
            <input className={styles.input} value={et.slug} onChange={(e) => set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} />
          </Field>
        </div>
        <Field label="Description">
          <textarea className={styles.textarea} value={et.description ?? ""} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <div className={styles.cols}>
          <Check label="Taking bookings" checked={et.active} onChange={(v) => set("active", v)} />
          <Check label="Hidden from /meet" checked={et.hidden} onChange={(v) => set("hidden", v)} />
          <Check label="I approve each booking" checked={et.requiresConfirmation} onChange={(v) => set("requiresConfirmation", v)} />
        </div>
      </div>

      <div className={styles.group}>
        <h3 className={styles.groupTitle}>Time</h3>
        <div className={styles.cols}>
          <Num label="Length (minutes)" value={et.duration} onChange={(n) => set("duration", n ?? 30)} />
          <Num label="Start every (minutes)" hint="Blank = the length" value={et.interval} optional onChange={(n) => set("interval", n || undefined)} />
          <Field label="Working hours">
            <select className={styles.select} value={et.scheduleId} onChange={(e) => pickHours(e.target.value)}>
              <option value={ACTIVE_HOURS}>Active hours</option>
              {data.schedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value={CUSTOM_HOURS}>Custom hours</option>
            </select>
          </Field>
          <Num label="Minimum notice (hours)" value={et.minNoticeMinutes / 60} onChange={(n) => set("minNoticeMinutes", Math.round((n ?? 0) * 60))} />
          <Num label="Bookable up to (days ahead)" value={et.windowDays} onChange={(n) => set("windowDays", n ?? 30)} />
          <Num label="Buffer before (minutes)" value={et.bufferBefore} onChange={(n) => set("bufferBefore", n ?? 0)} />
          <Num label="Buffer after (minutes)" value={et.bufferAfter} onChange={(n) => set("bufferAfter", n ?? 0)} />
        </div>
      </div>

      {et.scheduleId === CUSTOM_HOURS && et.customHours ? (
        <div className={styles.group}>
          <h3 className={styles.groupTitle}>Custom hours</h3>
          <p className={styles.hint}>Only this link uses these, every day. Time away still closes it.</p>
          <div className={styles.cols}>
            <Field label="Time zone">
              <select className={styles.select} value={et.customHours.timeZone} onChange={(e) => set("customHours", { ...et.customHours!, timeZone: e.target.value })}>
                {(ZONES.includes(et.customHours.timeZone) ? ZONES : [et.customHours.timeZone, ...ZONES]).map((z) => (
                  <option key={z} value={z}>
                    {z.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <HoursFields value={et.customHours} onChange={(h) => set("customHours", h)} />
        </div>
      ) : null}

      <div className={styles.group}>
        <h3 className={styles.groupTitle}>Limits</h3>
        <div className={styles.cols}>
          <Num label="Most per day" optional value={et.dayCap} onChange={(n) => set("dayCap", n || undefined)} />
          <Num label="Most per week" optional value={et.weekCap} onChange={(n) => set("weekCap", n || undefined)} />
          <Num label="Upcoming per person" hint="Bookings one email can hold" optional value={et.maxActivePerBooker} onChange={(n) => set("maxActivePerBooker", n || undefined)} />
        </div>
      </div>

      <div className={styles.group}>
        <h3 className={styles.groupTitle}>Where</h3>
        <div className={styles.cols}>
          <Field label="Location">
            <select className={styles.select} value={et.location} onChange={(e) => set("location", e.target.value as EventType["location"])}>
              <option value="meet">Video call</option>
              <option value="phone">Phone</option>
              <option value="in_person">In person</option>
              <option value="link">Other link</option>
            </select>
          </Field>
          {et.location !== "meet" ? (
            <Field label={et.location === "phone" ? "Number" : et.location === "in_person" ? "Address" : "URL"} hint={et.location === "in_person" ? "Shown after booking" : undefined}>
              <input className={styles.input} value={et.locationValue ?? ""} onChange={(e) => set("locationValue", e.target.value)} />
            </Field>
          ) : null}
        </div>
      </div>

      <div className={styles.group}>
        <h3 className={styles.groupTitle}>Booking form</h3>
        <p className={styles.hint}>Name, email and notes are always asked.</p>
        <div className={styles.cols}>
          <Check label="Let them add guests" checked={et.allowGuests} onChange={(v) => set("allowGuests", v)} />
          {et.allowGuests ? <Num label="Most guests" value={et.maxGuests} onChange={(n) => set("maxGuests", n ?? 0)} /> : null}
        </div>
        <QuestionList
          questions={et.questions}
          onChange={(i, patch) => setQuestion(i, patch)}
          onMove={(from, to) => setEt((x) => ({ ...x, questions: move(x.questions, from, to) }))}
          onRemove={(i) => setEt((x) => ({ ...x, questions: x.questions.filter((_, j) => j !== i) }))}
        />
        <button
          type="button"
          className={styles.addBtn}
          onClick={() => setEt((x) => ({ ...x, questions: [...x.questions, { id: tempId("q").replace("_new_", "_"), label: "", type: "text", required: false }] }))}
        >
          + Add a question
        </button>
      </div>

      <SaveBar
        value={et}
        fresh={fresh}
        onSave={save}
        onDelete={
          fresh
            ? undefined
            : async () => {
                await post("deleteEventType", { id: et.id });
                onDeleted();
              }
        }
      />
    </div>
  );
}

function move<T>(arr: T[], from: number, to: number) {
  if (to < 0 || to >= arr.length || from === to) return arr;
  const out = [...arr];
  const [item] = out.splice(from, 1);
  out.splice(to, 0, item);
  return out;
}

// ── Question editor ───────────────────────────────────────────────────────

const QUESTION_TYPES: { value: QuestionType; label: string }[] = [
  { value: "text", label: "Short text" },
  { value: "textarea", label: "Long text" },
  { value: "select", label: "Choice" },
  { value: "checkbox", label: "Checkbox" },
  { value: "phone", label: "Phone" },
];

/** Drag by the handle; drop on any row. Arrow buttons do the same by keyboard. */
function useDragList(onMove: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const handle = (i: number) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(i));
      setDrag({ from: i, over: i });
    },
    onDragEnd: () => setDrag(null),
  });
  const target = (i: number) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!drag) return;
      e.preventDefault();
      e.stopPropagation();
      if (drag.over !== i) setDrag({ ...drag, over: i });
    },
    onDrop: (e: React.DragEvent) => {
      if (!drag) return;
      e.preventDefault();
      e.stopPropagation();
      onMove(drag.from, i);
      setDrag(null);
    },
  });
  return { drag, handle, target };
}

function QuestionList({
  questions,
  onChange,
  onMove,
  onRemove,
}: {
  questions: Question[];
  onChange: (i: number, patch: Partial<Question>) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (i: number) => void;
}) {
  const { drag, handle, target } = useDragList(onMove);
  if (!questions.length) return null;
  return (
    <ol className={styles.questions}>
      {questions.map((q, i) => (
        <li
          key={q.id}
          className={`${styles.qCard} ${drag?.from === i ? styles.dragging : ""} ${drag && drag.over === i && drag.from !== i ? (drag.from < i ? styles.dropBelow : styles.dropAbove) : ""}`}
          {...target(i)}
        >
          <QuestionCard
            q={q}
            grip={<span className={styles.grip} {...handle(i)} title="Drag to reorder" aria-hidden>⠿</span>}
            onChange={(patch) => onChange(i, patch)}
            onRemove={() => onRemove(i)}
            onNudge={(d) => onMove(i, i + d)}
          />
        </li>
      ))}
    </ol>
  );
}

function QuestionCard({
  q,
  grip,
  onChange,
  onRemove,
  onNudge,
}: {
  q: Question;
  grip: React.ReactNode;
  onChange: (patch: Partial<Question>) => void;
  onRemove: () => void;
  onNudge: (d: -1 | 1) => void;
}) {
  const [sample, setSample] = useState("");
  return (
    <>
      <div className={styles.qHead}>
        {grip}
        <input
          className={styles.qLabel}
          value={q.label}
          placeholder={q.type === "checkbox" ? "Text beside the box" : "Ask something"}
          aria-label="Question"
          onChange={(e) => onChange({ label: e.target.value })}
          onKeyDown={(e) => {
            if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
              e.preventDefault();
              onNudge(e.key === "ArrowUp" ? -1 : 1);
            }
          }}
        />
        <button type="button" className={styles.remove} onClick={onRemove} aria-label="Remove question" title="Remove question">
          ×
        </button>
      </div>

      <div className={styles.qRow}>
        <span className={styles.types} role="group" aria-label="Answer type">
          {QUESTION_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              className={styles.type}
              aria-pressed={q.type === t.value}
              onClick={() => onChange(t.value === "select" && !(q.options ?? []).some(Boolean) ? { type: t.value, options: [""] } : { type: t.value })}
            >
              {t.label}
            </button>
          ))}
        </span>
        <label className={styles.req}>
          <input type="checkbox" checked={q.required} onChange={(e) => onChange({ required: e.target.checked })} />
          Required
        </label>
      </div>

      {q.type === "select" ? <ChoicesEditor options={q.options ?? []} onChange={(options) => onChange({ options })} /> : null}

      <div className={styles.qPreview}>
        <span className={styles.qPreviewTag}>Preview</span>
        <QuestionInput q={{ ...q, label: q.label || (q.type === "checkbox" ? "Text beside the box" : "Ask something") }} value={sample} onChange={setSample} />
      </div>
    </>
  );
}

function ChoicesEditor({ options, onChange }: { options: string[]; onChange: (o: string[]) => void }) {
  const list = options.length ? options : [""];
  const box = useRef<HTMLOListElement>(null);
  // Focus moves in the same commit as the change, so fast typing lands in the new field.
  const pendingFocus = useRef<number | null>(null);
  const focus = (i: number) => {
    pendingFocus.current = i;
  };
  useLayoutEffect(() => {
    if (pendingFocus.current === null) return;
    box.current?.querySelectorAll<HTMLInputElement>("input")[pendingFocus.current]?.focus();
    pendingFocus.current = null;
  });
  const { drag, handle, target } = useDragList((from, to) => onChange(move(list, from, to)));

  return (
    <div className={styles.choices}>
      <ol ref={box} className={styles.choiceList}>
        {list.map((o, i) => (
          <li
            key={i}
            className={`${styles.choice} ${drag?.from === i ? styles.dragging : ""} ${drag && drag.over === i && drag.from !== i ? (drag.from < i ? styles.dropBelow : styles.dropAbove) : ""}`}
            {...target(i)}
          >
            <span className={styles.grip} {...handle(i)} title="Drag to reorder" aria-hidden>
              ⠿
            </span>
            <input
              className={styles.choiceInput}
              value={o}
              placeholder={`Choice ${i + 1}`}
              aria-label={`Choice ${i + 1}`}
              onChange={(e) => onChange(list.map((x, j) => (j === i ? e.target.value : x)))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onChange([...list.slice(0, i + 1), "", ...list.slice(i + 1)]);
                  focus(i + 1);
                } else if (e.key === "Backspace" && o === "" && list.length > 1) {
                  e.preventDefault();
                  onChange(list.filter((_, j) => j !== i));
                  focus(Math.max(0, i - 1));
                } else if (e.altKey && e.key === "ArrowUp" && i > 0) {
                  e.preventDefault();
                  onChange(move(list, i, i - 1));
                  focus(i - 1);
                } else if (e.altKey && e.key === "ArrowDown" && i < list.length - 1) {
                  e.preventDefault();
                  onChange(move(list, i, i + 1));
                  focus(i + 1);
                }
              }}
            />
            {list.length > 1 ? (
              <button type="button" className={styles.remove} onClick={() => onChange(list.filter((_, j) => j !== i))} aria-label={`Remove choice ${i + 1}`} title="Remove">
                ×
              </button>
            ) : null}
          </li>
        ))}
      </ol>
      <button
        type="button"
        className={styles.addChoice}
        onClick={() => {
          onChange([...list, ""]);
          focus(list.length);
        }}
      >
        + Add choice
      </button>
    </div>
  );
}

// ── Working hours (schedules) ─────────────────────────────────────────────

function spanLabel(d: DateSpan) {
  const f = (x: string) => new Date(`${x}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return d.start === d.end ? f(d.start) : `${f(d.start)} – ${f(d.end)}`;
}

function blankSchedule(tz: string): Schedule {
  const day: TimeRange[] = [{ start: "09:00", end: "17:00" }];
  return { id: tempId("sch"), name: "", timeZone: tz, weekly: { 0: [], 1: day, 2: day, 3: day, 4: day, 5: day, 6: [] }, overrides: [] };
}

function HoursPanel({ data, post }: { data: AdminState; post: Post }) {
  const tz = useSyncExternalStore(noop, browserZone, () => "UTC");
  const [selected, setSelected] = useState<string | null>(data.schedules[0]?.id ?? null);
  const [draftNew, setDraftNew] = useState<Schedule | null>(null);
  const current = draftNew ?? data.schedules.find((s) => s.id === selected) ?? null;
  return (
    <div className={styles.split}>
      <div>
        <ul className={styles.side}>
          {data.schedules.map((s) => {
            const users = data.eventTypes.filter((e) => e.scheduleId === s.id || e.scheduleId === ACTIVE_HOURS);
            return (
              <li key={s.id}>
                <button
                  type="button"
                  className={styles.sideBtn}
                  aria-current={!draftNew && selected === s.id}
                  onClick={() => {
                    setDraftNew(null);
                    setSelected(s.id);
                  }}
                >
                  {s.name}
                  {s.dates?.length ? <small>{s.dates.map(spanLabel).join(", ")}</small> : null}
                  <small>{users.length ? users.map((u) => u.slug).join(", ") : "No links"}</small>
                </button>
              </li>
            );
          })}
        </ul>
        <button type="button" className={styles.addBtn} onClick={() => setDraftNew(blankSchedule(current?.timeZone ?? tz))}>
          + New working hours
        </button>
      </div>
      {current ? (
        <ScheduleEditor
          key={current.id}
          initial={current}
          post={post}
          onSaved={(id) => {
            setDraftNew(null);
            setSelected(id);
          }}
          onDeleted={() => {
            setDraftNew(null);
            setSelected(data.schedules.find((s) => s.id !== current.id)?.id ?? null);
          }}
        />
      ) : null}
    </div>
  );
}

function RangesEditor({ ranges, onChange, emptyLabel }: { ranges: TimeRange[]; onChange: (r: TimeRange[]) => void; emptyLabel: string }) {
  return (
    <div className={styles.ranges}>
      {ranges.length === 0 ? <span className={styles.hint}>{emptyLabel}</span> : null}
      {ranges.map((r, i) => (
        <div key={i} className={styles.range}>
          <input className={`${styles.input} ${styles.small}`} type="time" step={300} value={r.start} onChange={(e) => onChange(ranges.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)))} />
          –
          <input className={`${styles.input} ${styles.small}`} type="time" step={300} value={r.end} onChange={(e) => onChange(ranges.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)))} />
          <button type="button" className={styles.act} onClick={() => onChange(ranges.filter((_, j) => j !== i))} aria-label="Remove">
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        className={styles.act}
        style={{ justifySelf: "start" }}
        onClick={() => {
          const last = ranges.at(-1);
          onChange([...ranges, last ? { start: last.end, end: last.end < "22:00" ? `${String(Number(last.end.slice(0, 2)) + 1).padStart(2, "0")}${last.end.slice(2)}` : "23:59" } : { start: "09:00", end: "17:00" }]);
        }}
      >
        + Add hours
      </button>
    </div>
  );
}

/** Weekly hours and one-date exceptions, shared by working hours and a link's custom hours. */
function HoursFields({ value: v, onChange }: { value: Hours; onChange: (h: Hours) => void }) {
  const [overrideDate, setOverrideDate] = useState("");
  const setDay = (d: Weekday, r: TimeRange[]) => onChange({ ...v, weekly: { ...v.weekly, [d]: r } });
  return (
    <>
        <div className={styles.group}>
          <h3 className={styles.groupTitle}>Every week</h3>
          <div className={styles.week}>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <div key={d} className={styles.weekRow}>
                <span>{DAYS[d]}</span>
                <RangesEditor ranges={v.weekly[d as Weekday] ?? []} onChange={(r) => setDay(d as Weekday, r)} emptyLabel="Unavailable" />
              </div>
            ))}
          </div>
        </div>

        <div className={styles.group}>
          <h3 className={styles.groupTitle}>Specific dates</h3>
          <p className={styles.hint}>Different hours on one date, or the whole day off. Replaces that weekday’s hours.</p>
          {v.overrides.map((o, i) => (
            <div key={o.date} className={styles.weekRow}>
              <span>
                {o.date}
                <br />
                <button type="button" className={styles.act} onClick={() => onChange({ ...v, overrides: v.overrides.filter((_, j) => j !== i) })}>
                  Remove
                </button>
              </span>
              <RangesEditor
                ranges={o.ranges}
                emptyLabel="Unavailable all day"
                onChange={(r) => onChange({ ...v, overrides: v.overrides.map((x, j) => (j === i ? { ...x, ranges: r } : x)) })}
              />
            </div>
          ))}
          <div className={styles.range}>
            <input className={`${styles.input} ${styles.small}`} type="date" value={overrideDate} onChange={(e) => setOverrideDate(e.target.value)} />
            <button
              type="button"
              className={styles.act}
              disabled={!overrideDate || v.overrides.some((o) => o.date === overrideDate)}
              onClick={() => {
                onChange({ ...v, overrides: [...v.overrides, { date: overrideDate, ranges: [] }].sort((a, b) => a.date.localeCompare(b.date)) });
                setOverrideDate("");
              }}
            >
              + Add date
            </button>
          </div>
        </div>
    </>
  );
}

function ScheduleEditor({ initial, post, onSaved, onDeleted }: { initial: Schedule; post: Post; onSaved: (id: string) => void; onDeleted: () => void }) {
  const [s, setS] = useState<Schedule>(initial);
  const fresh = isNew(s.id);
  const setSpan = (i: number, span: DateSpan) => setS((x) => ({ ...x, dates: (x.dates ?? []).map((d, j) => (j === i ? span : d)) }));

  async function save() {
    const res = await post("saveSchedule", { data: { ...s, id: fresh ? "" : s.id } });
    onSaved((res.schedule as Schedule).id);
  }

  return (
    <div className={styles.editor}>
      <div className={styles.cols}>
        <Field label="Name">
          <input className={styles.input} value={s.name} placeholder="e.g. Default, Summer, Office hours" onChange={(e) => setS({ ...s, name: e.target.value })} />
        </Field>
        <Field label="Time zone">
          <select className={styles.select} value={s.timeZone} onChange={(e) => setS({ ...s, timeZone: e.target.value })}>
            {(ZONES.includes(s.timeZone) ? ZONES : [s.timeZone, ...ZONES]).map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className={styles.group}>
        <h3 className={styles.groupTitle}>Dates</h3>
        <p className={styles.hint}>
          In effect only on these days. Undated hours cover every other day. Links on Active hours follow whichever is in effect; links on these hours open only then.
        </p>
        {(s.dates ?? []).map((d, i) => (
          <div key={i} className={styles.range}>
            <input className={`${styles.input} ${styles.small}`} type="date" value={d.start} onChange={(e) => setSpan(i, { ...d, start: e.target.value })} />
            –
            <input className={`${styles.input} ${styles.small}`} type="date" value={d.end} min={d.start} onChange={(e) => setSpan(i, { ...d, end: e.target.value })} />
            <button type="button" className={styles.act} onClick={() => setS((x) => ({ ...x, dates: (x.dates ?? []).filter((_, j) => j !== i) }))} aria-label="Remove">
              ×
            </button>
          </div>
        ))}
        <button
          type="button"
          className={styles.act}
          style={{ justifySelf: "start" }}
          onClick={() => {
            const today = new Date().toISOString().slice(0, 10);
            setS((x) => ({ ...x, dates: [...(x.dates ?? []), { start: today, end: today }] }));
          }}
        >
          + Add dates
        </button>
      </div>

      <HoursFields value={s} onChange={(h) => setS((x) => ({ ...x, ...h }))} />

      <SaveBar
        value={s}
        fresh={fresh}
        onSave={save}
        onDelete={
          fresh
            ? undefined
            : async () => {
                await post("deleteSchedule", { id: s.id });
                onDeleted();
              }
        }
      />
    </div>
  );
}

// ── Out of office ─────────────────────────────────────────────────────────

function AwayPanel({ data, post }: { data: AdminState; post: Post }) {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const list = [...data.outOfOffice].sort((a, b) => a.start.localeCompare(b.start));

  async function add() {
    setError(null);
    try {
      await post("saveOoo", { data: { start, end: end || start, note } });
      setStart("");
      setEnd("");
      setNote("");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className={styles.editor}>
      <p className={styles.hint}>Whole days off. Every link is closed on these dates, in each link’s own time zone.</p>
      <div className={styles.cols}>
        <Field label="From">
          <input className={styles.input} type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Until (inclusive)">
          <input className={styles.input} type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
        </Field>
        <Field label="Note (only you see it)">
          <input className={styles.input} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      <div className={meet.actions}>
        <button type="button" className={meet.primary} disabled={!start} onClick={add}>
          Add
        </button>
        {error ? <p className={meet.error}>{error}</p> : null}
      </div>
      {list.length ? (
        <ul className={styles.list}>
          {list.map((o) => (
            <li key={o.id} className={styles.row}>
              <div className={styles.rowHead}>
                <span className={styles.rowTitle}>
                  {o.start === o.end ? o.start : `${o.start} → ${o.end}`}
                  {o.end < today ? " (past)" : ""}
                </span>
                <button type="button" className={styles.act} onClick={() => post("deleteOoo", { id: o.id })}>
                  Remove
                </button>
              </div>
              {o.note ? <div className={styles.rowMeta}>{o.note}</div> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// ── Settings ──────────────────────────────────────────────────────────────

function SettingsPanel({ data, post }: { data: AdminState; post: Post }) {
  const [s, setS] = useState<Settings>(data.settings);
  const { status } = data;
  const calendars = status.calendars;

  function toggleBusy(id: string, on: boolean) {
    setS((x) => ({ ...x, busyCalendarIds: on ? [...new Set([...x.busyCalendarIds, id])] : x.busyCalendarIds.filter((c) => c !== id) }));
  }

  return (
    <div className={styles.editor}>
      <div className={styles.cols}>
        <Field label="Your name" hint="Shown to people booking">
          <input className={styles.input} value={s.hostName} onChange={(e) => setS({ ...s, hostName: e.target.value })} />
        </Field>
        <Field label="Your email" hint="Booking notices go here">
          <input className={styles.input} type="email" value={s.hostEmail} onChange={(e) => setS({ ...s, hostEmail: e.target.value })} />
        </Field>
        <Field label="Heading on /meet">
          <input className={styles.input} value={s.pageTitle} onChange={(e) => setS({ ...s, pageTitle: e.target.value })} />
        </Field>
      </div>

      <div className={styles.group}>
        <h3 className={styles.groupTitle}>Google Calendar</h3>
        <div className={styles.statusGrid}>
          {!status.google.configured ? (
            <span>Not set up. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the environment.</span>
          ) : status.google.connected ? (
            <span className={styles.ok}>Connected.</span>
          ) : (
            <span>Not connected.</span>
          )}
        </div>
        {status.google.configured ? (
          <div className={styles.rowActions}>
            <a className={`${styles.act} ${styles.actStrong}`} href="/api/meet/admin/google">
              {status.google.connected ? "Reconnect" : "Connect Google Calendar"}
            </a>
            {status.google.connected ? (
              <>
                <button type="button" className={styles.act} onClick={() => post("refreshBusy")}>
                  Refresh busy times now
                </button>
                <button type="button" className={styles.act} onClick={() => window.confirm("Disconnect Google Calendar?") && post("disconnectGoogle")}>
                  Disconnect
                </button>
              </>
            ) : null}
          </div>
        ) : null}
        <Field label="Calendars that block times">
          {calendars.length ? (
            <div className={styles.ranges}>
              {calendars.map((c) => (
                <Check
                  key={c.id}
                  label={c.summary + (c.primary ? " (primary)" : "")}
                  checked={s.busyCalendarIds.includes(c.id) || (c.primary === true && s.busyCalendarIds.includes("primary"))}
                  onChange={(on) => {
                    if (c.primary && !on) setS((x) => ({ ...x, busyCalendarIds: x.busyCalendarIds.filter((id) => id !== "primary" && id !== c.id) }));
                    else toggleBusy(c.id, on);
                  }}
                />
              ))}
            </div>
          ) : (
            <textarea
              className={styles.textarea}
              value={s.busyCalendarIds.join("\n")}
              onChange={(e) => setS({ ...s, busyCalendarIds: e.target.value.split("\n") })}
            />
          )}
        </Field>
        <div className={styles.cols}>
          <Field label="Add bookings to">
            {calendars.length ? (
              <select className={styles.select} value={s.targetCalendarId} onChange={(e) => setS({ ...s, targetCalendarId: e.target.value })}>
                <option value="primary">Primary</option>
                {calendars.filter((c) => !c.primary).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.summary}
                  </option>
                ))}
              </select>
            ) : (
              <input className={styles.input} value={s.targetCalendarId} onChange={(e) => setS({ ...s, targetCalendarId: e.target.value })} />
            )}
          </Field>
          <Num label="Cache busy times (seconds)" hint="How stale Google busy times can be" value={s.busyCacheSeconds} onChange={(n) => setS({ ...s, busyCacheSeconds: n ?? 120 })} />
        </div>
      </div>

      <div className={styles.group}>
        <h3 className={styles.groupTitle}>Setup</h3>
        <div className={styles.statusGrid}>
          <span className={status.store === "postgres" ? styles.ok : undefined}>
            Storage: {status.store === "postgres" ? "Postgres" : "local file (.data/meet.json). Set DATABASE_URL before deploying."}
          </span>
          <span className={status.email ? styles.ok : undefined}>
            Email: {status.email === "smtp" ? "SMTP" : status.email === "resend" ? "Resend" : "off. Google still sends invites; set SMTP_USER and SMTP_PASS (Gmail app password) for manage links and approvals."}
          </span>
        </div>
      </div>

      <SaveBar value={s} onSave={async () => void (await post("saveSettings", { data: s as unknown as Record<string, unknown> }))} />
    </div>
  );
}
