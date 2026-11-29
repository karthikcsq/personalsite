import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getBookingForManage } from "@/lib/booking/service";
import ManageBooking from "../../_components/ManageBooking";
import styles from "../../meet.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your booking", referrer: "no-referrer" };

export default async function ManagePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await getBookingForManage(token);
  if (!found) notFound();
  const { booking: b, eventType } = found;
  return (
    <main className={styles.page}>
      <header className={styles.heading}>
        <h1>{b.title}</h1>
        <p className={styles.meta}>
          <span>with {found.config.settings.hostName}</span>
        </p>
      </header>
      <ManageBooking
        eventType={eventType}
        googleClientId={process.env.GOOGLE_CLIENT_ID || undefined}
        view={{
          token,
          start: b.start,
          end: b.end,
          status: b.status,
          name: b.name,
          location: b.location,
          guests: b.guests,
          rescheduleMessage: b.rescheduleMessage,
          cancelReason: b.cancelReason,
          past: found.past,
        }}
      />
    </main>
  );
}
