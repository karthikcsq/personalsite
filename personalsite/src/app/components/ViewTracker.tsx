"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { cleanPath } from "@/lib/views/clean";

// Counts a view for every page the visitor sees, including client-side
// navigations, and reports how long they were active on it and how far down
// they scrolled. No cookies and nothing stored in the browser. The stats are
// at /admin/views.

const ENDPOINT = "/api/views";
const TICK = 5_000;
/** No scroll, key or pointer for this long and the visitor is away. */
const IDLE = 60_000;

let firstView = true;

function send(body: object) {
  const data = JSON.stringify(body);
  try {
    if (navigator.sendBeacon?.(ENDPOINT, data)) return;
  } catch {}
  fetch(ENDPOINT, { method: "POST", body: data, keepalive: true }).catch(() => {});
}

function newId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join("-");
}

function scrolledTo() {
  const doc = document.documentElement;
  const h = Math.max(doc.scrollHeight, document.body?.scrollHeight ?? 0);
  if (h <= innerHeight + 4) return 100;
  return Math.min(100, Math.round(((scrollY + innerHeight) / h) * 100));
}

export default function ViewTracker() {
  const pathname = usePathname();

  useEffect(() => {
    const path = cleanPath(pathname);
    if (!path || navigator.webdriver) return;

    const id = newId();
    let ms = 0;
    let depth = 0;
    let lastActive = Date.now();
    let reported = "";

    // External referrer and campaign tag belong to the first page only;
    // document.referrer doesn't change on client-side navigation.
    const first: Record<string, string> = {};
    const wasFirst = firstView;
    if (firstView) {
      firstView = false;
      const q = new URLSearchParams(location.search);
      if (document.referrer) first.ref = document.referrer;
      const tag = q.get("utm_source") || q.get("ref");
      if (tag) first.src = tag;
    }

    const report = (always = false) => {
      const key = `${Math.round(ms / 1000)}:${depth}`;
      if (!always && key === reported) return;
      reported = key;
      send({ id, path, ...first, ms, depth });
    };

    const active = () => {
      lastActive = Date.now();
    };
    let frame = 0;
    const onScroll = () => {
      active();
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        depth = Math.max(depth, scrolledTo());
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") report();
      else active();
    };
    const onHide = () => report();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() - lastActive < IDLE) ms += TICK;
    }, TICK);

    // Measure after the page has laid out, then record the view.
    const settle = setTimeout(() => {
      depth = Math.max(depth, scrolledTo());
      report(true);
    }, 600);

    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("pointermove", active, { passive: true });
    addEventListener("pointerdown", active, { passive: true });
    addEventListener("keydown", active);
    addEventListener("touchstart", active, { passive: true });
    addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearTimeout(settle);
      clearInterval(timer);
      cancelAnimationFrame(frame);
      removeEventListener("scroll", onScroll);
      removeEventListener("pointermove", active);
      removeEventListener("pointerdown", active);
      removeEventListener("keydown", active);
      removeEventListener("touchstart", active);
      removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVisibility);
      // Leaving for another page on the site: send the final numbers, unless
      // the visitor left before the view was even recorded.
      if (reported) report();
      // (React's dev double-mount lands here: let the real mount be first.)
      else if (wasFirst) firstView = true;
    };
  }, [pathname]);

  return null;
}
