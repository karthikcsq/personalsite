"use client";

// The first screen: the tagline in ink with the player under it, then one of
// Karthik's photographs set into the page beneath them, a different one, at
// random, on each visit. The frame keeps one height, so a vertical photo stands narrow
// and a horizontal one wide, and nothing below it moves.
import { useEffect, useState } from "react";
import Go from "./Go";
import Overture from "./Overture";
import st from "../studio/studio.module.css";
import s from "./monolith.module.css";

const PHOTOS = [
  { src: "/media/photos/p025.webp", w: 1400, h: 1050, alt: "Karthik and a friend on a ridge below the snow-capped summit of Kilimanjaro" },
  { src: "/media/photos/p056.webp", w: 1050, h: 1400, alt: "The Golden Gate Bridge with San Francisco behind it" },
  { src: "/media/photos/p021.webp", w: 1400, h: 788, alt: "Karthik with two guides on the snowy summit of Kilimanjaro" },
  { src: "/media/photos/p038.webp", w: 1050, h: 1400, alt: "The sun setting behind acacia trees on the savanna" },
  { src: "/media/photos/p031.webp", w: 1400, h: 1050, alt: "Two elephants and a calf walking through tall grass" },
  { src: "/media/photos/p047.webp", w: 1050, h: 1400, alt: "A flamingo standing on one leg in still water" },
  { src: "/media/photos/p011.webp", w: 1400, h: 1050, alt: "Waves breaking over black lava rock in Hawaii" },
  { src: "/media/photos/p036.webp", w: 1050, h: 1400, alt: "A cheetah standing in golden grass under a grey sky" },
  { src: "/media/photos/p002.webp", w: 1050, h: 1400, alt: "A brick street between white colonial buildings and palms in Panama City" },
  { src: "/media/photos/p034.webp", w: 1050, h: 1400, alt: "A grey crowned crane and its chick on a muddy bank" },
];

// Each visit shows a photograph chosen at random, never the same one twice in a
// row. Chosen once per page load, so coming back to the home page within a
// visit keeps the same one.
let chosen: number | null = null;
function nextPhoto(): number {
  if (chosen === null) chosen = pick();
  return chosen;
}
function pick(): number {
  let last = -1;
  try {
    const raw = localStorage.getItem("mo-photo");
    if (raw !== null && /^\d+$/.test(raw)) last = Number(raw);
  } catch {}
  let i = Math.floor(Math.random() * PHOTOS.length);
  if (PHOTOS.length > 1 && i === last) i = (i + 1 + Math.floor(Math.random() * (PHOTOS.length - 1))) % PHOTOS.length;
  try {
    localStorage.setItem("mo-photo", String(i));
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
          <img key={p.src} src={p.src} alt={p.alt} width={p.w} height={p.h} fetchPriority="high" draggable={false} />
        ) : null}
      </figure>
    </section>
  );
}
