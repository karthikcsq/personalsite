"use client";

// Lets a visitor lay their own Google Calendar over the open times. Their
// browser asks Google directly; nothing is sent to this site's server.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Interval } from "@/lib/booking/types";

/** One of the visitor's events. `title` is empty for private or untitled ones. */
export type BusyBlock = Interval & { title: string };

/**
 * Event names need calendar.events.readonly, a "sensitive" scope: until Google
 * verifies the app, visitors get an "unverified app" warning and the app is
 * capped at 100 users. Until then, read free/busy only (events show as "Busy").
 * Flip this once verification is approved.
 */
const SHOW_EVENT_NAMES = false;
const EVENTS_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";
const FREEBUSY_SCOPE = "https://www.googleapis.com/auth/calendar.freebusy";

/** Event names: on for everyone once verified, or via a hidden ?names=1 for Google's review video. */
function wantsNames() {
  if (SHOW_EVENT_NAMES) return true;
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("names") === "1";
}

type GEvent = {
  status?: string;
  summary?: string;
  visibility?: string;
  transparency?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: { self?: boolean; responseStatus?: string }[];
};
const GIS_SRC = "https://accounts.google.com/gsi/client";

type TokenResponse = { access_token?: string; expires_in?: number; error?: string };
type TokenClient = { requestAccessToken: (o?: { prompt?: string }) => void };
type GoogleGlobal = {
  accounts: {
    oauth2: {
      initTokenClient: (o: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: unknown) => void }) => TokenClient;
      revoke: (token: string, done?: () => void) => void;
    };
  };
};

let gisPromise: Promise<GoogleGlobal> | null = null;
function loadGis(): Promise<GoogleGlobal> {
  const w = window as unknown as { google?: GoogleGlobal };
  if (w.google?.accounts?.oauth2) return Promise.resolve(w.google);
  gisPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = GIS_SRC;
    s.async = true;
    s.onload = () => (w.google ? resolve(w.google) : reject(new Error("Google sign-in failed to load")));
    s.onerror = () => {
      gisPromise = null;
      reject(new Error("Google sign-in failed to load"));
    };
    document.head.appendChild(s);
  });
  return gisPromise;
}

export type OverlayState = "off" | "connecting" | "on" | "error" | "blocked";

export function useGoogleOverlay(clientId: string | undefined, from: number, to: number) {
  const [state, setState] = useState<OverlayState>("off");
  const [busy, setBusy] = useState<BusyBlock[]>([]);
  const token = useRef<{ value: string; expires: number } | null>(null);

  const fetchBusy = useCallback(async (f: number, t: number): Promise<BusyBlock[] | null> => {
    const tk = token.current;
    if (!tk || tk.expires < Date.now()) return null;
    const out: BusyBlock[] = [];
    if (!wantsNames()) {
      const res = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
        method: "POST",
        headers: { Authorization: `Bearer ${tk.value}`, "Content-Type": "application/json" },
        body: JSON.stringify({ timeMin: new Date(f).toISOString(), timeMax: new Date(t).toISOString(), items: [{ id: "primary" }] }),
      });
      if (!res.ok) throw new Error(`freeBusy ${res.status}`);
      const json = (await res.json()) as { calendars?: Record<string, { busy?: { start: string; end: string }[] }> };
      for (const cal of Object.values(json.calendars ?? {})) {
        for (const b of cal.busy ?? []) out.push({ start: Date.parse(b.start), end: Date.parse(b.end), title: "" });
      }
      return out;
    }
    let pageToken: string | undefined;
    // A month of events; stop after a few pages so a huge calendar can't stall the page.
    for (let page = 0; page < 5; page++) {
      const q = new URLSearchParams({
        timeMin: new Date(f).toISOString(),
        timeMax: new Date(t).toISOString(),
        singleEvents: "true",
        orderBy: "startTime",
        maxResults: "250",
        fields: "nextPageToken,items(status,summary,visibility,transparency,start,end,attendees(self,responseStatus))",
      });
      if (pageToken) q.set("pageToken", pageToken);
      const res = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${q}`, {
        headers: { Authorization: `Bearer ${tk.value}` },
      });
      if (!res.ok) throw new Error(`events ${res.status}`);
      const json = (await res.json()) as { items?: GEvent[]; nextPageToken?: string };
      for (const e of json.items ?? []) {
        // Same rules as free/busy: skip all-day, "free", cancelled and declined events.
        if (e.status === "cancelled" || e.transparency === "transparent") continue;
        if (!e.start?.dateTime || !e.end?.dateTime) continue;
        if (e.attendees?.some((a) => a.self && a.responseStatus === "declined")) continue;
        const title = e.visibility === "private" || e.visibility === "confidential" ? "" : (e.summary ?? "").trim();
        out.push({ start: Date.parse(e.start.dateTime), end: Date.parse(e.end.dateTime), title });
      }
      pageToken = json.nextPageToken;
      if (!pageToken) break;
    }
    return out;
  }, []);

  // Follow the month being viewed.
  useEffect(() => {
    if (state !== "on") return;
    let live = true;
    fetchBusy(from, to)
      .then((out) => {
        if (live && out) setBusy(out);
      })
      .catch(() => live && setState("error"));
    return () => {
      live = false;
    };
  }, [state, from, to, fetchBusy]);

  // Browsers only let a page open a popup during the click itself. Waiting for
  // Google's script inside the click handler loses that, and Google's popup
  // gets blocked. So the script loads and the token client is built up front,
  // and connect() opens the popup without awaiting anything first.
  const client = useRef<TokenClient | null>(null);
  const initClient = useCallback(
    (google: GoogleGlobal) => {
      if (!clientId) return null;
      client.current ??= google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: wantsNames() ? EVENTS_SCOPE : FREEBUSY_SCOPE,
        callback: (r) => {
          if (!r.access_token) {
            setState("off");
            return;
          }
          token.current = { value: r.access_token, expires: Date.now() + (r.expires_in ?? 3600) * 1000 };
          setState("on");
        },
        error_callback: (e) => {
          const type = (e as { type?: string } | null)?.type;
          setState(type === "popup_failed_to_open" ? "blocked" : "off");
        },
      });
      return client.current;
    },
    [clientId],
  );

  useEffect(() => {
    if (!clientId) return;
    let live = true;
    loadGis()
      .then((google) => {
        if (live) initClient(google);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [clientId, initClient]);

  const connect = useCallback(async () => {
    if (!clientId) return;
    if (client.current) {
      setState("connecting");
      client.current.requestAccessToken();
      return;
    }
    // The script hadn't loaded yet (slow network or a blocker). Try now; on
    // fast connections the browser may still allow the popup.
    setState("connecting");
    try {
      const c = initClient(await loadGis());
      c?.requestAccessToken();
    } catch {
      setState("error");
    }
  }, [clientId, initClient]);

  const disconnect = useCallback(() => {
    const w = window as unknown as { google?: GoogleGlobal };
    if (token.current) w.google?.accounts.oauth2.revoke(token.current.value);
    token.current = null;
    setBusy([]);
    setState("off");
  }, []);

  return { available: Boolean(clientId), state, busy: state === "on" ? busy : [], connect, disconnect };
}
