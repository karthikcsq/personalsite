"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { addDays, dateInZone, pad, weekdayOf, zonedToUtc } from "@/lib/booking/engine";
import type { PublicEventType } from "@/lib/booking/service";
import { useGoogleOverlay } from "./useGoogleOverlay";
import styles from "../meet.module.css";

export type BookerMode =
  | { kind: "book" }
  | { kind: "reschedule"; token: string; current: { start: string; end: string } };

type Done = { start: string; end: string; status: string; location?: string; manageToken?: string };

const noop = () => () => {};
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const browserHour12 = () => new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 ?? true;
const ZONES: string[] = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];

function monthKey(date: string) {
  return date.slice(0, 7);
}

function monthStartOf(key: string) {
  return `${key}-01`;
}

function nextMonth(key: string, delta = 1) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

export function formatTime(ms: number, timeZone: string, hour12: boolean) {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12 }).format(ms);
}

export function formatDay(ms: number, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", month: "long", day: "numeric" }).format(ms);
}

export function formatRange(start: string, end: string, timeZone: string, hour12: boolean) {
  const s = Date.parse(start);
  return `${formatDay(s, timeZone)}, ${formatTime(s, timeZone, hour12)} – ${formatTime(Date.parse(end), timeZone, hour12)}`;
}

/** The time-zone picker and clock toggle the booking pages share. */
export function useZoneAndClock(fallbackZone: string) {
  const detected = useSyncExternalStore(noop, browserZone, () => fallbackZone);
  const detected12 = useSyncExternalStore(noop, browserHour12, () => true);
  const [zone, setZone] = useState<string | null>(null);
  const [hour12, setHour12] = useState<boolean | null>(null);
  return {
    tz: zone ?? detected,
    setTz: setZone,
    hour12: hour12 ?? detected12,
    setHour12,
  };
}

export default function Booker({
  eventType: et,
  mode,
  googleClientId,
  turnstileSiteKey,
}: {
  eventType: PublicEventType;
  mode: BookerMode;
  googleClientId?: string;
  turnstileSiteKey?: string;
}) {
  const { tz, setTz, hour12, setHour12 } = useZoneAndClock(et.hostTimeZone);
  const [now] = useState(() => Date.now());
  const [month, setMonth] = useState(() => monthKey(dateInZone(now, et.hostTimeZone)));
  const [slots, setSlots] = useState<{ month: string; tz: string; list: number[] } | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<number | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const range = useMemo(() => {
    const first = monthStartOf(month);
    return { from: zonedToUtc(first, 0, tz), to: zonedToUtc(monthStartOf(nextMonth(month)), 0, tz) };
  }, [month, tz]);

  const thisMonth = monthKey(dateInZone(now, tz));
  const lastMonth = monthKey(dateInZone(now + et.windowDays * 86_400_000, tz));

  const rescheduleToken = mode.kind === "reschedule" ? mode.token : null;
  useEffect(() => {
    const ctrl = new AbortController();
    const q = new URLSearchParams({ slug: et.slug, from: new Date(range.from).toISOString(), to: new Date(range.to).toISOString() });
    if (rescheduleToken) q.set("token", rescheduleToken);
    fetch(`/api/meet/slots?${q}`, { signal: ctrl.signal })
      .then(async (r) => {
        const json = (await r.json()) as { slots?: string[]; error?: string };
        if (!r.ok) throw new Error(json.error || "Couldn't load times.");
        const list = (json.slots ?? []).map((s) => Date.parse(s));
        setLoadError(null);
        setSlots({ month, tz, list });
        setSelectedDate((cur) => (cur && monthKey(cur) === month ? cur : list.length ? dateInZone(list[0], tz) : null));
      })
      .catch((e: Error) => {
        if (e.name !== "AbortError") setLoadError(e.message);
      });
    return () => ctrl.abort();
  }, [et.slug, range, month, tz, rescheduleToken]);

  const overlay = useGoogleOverlay(googleClientId, range.from, range.to);

  const fresh = slots && slots.month === month && slots.tz === tz;
  const byDate = useMemo(() => {
    const map = new Map<string, number[]>();
    if (!slots) return map;
    for (const s of slots.list) {
      const d = dateInZone(s, tz);
      if (!map.has(d)) map.set(d, []);
      map.get(d)!.push(s);
    }
    return map;
  }, [slots, tz]);

  const busyForYou = (start: number) => {
    const end = start + et.duration * 60_000;
    return overlay.busy.some((b) => b.start < end && start < b.end);
  };

  if (done) return <Confirmation et={et} done={done} tz={tz} hour12={hour12} rescheduled={mode.kind === "reschedule"} />;

  const today = dateInZone(now, tz);
  const first = monthStartOf(month);
  const lead = weekdayOf(first);
  const daysInMonth = Number(addDays(monthStartOf(nextMonth(month)), -1).slice(8));
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => `${month}-${pad(i + 1)}`)];
  const monthLabel = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(Date.parse(`${first}T12:00:00Z`));
  const daySlots = selectedDate ? byDate.get(selectedDate) ?? [] : [];

  return (
    <>
      <div className={styles.controls}>
        <label>
          <span>Time zone</span>
          <select className={styles.select} value={tz} onChange={(e) => setTz(e.target.value)} aria-label="Time zone">
            {(ZONES.includes(tz) ? ZONES : [tz, ...ZONES]).map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </label>
        <span className={styles.segment} role="group" aria-label="Clock">
          <button type="button" className={styles.toggle} aria-pressed={hour12} onClick={() => setHour12(true)}>
            12h
          </button>
          <button type="button" className={styles.toggle} aria-pressed={!hour12} onClick={() => setHour12(false)}>
            24h
          </button>
        </span>
        <span className={styles.spacer} />
        {overlay.available ? (
          overlay.state === "on" ? (
            <button type="button" className={styles.toggle} aria-pressed onClick={overlay.disconnect}>
              Showing your calendar · hide
            </button>
          ) : (
            <button type="button" className={styles.toggle} onClick={overlay.connect} disabled={overlay.state === "connecting"}>
              {overlay.state === "connecting" ? "Connecting…" : overlay.state === "error" ? "Couldn't read your calendar · retry" : overlay.state === "blocked" ? "Popup blocked · allow popups, then retry" : "Overlay my Google Calendar"}
            </button>
          )
        ) : null}
      </div>

      {slot === null ? (
        <div className={`${styles.picker} ${fresh ? "" : styles.loading}`}>
          <div>
            <div className={styles.monthHead}>
              <span className={styles.monthName}>{monthLabel}</span>
              <span className={styles.monthNav}>
                <button type="button" className={styles.navBtn} aria-label="Previous month" disabled={month <= thisMonth} onClick={() => setMonth(nextMonth(month, -1))}>
                  ←
                </button>
                <button type="button" className={styles.navBtn} aria-label="Next month" disabled={month >= lastMonth} onClick={() => setMonth(nextMonth(month))}>
                  →
                </button>
              </span>
            </div>
            <div className={styles.grid} role="grid" aria-label={monthLabel}>
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                <span key={d} className={styles.dow}>
                  {d}
                </span>
              ))}
              {cells.map((d, i) => {
                if (!d) return <span key={`x${i}`} />;
                const list = byDate.get(d);
                const open = Boolean(list?.length);
                const allBusy = open && overlay.state === "on" && list!.every(busyForYou);
                const cls = [styles.day, open && styles.dayOpen, d === selectedDate && styles.daySelected, d === today && styles.dayToday, allBusy && styles.dayBusyForYou]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <button key={d} type="button" className={cls} disabled={!open} aria-pressed={d === selectedDate} onClick={() => setSelectedDate(d)} aria-label={`${d}${open ? `, ${list!.length} times` : ""}`}>
                    {Number(d.slice(8))}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            {loadError ? (
              <p className={styles.error}>{loadError}</p>
            ) : selectedDate ? (
              <>
                <p className={styles.slotsHead}>{formatDay(Date.parse(`${selectedDate}T12:00:00Z`), "UTC")}</p>
                {daySlots.length ? (
                  <div className={styles.slots}>
                    {daySlots.map((s) => {
                      const busy = busyForYou(s);
                      return (
                        <button key={s} type="button" className={`${styles.slot} ${busy ? styles.slotBusy : ""}`} onClick={() => setSlot(s)}>
                          {formatTime(s, tz, hour12)}
                          {busy ? <span className={styles.slotTag}>you’re busy</span> : null}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className={styles.empty}>No times this day.</p>
                )}
              </>
            ) : fresh ? (
              <p className={styles.empty}>No open times in {monthLabel.split(" ")[0]}.{month < lastMonth ? " Try the next month." : ""}</p>
            ) : null}
          </div>
        </div>
      ) : mode.kind === "reschedule" ? (
        <RescheduleConfirm et={et} mode={mode} slot={slot} tz={tz} hour12={hour12} onBack={() => setSlot(null)} onDone={setDone} />
      ) : (
        <BookingForm et={et} slot={slot} tz={tz} hour12={hour12} turnstileSiteKey={turnstileSiteKey} onBack={() => setSlot(null)} onDone={setDone} />
      )}
    </>
  );
}

function Chosen({ et, slot, tz, hour12, onBack }: { et: PublicEventType; slot: number; tz: string; hour12: boolean; onBack: () => void }) {
  const end = slot + et.duration * 60_000;
  return (
    <div className={styles.chosen}>
      <span className={styles.chosenWhen}>
        {formatDay(slot, tz)}, {formatTime(slot, tz, hour12)} – {formatTime(end, tz, hour12)}
      </span>
      <button type="button" className={styles.secondary} onClick={onBack}>
        ← Other times
      </button>
    </div>
  );
}

function RescheduleConfirm({
  et, mode, slot, tz, hour12, onBack, onDone,
}: {
  et: PublicEventType;
  mode: Extract<BookerMode, { kind: "reschedule" }>;
  slot: number;
  tz: string;
  hour12: boolean;
  onBack: () => void;
  onDone: (d: Done) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit() {
    setBusy(true);
    setError(null);
    const r = await fetch("/api/meet/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: mode.token, action: "reschedule", start: new Date(slot).toISOString(), timeZone: tz }),
    });
    const json = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(json.error || "Couldn't move the booking.");
    onDone({ ...json.booking, manageToken: mode.token });
  }
  return (
    <>
      <Chosen et={et} slot={slot} tz={tz} hour12={hour12} onBack={onBack} />
      <div className={styles.form}>
        <p className={styles.note}>Was {formatRange(mode.current.start, mode.current.end, tz, hour12)}</p>
        {error ? <p className={styles.error}>{error}</p> : null}
        <div className={styles.actions}>
          <button type="button" className={styles.primary} disabled={busy} onClick={submit}>
            {busy ? "Moving…" : "Move to this time"}
          </button>
        </div>
      </div>
    </>
  );
}

type TurnstileGlobal = { render: (el: HTMLElement, o: { sitekey: string; callback: (t: string) => void; "expired-callback"?: () => void }) => string; remove: (id: string) => void };

function Turnstile({ siteKey, onToken }: { siteKey: string; onToken: (t: string | null) => void }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id: string | null = null;
    let cancelled = false;
    const w = window as unknown as { turnstile?: TurnstileGlobal };
    const mount = () => {
      if (cancelled || !el.current || !w.turnstile) return;
      id = w.turnstile.render(el.current, { sitekey: siteKey, callback: onToken, "expired-callback": () => onToken(null) });
    };
    if (w.turnstile) mount();
    else {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = mount;
      document.head.appendChild(s);
    }
    return () => {
      cancelled = true;
      if (id && w.turnstile) w.turnstile.remove(id);
    };
  }, [siteKey, onToken]);
  return <div ref={el} />;
}

function BookingForm({
  et, slot, tz, hour12, turnstileSiteKey, onBack, onDone,
}: {
  et: PublicEventType;
  slot: number;
  tz: string;
  hour12: boolean;
  turnstileSiteKey?: string;
  onBack: () => void;
  onDone: (d: Done) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [guests, setGuests] = useState<string[]>([]);
  const [guestDraft, setGuestDraft] = useState("");
  const [notes, setNotes] = useState("");
  const [website, setWebsite] = useState("");
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function addGuest() {
    const g = guestDraft.trim().toLowerCase();
    if (!g) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(g)) return setError(`"${g}" isn't an email address.`);
    if (guests.length >= et.maxGuests) return setError(`At most ${et.maxGuests} guests.`);
    setError(null);
    if (!guests.includes(g)) setGuests([...guests, g]);
    setGuestDraft("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (turnstileSiteKey && !captcha) return setError("One moment, checking you're human.");
    setBusy(true);
    setError(null);
    const pendingGuest = guestDraft.trim().toLowerCase();
    const r = await fetch("/api/meet/book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug: et.slug,
        start: new Date(slot).toISOString(),
        timeZone: tz,
        name,
        email,
        answers,
        guests: pendingGuest && !guests.includes(pendingGuest) ? [...guests, pendingGuest] : guests,
        notes,
        website,
        turnstileToken: captcha,
      }),
    });
    const json = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(json.error || "Couldn't book. Try again.");
    onDone(json.booking);
  }

  const set = (id: string, v: string) => setAnswers((a) => ({ ...a, [id]: v }));

  return (
    <>
      <Chosen et={et} slot={slot} tz={tz} hour12={hour12} onBack={onBack} />
      <form className={styles.form} onSubmit={submit}>
        <label className={styles.field}>
          <span className={styles.label}>Name <b>*</b></span>
          <input className={styles.input} required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span className={styles.label}>Email <b>*</b></span>
          <input className={styles.input} required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {et.questions.map((q) => {
          const label = (
            <span className={styles.label}>
              {q.label} {q.required ? <b>*</b> : null}
            </span>
          );
          if (q.type === "checkbox") {
            return (
              <label key={q.id} className={styles.check}>
                <input type="checkbox" required={q.required} checked={answers[q.id] === "yes"} onChange={(e) => set(q.id, e.target.checked ? "yes" : "")} />
                <span>{q.label}</span>
              </label>
            );
          }
          return (
            <label key={q.id} className={styles.field}>
              {label}
              {q.type === "textarea" ? (
                <textarea className={styles.textarea} required={q.required} value={answers[q.id] ?? ""} onChange={(e) => set(q.id, e.target.value)} />
              ) : q.type === "select" ? (
                <select className={`${styles.input} ${styles.select}`} style={{ maxWidth: "none" }} required={q.required} value={answers[q.id] ?? ""} onChange={(e) => set(q.id, e.target.value)}>
                  <option value="">—</option>
                  {(q.options ?? []).map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              ) : (
                <input className={styles.input} type={q.type === "phone" ? "tel" : "text"} required={q.required} value={answers[q.id] ?? ""} onChange={(e) => set(q.id, e.target.value)} />
              )}
            </label>
          );
        })}
        {et.allowGuests && et.maxGuests > 0 ? (
          <div className={styles.field}>
            <span className={styles.label}>Guests</span>
            {guests.length ? (
              <div className={styles.guests}>
                {guests.map((g) => (
                  <span key={g} className={styles.chip}>
                    {g}
                    <button type="button" aria-label={`Remove ${g}`} onClick={() => setGuests(guests.filter((x) => x !== g))}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            {guests.length < et.maxGuests ? (
              <div className={styles.inline}>
                <input
                  className={styles.input}
                  type="email"
                  placeholder="guest@example.com"
                  value={guestDraft}
                  onChange={(e) => setGuestDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addGuest();
                    }
                  }}
                />
                <button type="button" className={styles.secondary} onClick={addGuest}>
                  Add
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
        <label className={styles.field}>
          <span className={styles.label}>Notes</span>
          <textarea className={styles.textarea} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <label className={styles.honeypot} aria-hidden="true">
          Website
          <input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </label>
        {turnstileSiteKey ? <Turnstile siteKey={turnstileSiteKey} onToken={setCaptcha} /> : null}
        {error ? <p className={styles.error}>{error}</p> : null}
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} disabled={busy}>
            {busy ? "Booking…" : et.requiresConfirmation ? "Request this time" : "Book"}
          </button>
          <span className={styles.note}>{et.locationLabel}</span>
        </div>
      </form>
    </>
  );
}

function Confirmation({ et, done, tz, hour12, rescheduled }: { et: PublicEventType; done: Done; tz: string; hour12: boolean; rescheduled: boolean }) {
  const pending = done.status === "pending";
  return (
    <div className={styles.section}>
      <p className={styles.slotsHead}>{pending ? "Requested. A calendar invite follows once it’s confirmed." : rescheduled ? "Moved." : "Booked. An invite is on its way."}</p>
      <dl className={styles.summary}>
        <div>
          <dt>When</dt>
          <dd>{formatRange(done.start, done.end, tz, hour12)}</dd>
        </div>
        <div>
          <dt>Where</dt>
          <dd>{done.location && /^https?:\/\//.test(done.location) ? <a href={done.location}>{done.location}</a> : done.location || et.locationLabel}</dd>
        </div>
        <div>
          <dt>With</dt>
          <dd>{et.hostName}</dd>
        </div>
      </dl>
      {done.manageToken ? (
        <div className={`${styles.actions} ${styles.section}`}>
          {!pending ? (
            <a className={styles.secondary} href={`/api/meet/ics/${done.manageToken}`}>
              Add to calendar (.ics)
            </a>
          ) : null}
          <Link className={styles.secondary} href={`/meet/manage/${done.manageToken}`}>
            Reschedule or cancel
          </Link>
        </div>
      ) : null}
    </div>
  );
}
