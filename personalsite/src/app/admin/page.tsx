import Link from "next/link";
import { adminConfigured, isAdmin } from "@/lib/booking/auth";
import { getStore } from "@/lib/booking/store";
import { viewStats } from "@/lib/views/store";
import AdminLogin from "./_components/AdminLogin";
import SignOut from "./_components/SignOut";
import meet from "@/app/meet/meet.module.css";
import styles from "./admin.module.css";

export const dynamic = "force-dynamic";

const nf = new Intl.NumberFormat("en-US");
const plural = (n: number, one: string, many = `${one}s`) => `${nf.format(n)} ${n === 1 ? one : many}`;

async function bookingLine() {
  try {
    const bookings = await getStore().allBookings(500);
    const now = Date.now();
    const pending = bookings.filter((b) => b.status === "pending" && +new Date(b.end) > now).length;
    const upcoming = bookings.filter((b) => b.status === "confirmed" && +new Date(b.start) > now).length;
    return [pending ? `${nf.format(pending)} to approve` : null, `${nf.format(upcoming)} upcoming`].filter(Boolean).join(" · ");
  } catch (e) {
    console.error("[admin]", e);
    return null;
  }
}

async function viewsLine() {
  try {
    const s = await viewStats(7);
    return `${plural(s.views, "view")} · ${plural(s.reads, "read")} this week`;
  } catch (e) {
    console.error("[admin]", e);
    return null;
  }
}

export default async function AdminPage() {
  if (!(await isAdmin())) {
    return (
      <main className={meet.page}>
        <AdminLogin configured={adminConfigured()} />
      </main>
    );
  }

  const [bookings, views] = await Promise.all([bookingLine(), viewsLine()]);
  const sections = [
    { href: "/admin/views", title: "Views", meta: views },
    { href: "/admin/meet", title: "Bookings", meta: bookings },
  ];

  return (
    <main className={meet.page}>
      <div className={styles.top}>
        <Link className={meet.back} href="/">
          ← Site
        </Link>
        <SignOut />
      </div>
      <h1 className={styles.title}>Admin</h1>
      <ul className={meet.links}>
        {sections.map((s) => (
          <li key={s.href}>
            <Link href={s.href}>
              <span className={meet.linkTitle}>{s.title}</span>
              {s.meta ? <span className={meet.linkMeta}>{s.meta}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
