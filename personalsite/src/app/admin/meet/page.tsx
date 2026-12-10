import type { Metadata } from "next";
import { adminConfigured, isAdmin } from "@/lib/booking/auth";
import AdminLogin from "../_components/AdminLogin";
import Dashboard from "../_components/Dashboard";
import styles from "@/app/meet/meet.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Bookings" };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  const authed = await isAdmin();
  const { google } = await searchParams;
  return (
    <main className={styles.page}>
      {authed ? <Dashboard googleResult={google} /> : <AdminLogin configured={adminConfigured()} />}
    </main>
  );
}
