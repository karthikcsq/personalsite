// Pure helpers for the view counter: what counts as a page, where a visit came
// from, and what the stats page shows. No server imports, so the client
// tracker and the tests can use them too.

/** Pages that are never counted: private, tokenised or not pages at all. */
const SKIP = [/^\/api(\/|$)/, /^\/_next(\/|$)/, /^\/admin(\/|$)/, /^\/meet\/admin(\/|$)/, /^\/meet\/manage(\/|$)/];

/** The path to count, without query or hash, or null to skip it. */
export function cleanPath(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//")) return null;
  let path = raw.split(/[?#]/)[0];
  if (path.length > 1) path = path.replace(/\/+$/, "");
  if (!path || path.length > 200 || /[^\x21-\x7e]/.test(path)) return null;
  return SKIP.some((re) => re.test(path)) ? null : path;
}

const ALIASES: Record<string, string> = {
  "t.co": "x.com",
  "twitter.com": "x.com",
  "lnkd.in": "linkedin.com",
  "com.linkedin.android": "linkedin.com",
  "l.facebook.com": "facebook.com",
  "lm.facebook.com": "facebook.com",
  "m.facebook.com": "facebook.com",
  "l.instagram.com": "instagram.com",
  "out.reddit.com": "reddit.com",
  "old.reddit.com": "reddit.com",
  "news.ycombinator.com": "hacker news",
  "com.google.android.gm": "gmail",
  "mail.google.com": "gmail",
};

/**
 * Where a visit came from: a `utm_source` / `ref` tag if the link had one,
 * otherwise the referring site's host. Null for direct visits and for links
 * within this site.
 */
export function sourceOf(referrer: unknown, tag: unknown, ownHost: string | null): string | null {
  if (typeof tag === "string" && tag.trim()) {
    const t = tag.trim().toLowerCase().slice(0, 60);
    return ALIASES[t] ?? t;
  }
  if (typeof referrer !== "string" || !referrer) return null;
  let host: string;
  try {
    const url = new URL(referrer);
    host = url.protocol === "android-app:" ? url.host || url.pathname.replace(/^\/+/, "") : url.hostname;
  } catch {
    return null;
  }
  host = host.toLowerCase().replace(/^www\./, "");
  if (!host) return null;
  const own = ownHost?.toLowerCase().replace(/^www\./, "").split(":")[0];
  if (own && host === own) return null;
  if (/^(www\.)?google\.[a-z.]+$/.test(host)) return "google";
  if (/^(www\.)?bing\.com$/.test(host)) return "bing";
  if (host === "duckduckgo.com") return "duckduckgo";
  return ALIASES[host] ?? host.slice(0, 80);
}

const BOT =
  /bot|crawl|spider|slurp|fetch|preview|scrape|headless|lighthouse|pagespeed|monitor|uptime|curl|wget|python|httpclient|axios|node-fetch|go-http|java\/|facebookexternalhit|embedly|quora link|whatsapp|telegram|discord|vercel-screenshot|chrome-lighthouse|gptbot|claude|perplexity/i;

export function isBot(ua: string | null | undefined) {
  return !ua || ua.length < 20 || BOT.test(ua);
}

export function deviceOf(ua: string | null | undefined): "mobile" | "tablet" | "desktop" {
  const s = ua ?? "";
  if (/ipad|tablet|(android(?!.*mobile))/i.test(s)) return "tablet";
  if (/mobi|iphone|ipod|android/i.test(s)) return "mobile";
  return "desktop";
}

/** Engaged time is capped so a tab left open overnight can't skew a page. */
export const MAX_ENGAGED_MS = 2 * 60 * 60 * 1000;

/** A view becomes a read once the visitor reached this far down… */
export const READ_DEPTH = 75;
/** …having spent at least this long actively on the page. */
export const READ_MS = 20_000;

export function isRead(ms: number, depth: number) {
  return depth >= READ_DEPTH && ms >= READ_MS;
}

export interface ViewRow {
  at: string | Date;
  path: string;
  visitor: string;
  source: string | null;
  country: string | null;
  device: string | null;
  engaged_ms: number;
  depth: number;
}

export interface PageStat {
  path: string;
  views: number;
  visitors: number;
  reads: number;
  medianMs: number;
  avgDepth: number;
}

export interface Summary {
  views: number;
  visitors: number;
  reads: number;
  medianMs: number;
  days: { day: string; views: number; visitors: number }[];
  pages: PageStat[];
  sources: { name: string; views: number }[];
  countries: { name: string; views: number }[];
  devices: { name: string; views: number }[];
}

function median(xs: number[]) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/** The calendar day of `at` in `timeZone`, as YYYY-MM-DD. */
const formats = new Map<string, Intl.DateTimeFormat>();
export function dayIn(at: string | Date, timeZone: string) {
  let f = formats.get(timeZone);
  if (!f) formats.set(timeZone, (f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })));
  return f.format(new Date(at));
}

function group<K>(rows: ViewRow[], key: (r: ViewRow) => K) {
  const m = new Map<K, ViewRow[]>();
  for (const r of rows) {
    const k = key(r);
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
}

function tally(rows: ViewRow[], key: (r: ViewRow) => string | null) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = key(r);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m].map(([name, views]) => ({ name, views })).sort((a, b) => b.views - a.views || a.name.localeCompare(b.name));
}

/**
 * Totals, a day-by-day series (every day from `from` to `to`, zeros
 * included) and per-page, per-source, per-country and per-device counts.
 * Visitor ids rotate daily, so "visitors" is the sum of each day's uniques.
 */
export function summarize(rows: ViewRow[], timeZone: string, from?: Date, to: Date = new Date()): Summary {
  const uniq = (rs: ViewRow[]) => new Set(rs.map((r) => `${dayIn(r.at, timeZone)}:${r.visitor}`)).size;
  const timed = (rs: ViewRow[]) => rs.filter((r) => r.engaged_ms > 0).map((r) => r.engaged_ms);

  const byDay = group(rows, (r) => dayIn(r.at, timeZone));
  const start = from ?? (rows.length ? new Date(rows.reduce((m, r) => Math.min(m, +new Date(r.at)), Infinity)) : to);
  const days: Summary["days"] = [];
  const seen = new Set<string>();
  for (let t = +start; t <= +to + 86_400_000; t += 3_600_000) {
    const d = dayIn(new Date(t), timeZone);
    if (seen.has(d) || d > dayIn(to, timeZone)) continue;
    seen.add(d);
    const rs = byDay.get(d) ?? [];
    days.push({ day: d, views: rs.length, visitors: uniq(rs) });
  }

  const pages = [...group(rows, (r) => r.path)].map(([path, rs]) => ({
    path,
    views: rs.length,
    visitors: uniq(rs),
    reads: rs.filter((r) => isRead(r.engaged_ms, r.depth)).length,
    medianMs: median(timed(rs)),
    avgDepth: Math.round(rs.reduce((n, r) => n + r.depth, 0) / rs.length),
  }));
  pages.sort((a, b) => b.views - a.views || a.path.localeCompare(b.path));

  return {
    views: rows.length,
    visitors: uniq(rows),
    reads: rows.filter((r) => isRead(r.engaged_ms, r.depth)).length,
    medianMs: median(timed(rows)),
    days,
    pages,
    sources: tally(rows, (r) => r.source),
    countries: tally(rows, (r) => r.country),
    devices: tally(rows, (r) => r.device),
  };
}
