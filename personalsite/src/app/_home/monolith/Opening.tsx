"use client";

// The first screen: the tagline in ink with the player under it, then one of
// Karthik's photographs set into the page beneath them, a different one, at
// random, on each visit. The frame keeps one height, so a vertical photo stands narrow
// and a horizontal one wide, and nothing below it moves.
import { useEffect, useState } from "react";
import Go from "./Go";
import Overture from "./Overture";
import { NEXT_KEY, PHOTOS, PHOTO_KEY, choosePhoto, photoSizes, pickNext } from "./openingPhotos";
import { srcSet } from "./trips";
import st from "../studio/studio.module.css";
import s from "./monolith.module.css";

// Each visit shows a photograph chosen at random, never the same one twice in a
// row. The inline script in the home page usually chooses it (and starts it
// downloading) before this runs; this chooses itself only when that script
// didn't run, as after navigating here from another page. Chosen once per page
// load, so coming back to the home page within a visit keeps the same one.
let chosen: number | null = null;
function thisPhoto(): number {
  if (chosen !== null) return chosen;
  const early = (window as { __moPhoto?: number }).__moPhoto;
  chosen = typeof early === "number" && PHOTOS[early] ? early : choosePhoto(PHOTOS.length, PHOTO_KEY, NEXT_KEY);
  return chosen;
}

// Once this visit's photograph has loaded and the page is idle, choose the next
// visit's and download it in the same size and format, so the next visit
// finds it in the cache. Once per page load.
let warmed = false;
function warmNext(img: HTMLImageElement, current: number) {
  if (warmed || !img.currentSrc) return;
  warmed = true;
  const next = pickNext(current);
  if (next === current) return;
  const url = img.currentSrc.replace(/\/p\d+(?=[-.])/, `/${PHOTOS[next].src.match(/p\d+/)?.[0]}`);
  const run = () => {
    try {
      localStorage.setItem(NEXT_KEY, String(next));
    } catch {
      return;
    }
    const pre = new Image();
    pre.fetchPriority = "low";
    pre.src = url;
  };
  if ("requestIdleCallback" in window) requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 1500);
}

export default function Opening({ tagline }: { tagline: { text: string; source: string; href: string } }) {
  const [i, setI] = useState<number | null>(null);
  // The choice depends on this browser's past visits, so it's made after mounting.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setI(thisPhoto()), []);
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
          <picture key={p.src}>
            <source type="image/avif" srcSet={srcSet(p, "avif")} sizes={photoSizes(p)} />
            <img src={p.src} srcSet={srcSet(p)} sizes={photoSizes(p)} alt={p.alt} width={p.w} height={p.h} fetchPriority="high" draggable={false} onLoad={(e) => i !== null && warmNext(e.currentTarget, i)} ref={(el) => { if (el?.complete && i !== null) warmNext(el, i); }} />
          </picture>
        ) : null}
      </figure>
    </section>
  );
}
