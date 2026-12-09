// The opening's photographs, shared by the opening (a client component) and
// the inline script in the home page that starts the chosen one downloading
// before any JavaScript bundle has loaded.
import { srcSet } from "./trips";

export const PHOTOS = [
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

// The photograph shown last, and the one already chosen (and downloaded in the
// background) for the next visit.
export const PHOTO_KEY = "mo-photo";
export const NEXT_KEY = "mo-photo-next";

// The frame is min(560px, 52vw) tall, 64vw on phones, and as wide as the photo's ratio makes it.
export function photoSizes(p: { w: number; h: number }): string {
  const r = (p.w / p.h).toFixed(3);
  return `(max-width: 640px) calc(64vw * ${r}), calc(min(560px, 52vw) * ${r})`;
}

// Picks this visit's photograph, remembers it and preloads its AVIF copy
// (browsers that can't read AVIF skip the preload and fetch the WebP when the
// image renders). It takes the one chosen for this visit last time, which is
// usually already in the browser's cache, or else one at random that isn't the
// last one shown. Runs as soon as the HTML reaches it; the opening reads the
// choice from window.__moPhoto and uses the same rule when the script didn't run.
export function photoScript(): string {
  const list = PHOTOS.map((p) => ({ s: p.src.replace(/\.webp$/, ".avif"), ss: srcSet(p, "avif"), z: photoSizes(p) }));
  return `(function(){try{var P=${JSON.stringify(list)},i=(${choosePhoto.toString()})(P.length,${JSON.stringify(PHOTO_KEY)},${JSON.stringify(NEXT_KEY)});window.__moPhoto=i;var p=P[i],n=document.createElement("link");n.rel="preload";n.as="image";n.href=p.s;n.setAttribute("imagesrcset",p.ss);n.setAttribute("imagesizes",p.z);n.type="image/avif";n.setAttribute("fetchpriority","high");document.head.appendChild(n)}catch(e){}})();`;
}

// Kept free of outside references: it's also serialised into the inline script.
export function choosePhoto(count: number, lastKey: string, nextKey: string): number {
  let last = -1, next = -1;
  try {
    const a = localStorage.getItem(lastKey), b = localStorage.getItem(nextKey);
    if (a !== null && /^\d+$/.test(a)) last = +a;
    if (b !== null && /^\d+$/.test(b)) next = +b;
  } catch {}
  let i = next >= 0 && next < count && next !== last ? next : Math.floor(Math.random() * count);
  if (count > 1 && i === last) i = (i + 1 + Math.floor(Math.random() * (count - 1))) % count;
  try {
    localStorage.setItem(lastKey, String(i));
    localStorage.removeItem(nextKey);
  } catch {}
  return i;
}

// Another photograph for the next visit, never this one.
export function pickNext(current: number): number {
  if (PHOTOS.length < 2) return current;
  return (current + 1 + Math.floor(Math.random() * (PHOTOS.length - 1))) % PHOTOS.length;
}
