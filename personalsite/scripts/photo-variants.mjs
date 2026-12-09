// Makes the smaller copies the home page serves through srcset: for every
// public/media/photos/pNNN.webp, pNNN-h360.webp and pNNN-h720.webp (by height).
// Run after adding photos: node scripts/photo-variants.mjs
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const dir = path.join(process.cwd(), "public/media/photos");
const HEIGHTS = [360, 720];
for (const f of fs.readdirSync(dir).filter((f) => /^p\d+\.webp$/.test(f))) {
  for (const h of HEIGHTS) {
    const out = path.join(dir, f.replace(".webp", `-h${h}.webp`));
    if (fs.existsSync(out)) continue;
    await sharp(path.join(dir, f)).resize({ height: h, withoutEnlargement: true }).webp({ quality: 74 }).toFile(out);
  }
}
