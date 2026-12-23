// What a player may leave on the wall in the game. Slurs are kept out; ordinary
// swearing is fine. Links, emails and phone numbers are kept out too, since
// strangers read these. No imports, so the tests can load it directly.

export const MAX_NOTE = 46;

// The slurs, as base64 JSON so they don't sit in the repository as plain text.
// `words` must match a whole word (plurals included); `inside` match anywhere.
const LIST = JSON.parse(
  atob(
    [
      "eyJ3b3JkcyI6IFsibmlnZ2VyIiwgIm5pZ2dhIiwgIm5pZ2dhaCIsICJuaWdsZXQiLCAibmlnZ2xldCIsICJuZWdyb2lkIiwgImZh",
      "ZyIsICJmYWdnb3QiLCAiZmFnb3QiLCAiZmFnZ3kiLCAiZHlrZSIsICJ0cmFubnkiLCAidHJhbm5pZSIsICJzaGVtYWxlIiwgImtp",
      "a2UiLCAiaHltaWUiLCAiaGVlYiIsICJ5aWQiLCAic3BpYyIsICJzcGljayIsICJ3ZXRiYWNrIiwgImJlYW5lciIsICJjaGluayIs",
      "ICJnb29rIiwgInppcHBlcmhlYWQiLCAic2xhbnRleWUiLCAiY29vbiIsICJqaWdhYm9vIiwgImppZ2dhYm9vIiwgInBpY2thbmlu",
      "bnkiLCAiZGFya2llIiwgInNhbWJvIiwgInBha2kiLCAicmFnaGVhZCIsICJ0b3dlbGhlYWQiLCAiY2FtZWxqb2NrZXkiLCAic2Fu",
      "ZG5pZ2dlciIsICJrYWZmaXIiLCAia2FmZmVyIiwgImd5cG8iLCAiZ2lwcG8iLCAicGlrZXkiLCAid29wIiwgImRhZ28iLCAicG9s",
      "YWNrIiwgImFibyIsICJyZXRhcmQiLCAicmV0YXJkZWQiLCAidGFyZCIsICJtb25nb2xvaWQiLCAibGFkeWJveSIsICJwb3JjaG1v",
      "bmtleSIsICJqdW5nbGVidW5ueSJdLCAiaW5zaWRlIjogWyJuaWdnZXIiLCAibmlnZ2EiLCAiZmFnZ290IiwgIndldGJhY2siLCAi",
      "dG93ZWxoZWFkIiwgInJhZ2hlYWQiLCAicG9yY2htb25rZXkiLCAianVuZ2xlYnVubnkiLCAic2FuZG5pZ2dlciIsICJqaWdhYm9v",
      "IiwgInppcHBlcmhlYWQiLCAiY2FtZWxqb2NrZXkiXX0=",
    ].join(""),
  ),
) as { words: string[]; inside: string[] };

const LEET: Record<string, string> = { "0": "o", "1": "i", "!": "i", "|": "i", "3": "e", "4": "a", "@": "a", "5": "s", $: "s", "7": "t", "9": "g" };
// Cyrillic and Greek letters that pass for Latin ones.
const ALIKE: Record<string, string> = { а: "a", е: "e", і: "i", о: "o", р: "p", с: "c", у: "y", х: "x", к: "k", ѕ: "s", ԁ: "d", ɡ: "g", α: "a", ε: "e", ι: "i", ο: "o", κ: "k", ν: "v" };

// Each letter may be stretched ("aaa" for "a"), but doubled letters must be there,
// so "con" is not taken for a word spelled with two o's.
const stretch = (w: string) => w.replace(/(.)\1*/g, (run, c: string) => `${c}{${run.length},}`);
const WORD = new RegExp(`^(?:${LIST.words.map(stretch).join("|")})(?:s|es|z)?$`);
const INSIDE = new RegExp(LIST.inside.map(stretch).join("|"));
const FINE = /snigger/g;

export function hasSlur(text: string): boolean {
  const plain = [...text.normalize("NFKD").replace(/[\u0300-\u036f\u200b-\u200f\u2060\ufeff]/g, "").toLowerCase()].map((c) => ALIKE[c] ?? c).join("");
  const words = plain.split(/\s+/).filter(Boolean);
  // letters typed one at a time ("a b c", "a.b.c") are read as one word
  const spelled: string[] = [];
  let run = "";
  for (const w of [...plain.split(/[^a-z0-9!|@$]+/), ""]) {
    if (w.length === 1) run += w;
    else {
      if (run.length > 2) spelled.push(run);
      run = "";
    }
  }
  const pieces = [...words.flatMap((w) => [w, ...w.split(/[-_/.,;:~]+/)]), ...spelled];
  for (const piece of pieces) {
    const bare = piece.replace(/[^a-z]/g, "");
    const trimmed = piece.replace(/^[^a-z0-9@$]+|[!?.,;:'"’”)]+$/g, "");
    for (const form of [bare, [...trimmed].map((c) => LEET[c] ?? c).join("").replace(/[^a-z]/g, "")]) {
      if (WORD.test(form) || INSIDE.test(form.replace(FINE, ""))) return true;
    }
    // a letter starred out: at least two real letters must be left to judge by
    if (/[*#]/.test(trimmed) && (trimmed.match(/[a-z]/g)?.length ?? 0) >= 2) {
      const re = new RegExp(`^${trimmed.replace(/[^a-z*#]/g, "").replace(/[*#]/g, "[a-z]")}$`);
      if (LIST.words.some((w) => re.test(w) || re.test(`${w}s`))) return true;
    }
  }
  return false;
}

const CONTACT = /https?:|www\.|\S@\S+\.\S|\b[a-z0-9-]+\.(com|net|org|io|co|gg|me|ai|dev|app|xyz|tv|ly|edu)\b/i;

/** The note as it will be shown, or null if it can't be kept. */
export function cleanNote(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 400) return null;
  const text = raw.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim();
  if (!text || [...text].length > MAX_NOTE || !/[\p{L}\p{N}]/u.test(text)) return null;
  if (CONTACT.test(text) || (text.match(/\d/g)?.length ?? 0) >= 7) return null;
  return hasSlur(text) ? null : text;
}
