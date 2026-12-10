import type { Metadata } from "next";
import Link from "next/link";
import { adminConfigured, isAdmin } from "@/lib/booking/auth";
import { READ_DEPTH, READ_MS, type PageStat } from "@/lib/views/clean";
import { viewStats } from "@/lib/views/store";
import { getSortedPosts } from "@/utils/blogUtils";
import { getAllNotes, noteHref } from "@/utils/notesUtils";
import AdminLogin from "../_components/AdminLogin";
import meet from "@/app/meet/meet.module.css";
import styles from "../admin.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Views" };

const RANGES = [
  { key: "7", label: "7 days", days: 7 },
  { key: "30", label: "30 days", days: 30 },
  { key: "90", label: "90 days", days: 90 },
  { key: "all", label: "All time", days: null },
] as const;

const nf = new Intl.NumberFormat("en-US");
const regions = new Intl.DisplayNames(["en"], { type: "region" });

function duration(ms: number) {
  if (!ms) return "–";
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

function shortDay(day: string) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function country(code: string) {
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

function titles() {
  const map = new Map<string, string>([["/", "Home"], ["/brief", "Brief"], ["/meet", "Booking"]]);
  for (const p of getSortedPosts()) map.set(`/blog/${p.slug}`, p.title);
  for (const n of getAllNotes()) map.set(noteHref(n.kind, n.slug), n.title);
  return map;
}

export default async function ViewsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  if (!(await isAdmin())) {
    return (
      <main className={meet.page}>
        <AdminLogin configured={adminConfigured()} />
      </main>
    );
  }

  const { range: rangeParam } = await searchParams;
  const range = RANGES.find((r) => r.key === rangeParam) ?? RANGES[1];
  const stats = await viewStats(range.days);
  const names = titles();

  const writing = stats.pages.filter((p) => p.path.startsWith("/blog/"));
  const notes = stats.pages.filter((p) => p.path.startsWith("/notes/"));
  const other = stats.pages.filter((p) => !writing.includes(p) && !notes.includes(p));
  const peak = Math.max(1, ...stats.days.map((d) => d.views));

  return (
    <main className={meet.page}>
      <div className={styles.top}>
        <Link className={meet.back} href="/admin">
          ← Admin
        </Link>
      </div>
      <h1 className={styles.title}>Views</h1>

      <nav className={styles.tabs} aria-label="Range">
        {RANGES.map((r) => (
          <Link key={r.key} href={`/admin/views?range=${r.key}`} className={styles.tab} aria-current={r === range ? "page" : undefined} replace scroll={false}>
            {r.label}
          </Link>
        ))}
      </nav>

      {stats.stored === "memory" ? (
        <p className={meet.note}>No DATABASE_URL here, so views are kept in memory and reset when the server restarts.</p>
      ) : null}

      <dl className={styles.stats}>
        <div>
          <dt>Views</dt>
          <dd>{nf.format(stats.views)}</dd>
        </div>
        <div>
          <dt>Visitors</dt>
          <dd>{nf.format(stats.visitors)}</dd>
        </div>
        <div>
          <dt>Reads</dt>
          <dd>{nf.format(stats.reads)}</dd>
        </div>
        <div>
          <dt>Median time</dt>
          <dd>{duration(stats.medianMs)}</dd>
        </div>
      </dl>

      {stats.days.length > 1 ? (
        <figure className={styles.chart} aria-label="Views per day">
          <div className={styles.bars} style={{ gridTemplateColumns: `repeat(${stats.days.length}, minmax(0, 1fr))` }}>
            {stats.days.map((d) => (
              <div key={d.day} className={styles.barCell} tabIndex={0} aria-label={`${shortDay(d.day)}: ${d.views} views, ${d.visitors} visitors`}>
                <span className={styles.bar} style={{ height: d.views ? `${Math.max(2, (d.views / peak) * 100)}%` : 0 }} />
                <span className={styles.barTip} role="tooltip">
                  {shortDay(d.day)}
                  <br />
                  {nf.format(d.views)} {d.views === 1 ? "view" : "views"} · {nf.format(d.visitors)} {d.visitors === 1 ? "visitor" : "visitors"}
                </span>
              </div>
            ))}
          </div>
          <figcaption className={styles.chartAxis}>
            <span>{shortDay(stats.days[0].day)}</span>
            <span>Views per day · peak {nf.format(peak)}</span>
            <span>{shortDay(stats.days[stats.days.length - 1].day)}</span>
          </figcaption>
        </figure>
      ) : null}

      <PageTable title="Writing" pages={writing} names={names} />
      <PageTable title="Notes" pages={notes} names={names} />
      <PageTable title="Everything else" pages={other} names={names} />

      <div className={styles.tallies}>
        <Tally title="Sources" rows={stats.sources} empty="No referrers yet. Direct visits aren't listed." />
        <Tally title="Countries" rows={stats.countries.map((c) => ({ ...c, name: country(c.name) }))} empty="Country is known only on Vercel." />
        <Tally title="Devices" rows={stats.devices} empty="Nothing yet." />
      </div>

      <p className={styles.footnote}>
        A read is a view that reached {READ_DEPTH}% of the page with at least {READ_MS / 1000} seconds of activity. Time counts only while the tab is in front and
        someone has scrolled, typed or moved the pointer in the last minute. Visitors are counted per day, without cookies. Your own visits aren&apos;t counted while
        you&apos;re signed in here.
      </p>
    </main>
  );
}

function PageTable({ title, pages, names }: { title: string; pages: PageStat[]; names: Map<string, string> }) {
  if (!pages.length) return null;
  return (
    <section className={styles.section}>
      <h2 className={styles.groupTitle}>{title}</h2>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Page</th>
              <th scope="col">Views</th>
              <th scope="col">Visitors</th>
              <th scope="col">Reads</th>
              <th scope="col">Median time</th>
              <th scope="col">Depth</th>
            </tr>
          </thead>
          <tbody>
            {pages.map((p) => (
              <tr key={p.path}>
                <th scope="row">
                  <a href={p.path} target="_blank" rel="noreferrer">
                    {names.get(p.path) ?? p.path}
                  </a>
                  {names.has(p.path) ? <small>{p.path}</small> : null}
                </th>
                <td>{nf.format(p.views)}</td>
                <td>{nf.format(p.visitors)}</td>
                <td>{nf.format(p.reads)}</td>
                <td>{duration(p.medianMs)}</td>
                <td>{p.avgDepth}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Tally({ title, rows, empty }: { title: string; rows: { name: string; views: number }[]; empty: string }) {
  const top = rows.slice(0, 12);
  const rest = rows.slice(12).reduce((n, r) => n + r.views, 0);
  return (
    <section>
      <h2 className={styles.groupTitle}>{title}</h2>
      {top.length ? (
        <ul className={styles.tally}>
          {top.map((r) => (
            <li key={r.name}>
              <span>{r.name}</span>
              <span>{nf.format(r.views)}</span>
            </li>
          ))}
          {rest ? (
            <li>
              <span>Other</span>
              <span>{nf.format(rest)}</span>
            </li>
          ) : null}
        </ul>
      ) : (
        <p className={styles.hint}>{empty}</p>
      )}
    </section>
  );
}
