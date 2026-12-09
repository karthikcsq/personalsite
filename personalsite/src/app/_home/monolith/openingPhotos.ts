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

export const PHOTO_KEY = "mo-photo";

// The frame is min(560px, 52vw) tall, 64vw on phones, and as wide as the photo's ratio makes it.
export function photoSizes(p: { w: number; h: number }): string {
  const r = (p.w / p.h).toFixed(3);
  return `(max-width: 640px) calc(64vw * ${r}), calc(min(560px, 52vw) * ${r})`;
}

// Picks a photograph at random, never the one shown last time, remembers it,
// and preloads it. Runs as soon as the HTML reaches it; the opening reads the
// choice from window.__moPhoto.
export function photoScript(): string {
  const list = PHOTOS.map((p) => ({ s: p.src, ss: srcSet(p), z: photoSizes(p) }));
  return `(function(){try{var P=${JSON.stringify(list)},k=${JSON.stringify(PHOTO_KEY)},l=-1;try{var r=localStorage.getItem(k);if(r!==null&&/^\\d+$/.test(r))l=+r}catch(e){}var i=Math.floor(Math.random()*P.length);if(P.length>1&&i===l)i=(i+1+Math.floor(Math.random()*(P.length-1)))%P.length;try{localStorage.setItem(k,String(i))}catch(e){}window.__moPhoto=i;var p=P[i],n=document.createElement("link");n.rel="preload";n.as="image";n.href=p.s;n.setAttribute("imagesrcset",p.ss);n.setAttribute("imagesizes",p.z);n.setAttribute("fetchpriority","high");document.head.appendChild(n)}catch(e){}})();`;
}
