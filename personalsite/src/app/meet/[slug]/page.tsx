import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { findEventType, toPublic } from "@/lib/booking/service";
import Booker from "../_components/Booker";
import styles from "../meet.module.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const found = await findEventType((await params).slug);
  return found ? { title: found.et.title } : {};
}

export default async function MeetLink({ params }: { params: Promise<{ slug: string }> }) {
  const found = await findEventType((await params).slug);
  if (!found || !found.et.active) notFound();
  const et = toPublic(found.config, found.et);
  return (
    <main className={styles.page}>
      <Link className={styles.back} href="/meet">
        ← {found.config.settings.pageTitle}
      </Link>
      <header className={styles.heading}>
        <div className={styles.titleRow}>
          <h1>{et.title}</h1>
          <p className={styles.meta}>
            <span>{et.duration} min</span>
            {et.locationLabel ? <span>{et.locationLabel}</span> : null}
          </p>
        </div>
        {et.description ? <p className={styles.description}>{et.description}</p> : null}
      </header>
      <Booker
        eventType={et}
        mode={{ kind: "book" }}
        googleClientId={process.env.GOOGLE_CLIENT_ID || undefined}
        turnstileSiteKey={process.env.TURNSTILE_SITE_KEY || undefined}
      />
    </main>
  );
}
