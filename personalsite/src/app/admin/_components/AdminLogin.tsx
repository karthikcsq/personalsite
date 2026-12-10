"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import styles from "@/app/meet/meet.module.css";

export default function AdminLogin({ configured }: { configured: boolean }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await fetch("/api/meet/admin/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const json = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setError(json.error || "Couldn't sign in.");
    router.refresh();
  }

  return (
    <div className={styles.narrow}>
      <header className={styles.heading}>
        <h1>Admin</h1>
      </header>
      {configured ? (
        <form className={styles.form} onSubmit={submit}>
          <label className={styles.field}>
            <span className={styles.label}>Password</span>
            <input className={styles.input} type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error ? <p className={styles.error}>{error}</p> : null}
          <div className={styles.actions}>
            <button className={styles.primary} disabled={busy || !password}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </div>
        </form>
      ) : (
        <p className={styles.note}>Set MEET_ADMIN_PASSWORD in the environment to use the dashboard.</p>
      )}
    </div>
  );
}
