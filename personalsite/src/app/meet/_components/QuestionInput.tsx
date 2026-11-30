"use client";

import type { Question } from "@/lib/booking/types";
import styles from "../meet.module.css";

/** One custom question as visitors see it. The dashboard preview renders this too. */
export function QuestionInput({ q, value, onChange }: { q: Question; value: string; onChange: (v: string) => void }) {
  const mark = q.required ? <b>*</b> : null;

  if (q.type === "checkbox") {
    return (
      <label className={styles.check}>
        <input type="checkbox" required={q.required} checked={value === "yes"} onChange={(e) => onChange(e.target.checked ? "yes" : "")} />
        <span>
          {q.label} {mark}
        </span>
      </label>
    );
  }

  if (q.type === "select") {
    const options = (q.options ?? []).filter(Boolean);
    return (
      <fieldset className={styles.fieldset}>
        <legend className={styles.label}>
          {q.label} {mark}
        </legend>
        <div className={styles.options}>
          {options.map((o) => (
            <label key={o} className={styles.option}>
              <input type="radio" name={q.id} value={o} required={q.required} checked={value === o} onChange={() => onChange(o)} />
              <span>{o}</span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  return (
    <label className={styles.field}>
      <span className={styles.label}>
        {q.label} {mark}
      </span>
      {q.type === "textarea" ? (
        <textarea className={styles.textarea} required={q.required} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className={styles.input} type={q.type === "phone" ? "tel" : "text"} autoComplete={q.type === "phone" ? "tel" : undefined} required={q.required} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}
