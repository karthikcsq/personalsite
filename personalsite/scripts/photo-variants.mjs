// Makes the copies the home page serves through srcset. For every
// public/media/photos/pNNN.webp: pNNN-h360.webp and pNNN-h720.webp (by
// height), and AVIF versions of those and of the full size (pNNN.avif), which
// browsers that read AVIF fetch instead, at about half the bytes.
// Run after adding photos: node scripts/photo-variants.mjs
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const dir = path.join(process.cwd(), "public/media/photos");
const HEIGHTS = [360, 720];
const make = async (src, out, h, format) => {
  if (fs.existsSync(out)) return;
  let img = sharp(src);
  if (h) img = img.resize({ height: h, withoutEnlargement: true });
  await (format === "avif" ? img.avif({ quality: 50, effort: 6 }) : img.webp({ quality: 74 })).toFile(out);
};
for (const f of fs.readdirSync(dir).filter((f) => /^p\d+\.webp$/.test(f))) {
  const src = path.join(dir, f);
  const base = path.join(dir, f.replace(".webp", ""));
  for (const h of HEIGHTS) {
    await make(src, `${base}-h${h}.webp`, h, "webp");
    await make(src, `${base}-h${h}.avif`, h, "avif");
  }
  await make(src, `${base}.avif`, null, "avif");
}
