import "server-only";
import { promises as fs } from "fs";
import path from "path";
import postgres from "postgres";
import type { Booking, EventType, OutOfOffice, Schedule, Settings } from "./types";

// Where booking data lives. With DATABASE_URL (or POSTGRES_URL) set, Postgres
// (Neon, Supabase, Vercel Postgres, anything). Without it, a JSON file in
// .data/ so the whole flow works locally before a database exists. The file
// store can't run on Vercel: its filesystem is read-only.

export type DocKind = "settings" | "eventType" | "schedule" | "ooo" | "secret";

export interface Store {
  readonly kind: "postgres" | "file";
  getDoc<T>(kind: DocKind, id: string): Promise<T | null>;
  listDocs<T>(kind: DocKind): Promise<T[]>;
  putDoc(kind: DocKind, id: string, data: unknown): Promise<void>;
  deleteDoc(kind: DocKind, id: string): Promise<void>;
  getBooking(id: string): Promise<Booking | null>;
  getBookingByToken(token: string): Promise<Booking | null>;
  /** Bookings whose time touches [from, to]. */
  bookingsBetween(from: string, to: string): Promise<Booking[]>;
  bookingsByEmail(email: string): Promise<Booking[]>;
  /** Everything, newest start first. For the dashboard. */
  allBookings(limit?: number): Promise<Booking[]>;
  putBooking(b: Booking): Promise<void>;
  /** Run `fn` while no other booking write can interleave (no double booking). */
  exclusive<T>(fn: (store: Store) => Promise<T>): Promise<T>;
}

// ── Postgres ──────────────────────────────────────────────────────────────

export const SCHEMA_SQL = `
create table if not exists meet_docs (
  kind text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (kind, id)
);
create table if not exists meet_bookings (
  id text primary key,
  event_type_id text not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null,
  email text not null,
  manage_token text not null unique,
  data jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists meet_bookings_time on meet_bookings (start_at, end_at);
create index if not exists meet_bookings_email on meet_bookings (lower(email));
`;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Sql = postgres.Sql<any>;

class PgStore implements Store {
  readonly kind = "postgres" as const;
  constructor(private sql: Sql, private root: Sql, private ready: Promise<unknown>) {}

  async getDoc<T>(kind: DocKind, id: string) {
    await this.ready;
    const rows = await this.sql`select data from meet_docs where kind = ${kind} and id = ${id}`;
    return (rows[0]?.data as T) ?? null;
  }
  async listDocs<T>(kind: DocKind) {
    await this.ready;
    const rows = await this.sql`select data from meet_docs where kind = ${kind} order by id`;
    return rows.map((r) => r.data as T);
  }
  async putDoc(kind: DocKind, id: string, data: unknown) {
    await this.ready;
    const json = this.sql.json(data as postgres.JSONValue);
    await this.sql`
      insert into meet_docs (kind, id, data) values (${kind}, ${id}, ${json})
      on conflict (kind, id) do update set data = excluded.data, updated_at = now()`;
  }
  async deleteDoc(kind: DocKind, id: string) {
    await this.ready;
    await this.sql`delete from meet_docs where kind = ${kind} and id = ${id}`;
  }
  async getBooking(id: string) {
    await this.ready;
    const rows = await this.sql`select data from meet_bookings where id = ${id}`;
    return (rows[0]?.data as Booking) ?? null;
  }
  async getBookingByToken(token: string) {
    await this.ready;
    const rows = await this.sql`select data from meet_bookings where manage_token = ${token}`;
    return (rows[0]?.data as Booking) ?? null;
  }
  async bookingsBetween(from: string, to: string) {
    await this.ready;
    const rows = await this.sql`select data from meet_bookings where end_at >= ${from} and start_at <= ${to}`;
    return rows.map((r) => r.data as Booking);
  }
  async bookingsByEmail(email: string) {
    await this.ready;
    const rows = await this.sql`select data from meet_bookings where lower(email) = ${email.toLowerCase()}`;
    return rows.map((r) => r.data as Booking);
  }
  async allBookings(limit = 1000) {
    await this.ready;
    const rows = await this.sql`select data from meet_bookings order by start_at desc limit ${limit}`;
    return rows.map((r) => r.data as Booking);
  }
  async putBooking(b: Booking) {
    await this.ready;
    const json = this.sql.json(b as unknown as postgres.JSONValue);
    await this.sql`
      insert into meet_bookings (id, event_type_id, start_at, end_at, status, email, manage_token, data, created_at)
      values (${b.id}, ${b.eventTypeId}, ${b.start}, ${b.end}, ${b.status}, ${b.email}, ${b.manageToken}, ${json}, ${b.createdAt})
      on conflict (id) do update set
        event_type_id = excluded.event_type_id, start_at = excluded.start_at, end_at = excluded.end_at,
        status = excluded.status, email = excluded.email, manage_token = excluded.manage_token, data = excluded.data`;
  }
  async exclusive<T>(fn: (store: Store) => Promise<T>): Promise<T> {
    await this.ready;
    const result = await this.root.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(7340211)`;
      return fn(new PgStore(tx as unknown as Sql, this.root, this.ready));
    });
    return result as T;
  }
}

// ── File (local development) ──────────────────────────────────────────────

type FileData = { docs: Record<string, Record<string, unknown>>; bookings: Booking[] };

class FileStore implements Store {
  readonly kind = "file" as const;
  private chain: Promise<unknown> = Promise.resolve();
  constructor(private file: string) {}

  private async read(): Promise<FileData> {
    try {
      return JSON.parse(await fs.readFile(this.file, "utf8")) as FileData;
    } catch {
      return { docs: {}, bookings: [] };
    }
  }
  private async write(data: FileData) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2));
    await fs.rename(tmp, this.file);
  }
  private writes: Promise<unknown> = Promise.resolve();
  /** Read-modify-write, one at a time. */
  private update(fn: (d: FileData) => void): Promise<void> {
    const run = this.writes.then(async () => {
      const d = await this.read();
      fn(d);
      await this.write(d);
    });
    this.writes = run.catch(() => {});
    return run;
  }

  async getDoc<T>(kind: DocKind, id: string) {
    return ((await this.read()).docs[kind]?.[id] as T) ?? null;
  }
  async listDocs<T>(kind: DocKind) {
    const docs = (await this.read()).docs[kind] ?? {};
    return Object.keys(docs).sort().map((k) => docs[k] as T);
  }
  putDoc(kind: DocKind, id: string, data: unknown) {
    return this.update((d) => {
      (d.docs[kind] ??= {})[id] = data;
    });
  }
  deleteDoc(kind: DocKind, id: string) {
    return this.update((d) => {
      delete d.docs[kind]?.[id];
    });
  }
  async getBooking(id: string) {
    return (await this.read()).bookings.find((b) => b.id === id) ?? null;
  }
  async getBookingByToken(token: string) {
    return (await this.read()).bookings.find((b) => b.manageToken === token) ?? null;
  }
  async bookingsBetween(from: string, to: string) {
    const f = Date.parse(from);
    const t = Date.parse(to);
    return (await this.read()).bookings.filter((b) => Date.parse(b.end) >= f && Date.parse(b.start) <= t);
  }
  async bookingsByEmail(email: string) {
    const e = email.toLowerCase();
    return (await this.read()).bookings.filter((b) => b.email.toLowerCase() === e);
  }
  async allBookings(limit = 1000) {
    const all = (await this.read()).bookings;
    return [...all].sort((a, b) => b.start.localeCompare(a.start)).slice(0, limit);
  }
  putBooking(b: Booking) {
    return this.update((d) => {
      const i = d.bookings.findIndex((x) => x.id === b.id);
      if (i >= 0) d.bookings[i] = b;
      else d.bookings.push(b);
    });
  }
  exclusive<T>(fn: (store: Store) => Promise<T>): Promise<T> {
    const run = this.chain.then(() => fn(this));
    this.chain = run.catch(() => {});
    return run;
  }
}

// ── Choosing one ──────────────────────────────────────────────────────────

const globalStore = globalThis as unknown as { __meetStore?: Store };

export function databaseUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || "";
}

export function getStore(): Store {
  if (globalStore.__meetStore) return globalStore.__meetStore;
  const url = databaseUrl();
  let store: Store;
  if (url) {
    const sql = postgres(url, { max: 3, prepare: false, idle_timeout: 20, onnotice: () => {} });
    const ready = sql.unsafe(SCHEMA_SQL).simple();
    ready.catch((e) => console.error("[meet] schema setup failed", e));
    store = new PgStore(sql, sql, ready);
  } else {
    if (process.env.VERCEL) console.warn("[meet] No DATABASE_URL: the file store will fail on Vercel's read-only filesystem.");
    store = new FileStore(path.join(process.cwd(), ".data", "meet.json"));
  }
  globalStore.__meetStore = store;
  return store;
}

// Re-exported for callers that only need the doc types.
export type { EventType, OutOfOffice, Schedule, Settings };
