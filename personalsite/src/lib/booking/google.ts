import "server-only";
import type { Interval } from "./types";
import { getStore } from "./store";

// Karthik's Google Calendar. Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET;
// the refresh token comes from "Connect Google" in the dashboard (saved in the
// store) or from GOOGLE_REFRESH_TOKEN. Without them, nothing is read or
// written and bookings still work.

export const HOST_SCOPES = [
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events",
];

const API = "https://www.googleapis.com/calendar/v3";

export function googleClient() {
  const id = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  return id && secret ? { id, secret } : null;
}

async function refreshToken(): Promise<string | null> {
  const saved = await getStore().getDoc<{ refreshToken: string }>("secret", "google");
  return saved?.refreshToken || process.env.GOOGLE_REFRESH_TOKEN || null;
}

export async function googleStatus() {
  const client = googleClient();
  if (!client) return { configured: false, connected: false };
  return { configured: true, connected: Boolean(await refreshToken()) };
}

let cachedToken: { token: string; expires: number } | null = null;

async function accessToken(): Promise<string | null> {
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.token;
  const client = googleClient();
  const refresh = await refreshToken();
  if (!client || !refresh) return null;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: client.id,
      client_secret: client.secret,
      refresh_token: refresh,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    console.error("[meet] Google token refresh failed", res.status, await res.text().catch(() => ""));
    return null;
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: json.access_token, expires: Date.now() + json.expires_in * 1000 };
  return cachedToken.token;
}

async function call<T>(method: string, pathAndQuery: string, body?: unknown): Promise<T | null> {
  const token = await accessToken();
  if (!token) return null;
  const res = await fetch(`${API}${pathAndQuery}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (res.status === 204 || res.status === 410) return {} as T;
  if (!res.ok) throw new Error(`Google Calendar ${method} ${pathAndQuery.split("?")[0]} failed: ${res.status} ${await res.text().catch(() => "")}`);
  return (await res.json()) as T;
}

// ── OAuth (dashboard "Connect Google") ────────────────────────────────────

export function consentUrl(redirectUri: string, state: string) {
  const client = googleClient();
  if (!client) return null;
  const q = new URLSearchParams({
    client_id: client.id,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: HOST_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export async function exchangeCode(code: string, redirectUri: string) {
  const client = googleClient();
  if (!client) throw new Error("Google client not configured");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: client.id,
      client_secret: client.secret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Google code exchange failed: ${res.status} ${await res.text().catch(() => "")}`);
  const json = (await res.json()) as { refresh_token?: string };
  if (!json.refresh_token) throw new Error("Google returned no refresh token. Remove the app's access in your Google account and connect again.");
  await getStore().putDoc("secret", "google", { refreshToken: json.refresh_token });
  cachedToken = null;
}

export async function disconnectGoogle() {
  await getStore().deleteDoc("secret", "google");
  cachedToken = null;
}

// ── Reading ───────────────────────────────────────────────────────────────

export async function listCalendars(): Promise<{ id: string; summary: string; primary?: boolean }[]> {
  const res = await call<{ items: { id: string; summary: string; primary?: boolean }[] }>("GET", "/users/me/calendarList?minAccessRole=reader");
  return res?.items ?? [];
}

/** Busy intervals across calendars. Null when Google isn't connected. */
export async function freeBusy(calendarIds: string[], from: number, to: number): Promise<Interval[] | null> {
  const ids = calendarIds.length ? calendarIds : ["primary"];
  const res = await call<{ calendars: Record<string, { busy?: { start: string; end: string }[]; errors?: unknown[] }> }>(
    "POST",
    "/freeBusy",
    { timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), items: ids.map((id) => ({ id })) },
  );
  if (!res) return null;
  const out: Interval[] = [];
  for (const [id, cal] of Object.entries(res.calendars ?? {})) {
    if (cal.errors?.length) console.warn("[meet] freeBusy error for calendar", id, cal.errors);
    for (const b of cal.busy ?? []) out.push({ start: Date.parse(b.start), end: Date.parse(b.end) });
  }
  return out;
}

// ── Writing ───────────────────────────────────────────────────────────────

export type CalendarEventInput = {
  summary: string;
  description: string;
  start: string;
  end: string;
  attendees: { email: string; displayName?: string }[];
  location?: string;
  withMeet: boolean;
  requestId: string;
  /** Shows as free, so it doesn't block Karthik's calendar. */
  transparent?: boolean;
};

function eventBody(e: CalendarEventInput) {
  return {
    summary: e.summary,
    description: e.description,
    start: { dateTime: e.start },
    end: { dateTime: e.end },
    attendees: e.attendees,
    location: e.location,
    guestsCanModify: false,
    transparency: e.transparent ? "transparent" : "opaque",
    reminders: { useDefault: true },
    ...(e.withMeet
      ? { conferenceData: { createRequest: { requestId: e.requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } } }
      : {}),
  };
}

type GEvent = { id: string; hangoutLink?: string; conferenceData?: { entryPoints?: { entryPointType: string; uri: string }[] } };

function meetLink(ev: GEvent) {
  return ev.hangoutLink ?? ev.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri;
}

/** Creates the event and emails the invite to attendees (Google sends it). */
export async function createEvent(calendarId: string, e: CalendarEventInput) {
  const ev = await call<GEvent>(
    "POST",
    `/calendars/${encodeURIComponent(calendarId)}/events?sendUpdates=all&conferenceDataVersion=1`,
    eventBody(e),
  );
  return ev ? { id: ev.id, meetUrl: meetLink(ev) } : null;
}

export async function updateEvent(calendarId: string, eventId: string, e: CalendarEventInput) {
  const ev = await call<GEvent>(
    "PATCH",
    `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all&conferenceDataVersion=1`,
    eventBody(e),
  );
  return ev ? { id: ev.id ?? eventId, meetUrl: meetLink(ev) } : null;
}

export async function deleteEvent(calendarId: string, eventId: string) {
  await call("DELETE", `/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`);
}
