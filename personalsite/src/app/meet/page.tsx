import type { Metadata } from "next";
import Link from "next/link";
import BackLink from "@/app/components/BackLink";
import { loadConfig } from "@/lib/booking/service";
import { locationLabel } from "@/lib/booking/service";
import styles from "./meet.module.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const { settings } = await loadConfig();
  return { title: settings.pageTitle, alternates: { canonical: "/meet" } };
}

export default async function MeetIndex() {
  const { settings, eventTypes } = await loadConfig();
  const listed = eventTypes.filter((e) => e.active && !e.hidden).sort((a, b) => a.duration - b.duration || a.title.localeCompare(b.title));
  return (
    <main className={`${styles.page} ${styles.narrow}`}>
      <BackLink className={styles.back} href="/" />
      <header className={styles.heading}>
        <h1>{settings.pageTitle}</h1>
      </header>
      {listed.length ? (
        <ul className={styles.links}>
          {listed.map((e) => (
            <li key={e.id}>
              <Link href={`/meet/${e.slug}`}>
                <span className={styles.linkTitle}>{e.title}</span>
                <span className={styles.linkMeta}>
                  {[`${e.duration} min`, locationLabel(e.location, e.location === "in_person" ? undefined : e.locationValue)].filter(Boolean).join(" · ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.description}>Nothing to book right now.</p>
      )}
    </main>
  );
}
