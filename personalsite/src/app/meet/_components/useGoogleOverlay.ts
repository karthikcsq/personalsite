"use client";

// Lets a visitor lay their own Google Calendar over the open times. Their
// browser asks Google for their busy times directly; nothing is sent to this
// site's server. Uses Google Identity Services with the read-only free/busy
// scope.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Interval } from "@/lib/booking/types";

const SCOPE = "https://www.googleapis.com/auth/calendar.freebusy";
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

export type OverlayState = "off" | "connecting" | "on" | "error";

export function useGoogleOverlay(clientId: string | undefined, from: number, to: number) {
  const [state, setState] = useState<OverlayState>("off");
  const [busy, setBusy] = useState<Interval[]>([]);
  const token = useRef<{ value: string; expires: number } | null>(null);

  const fetchBusy = useCallback(async (f: number, t: number) => {
    const tk = token.current;
    if (!tk || tk.expires < Date.now()) return;
    const res = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
      method: "POST",
      headers: { Authorization: `Bearer ${tk.value}`, "Content-Type": "application/json" },
      body: JSON.stringify({ timeMin: new Date(f).toISOString(), timeMax: new Date(t).toISOString(), items: [{ id: "primary" }] }),
    });
    if (!res.ok) throw new Error(`freeBusy ${res.status}`);
    const json = (await res.json()) as { calendars?: Record<string, { busy?: { start: string; end: string }[] }> };
    const out: Interval[] = [];
    for (const cal of Object.values(json.calendars ?? {})) {
      for (const b of cal.busy ?? []) out.push({ start: Date.parse(b.start), end: Date.parse(b.end) });
    }
    setBusy(out);
  }, []);

  // Follow the month being viewed.
  useEffect(() => {
    if (state !== "on") return;
    fetchBusy(from, to).catch(() => setState("error"));
  }, [state, from, to, fetchBusy]);

  const connect = useCallback(async () => {
    if (!clientId) return;
    setState("connecting");
    try {
      const google = await loadGis();
      const client = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        callback: (r) => {
          if (!r.access_token) {
            setState("off");
            return;
          }
          token.current = { value: r.access_token, expires: Date.now() + (r.expires_in ?? 3600) * 1000 };
          setState("on");
        },
        error_callback: () => setState("off"),
      });
      client.requestAccessToken();
    } catch {
      setState("error");
    }
  }, [clientId]);

  const disconnect = useCallback(() => {
    const w = window as unknown as { google?: GoogleGlobal };
    if (token.current) w.google?.accounts.oauth2.revoke(token.current.value);
    token.current = null;
    setBusy([]);
    setState("off");
  }, []);

  return { available: Boolean(clientId), state, busy: state === "on" ? busy : [], connect, disconnect };
}
