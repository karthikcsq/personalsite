import "server-only";
import postgres from "postgres";
import { hasSlur } from "./clean";

// Notes players leave in the game. Postgres when DATABASE_URL is set (the same
// database as /meet, its own table), otherwise memory, for local work.
// To take one down: update game_notes set hidden = true where text = '...';

const SCHEMA = `
create table if not exists game_notes (
  id bigint generated always as identity primary key,
  text text not null,
  part smallint not null,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists game_notes_text on game_notes (lower(text));
`;

type Db = { sql: ReturnType<typeof postgres>; ready: Promise<unknown> };
const kept = globalThis as unknown as { __gameNotes?: Db | Map<string, string> };

function open(): Db | Map<string, string> {
  if (kept.__gameNotes) return kept.__gameNotes;
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!url) return (kept.__gameNotes = new Map());
  const sql = postgres(url, { max: 2, prepare: false, idle_timeout: 20, onnotice: () => {} });
  const ready = sql.unsafe(SCHEMA).simple();
  ready.catch((e) => {
    console.error("[game] schema setup failed", e);
    kept.__gameNotes = undefined;
  });
  return (kept.__gameNotes = { sql, ready });
}

export async function addNote(text: string, part: number) {
  const db = open();
  if (db instanceof Map) return void (db.has(text.toLowerCase()) || db.set(text.toLowerCase(), text));
  await db.ready;
  await db.sql`insert into game_notes (text, part) values (${text}, ${part}) on conflict do nothing`;
}

/** Up to `n` notes, chosen at random. Checked again on the way out, in case the filter has since improved. */
export async function randomNotes(n: number): Promise<string[]> {
  const db = open();
  if (db instanceof Map) return [...db.values()].sort(() => Math.random() - 0.5).slice(0, n);
  await db.ready;
  const rows = await db.sql`select text from game_notes where not hidden order by random() limit ${n}`;
  return rows.map((r) => r.text as string).filter((t) => !hasSlur(t));
}
