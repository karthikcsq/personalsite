"use client";

import styles from "../admin.module.css";

export default function SignOut() {
  async function signOut() {
    await fetch("/api/meet/admin/session", { method: "DELETE" });
    window.location.reload();
  }
  return (
    <button type="button" className={styles.act} onClick={signOut}>
      Sign out
    </button>
  );
}
