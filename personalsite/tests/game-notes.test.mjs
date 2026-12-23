import test from "node:test";
import assert from "node:assert/strict";
import { cleanNote, hasSlur } from "../src/lib/game/clean.ts";

// Slurs are encoded here for the same reason they are in clean.ts.
const d = (s) => Buffer.from(s, "base64").toString();
const N = d("bmlnZ2Vy"), F = d("ZmFnZ290"), R = d("cmV0YXJk"), K = d("a2lrZQ==");

test("slurs are kept out, however they are dressed up", () => {
  for (const t of [N, N.toUpperCase(), `you ${N}s`, `${F}!`, [...N].join(" "), [...F].join("."), "n1gg3r", "f4gg0t", N.replace("i", "*"), `${F.slice(0, 1)}*${F.slice(2)}`, N.replace("i", "iiii"), N.replace("e", "е"), `x${N}x`, `${R}ed`, `${K}s`, "nígger", `hi-${K}`])
    assert.equal(hasSlur(t), true, t);
});

test("swearing and innocent words are fine", () => {
  for (const t of ["fuck this exam", "shit", "what the f*ck", "f** this", "bullsh*t", "bitch please", "asshole", "damn", "Niger", "Nigeria", "snigger", "raccoon", "spice", "cook", "cocoon", "about", "tardy", "Scunthorpe", "therapist", "is a b c the answer", "7193", "page 7 is gone", "keep going", "kick", "flag", "dago bert".slice(5), "hello??", "who has string", "i am a fan", "con", "cons", "shenanigans", "sniggering", "coop", "Finnegan", "go home"])
    assert.equal(hasSlur(t), false, t);
});

test("notes are tidied, and links and contact details refused", () => {
  assert.equal(cleanNote("  keep \n going  "), "keep going");
  for (const t of ["", "   ", "???", "x".repeat(47), "see example.com", "https://a.b", "me@example.com", "call 765 555 0134", 7, null]) assert.equal(cleanNote(t), null, String(t));
  assert.equal(cleanNote("ça va? 你好"), "ça va? 你好");
});
