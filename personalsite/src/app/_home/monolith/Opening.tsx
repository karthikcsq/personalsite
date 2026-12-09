"use client";

// The first screen: the tagline in ink with the player under it, then one of
// Karthik's photographs set into the page beneath them, a different one, at
// random, on each visit. The frame keeps one height, so a vertical photo stands narrow
// and a horizontal one wide, and nothing below it moves.
import { useEffect, useState } from "react";
import Go from "./Go";
import Overture from "./Overture";
import { PHOTOS, PHOTO_KEY, photoSizes } from "./openingPhotos";
import { srcSet } from "./trips";
import st from "../studio/studio.module.css";
import s from "./monolith.module.css";

// Each visit shows a photograph chosen at random, never the same one twice in a
// row. The inline script in the home page usually chooses it (and starts it
// downloading) before this runs; this picks one itself only when that script
// didn't run, as after navigating here from another page. Chosen once per page
// load, so coming back to the home page within a visit keeps the same one.
let chosen: number | null = null;
function nextPhoto(): number {
  if (chosen !== null) return chosen;
  const early = (window as { __moPhoto?: number }).__moPhoto;
  chosen = typeof early === "number" && PHOTOS[early] ? early : pick();
  return chosen;
}
function pick(): number {
  let last = -1;
  try {
    const raw = localStorage.getItem(PHOTO_KEY);
    if (raw !== null && /^\d+$/.test(raw)) last = Number(raw);
  } catch {}
  let i = Math.floor(Math.random() * PHOTOS.length);
  if (PHOTOS.length > 1 && i === last) i = (i + 1 + Math.floor(Math.random() * (PHOTOS.length - 1))) % PHOTOS.length;
  try {
    localStorage.setItem(PHOTO_KEY, String(i));
  } catch {}
  return i;
}

export default function Opening({ tagline }: { tagline: { text: string; source: string; href: string } }) {
  const [i, setI] = useState<number | null>(null);
  // The choice depends on this browser's past visits, so it's made after mounting.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setI(nextPhoto()), []);
  const p = i === null ? null : PHOTOS[i];

  return (
    <section className={s.opening} aria-label="Opening">
      <p className={s.quoteText}>
        {tagline.text}
        <Go href={tagline.href} className={st.mono} title={`From ${tagline.source}`}>
          ↗
        </Go>
      </p>
      <Overture />
      <figure className={s.openPhoto} style={{ ["--r" as string]: p ? p.w / p.h : 4 / 3 }}>
        {p ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={p.src} src={p.src} srcSet={srcSet(p)} sizes={photoSizes(p)} alt={p.alt} width={p.w} height={p.h} fetchPriority="high" draggable={false} />
        ) : null}
      </figure>
    </section>
  );
}
