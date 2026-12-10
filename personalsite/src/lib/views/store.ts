import "server-only";
import { createHash } from "crypto";
import postgres from "postgres";
import { databaseUrl } from "@/lib/booking/store";
import { dayIn, MAX_ENGAGED_MS, summarize, type ViewRow } from "./clean";

// Page views, kept in the same Postgres as the bookings (DATABASE_URL). With
// no database, in this process's memory, which is enough to try it locally.
//
// One row per page view. The browser picks the row's id and sends it again
// when the visitor leaves, with how long they were active and how far down
// they got; the row keeps the larger of each.

export const SCHEMA_SQL = `
create table if not exists page_views (
  id text primary key,
  at timestamptz not null default now(),
  path text not null,
  visitor text not null,
  source text,
  country text,
  device text,
  engaged_ms integer not null default 0,
  depth smallint not null default 0
);
create index if not exists page_views_at on page_views (at);
`;

/** Days on the stats page are counted in this time zone. */
export const STATS_TZ = process.env.VIEWS_TZ || "America/New_York";

export interface Hit {
  id: string;
  path: string;
  ip: string;
  ua: string;
  source: string | null;
  country: string | null;
  device: string;
  engagedMs: number;
  depth: number;
}

type Sql = postgres.Sql;
const g = globalThis as unknown as { __viewsSql?: { sql: Sql; ready: Promise<unknown> } | null; __viewsMem?: Map<string, ViewRow & { id: string }> };

function db() {
  if (g.__viewsSql !== undefined) return g.__viewsSql;
  const url = databaseUrl();
  if (!url) return (g.__viewsSql = null);
  const sql = postgres(url, { max: 2, prepare: false, idle_timeout: 20, onnotice: () => {} });
  const ready = sql.unsafe(SCHEMA_SQL).simple();
  ready.catch((e) => console.error("[views] schema setup failed", e));
  return (g.__viewsSql = { sql, ready });
}

function memory() {
  return (g.__viewsMem ??= new Map());
}

/**
 * A visitor id that only lasts a day: a hash of the IP and browser with a
 * salt that changes every day, so a person can't be followed across days and
 * the IP is never stored.
 */
export function visitorId(ip: string, ua: string, now = new Date()) {
  const secret = process.env.VIEWS_SALT || process.env.MEET_SECRET || process.env.MEET_ADMIN_PASSWORD || "views";
  const day = now.toISOString().slice(0, 10);
  return createHash("sha256").update(`${secret}:${day}:${ip}:${ua}`).digest("base64url").slice(0, 22);
}

const clampMs = (n: number) => Math.max(0, Math.min(MAX_ENGAGED_MS, Math.round(n) || 0));
const clampDepth = (n: number) => Math.max(0, Math.min(100, Math.round(n) || 0));

/** Records a view, or updates its time and depth if the id is already known. */
export async function recordHit(hit: Hit) {
  const ms = clampMs(hit.engagedMs);
  const depth = clampDepth(hit.depth);
  const conn = db();
  if (!conn) {
    const mem = memory();
    const row = mem.get(hit.id);
    if (row) {
      if (row.path === hit.path) {
        row.engaged_ms = Math.max(row.engaged_ms, ms);
        row.depth = Math.max(row.depth, depth);
      }
    } else {
      mem.set(hit.id, {
        id: hit.id, at: new Date(), path: hit.path, visitor: visitorId(hit.ip, hit.ua),
        source: hit.source, country: hit.country, device: hit.device, engaged_ms: ms, depth,
      });
    }
    return;
  }
  await conn.ready;
  // Updates only touch a recent row for the same page, so a stray id can't
  // rewrite history.
  await conn.sql`
    insert into page_views (id, path, visitor, source, country, device, engaged_ms, depth)
    values (${hit.id}, ${hit.path}, ${visitorId(hit.ip, hit.ua)}, ${hit.source}, ${hit.country}, ${hit.device}, ${ms}, ${depth})
    on conflict (id) do update set
      engaged_ms = greatest(page_views.engaged_ms, excluded.engaged_ms),
      depth = greatest(page_views.depth, excluded.depth)
    where page_views.path = excluded.path and page_views.at > now() - interval '1 day'
  `;
}

/** The stats page's numbers for the last `days` days (today included), or all time. */
export async function viewStats(days: number | null) {
  const to = new Date();
  const from = days ? new Date(+to - (days - 1) * 86_400_000) : undefined;
  // Fetch a day of slack, then keep whole days in STATS_TZ.
  const since = from ? new Date(+from - 86_400_000) : new Date(0);
  const conn = db();
  let rows: ViewRow[];
  if (!conn) {
    rows = [...memory().values()].filter((r) => +new Date(r.at) >= +since);
  } else {
    await conn.ready;
    rows = await conn.sql<ViewRow[]>`
      select at, path, visitor, source, country, device, engaged_ms, depth
      from page_views where at >= ${since}
    `;
  }
  if (from) {
    const first = dayIn(from, STATS_TZ);
    rows = rows.filter((r) => dayIn(r.at, STATS_TZ) >= first);
  }
  return { ...summarize(rows, STATS_TZ, from, to), stored: conn ? ("postgres" as const) : ("memory" as const) };
}
