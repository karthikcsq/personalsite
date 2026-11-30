import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

// The dashboard has one user. MEET_ADMIN_PASSWORD unlocks it; the session is
// an HMAC-signed expiry in an httpOnly cookie, keyed by MEET_SECRET (falls
// back to the password, so changing the password signs everyone out).

export const SESSION_COOKIE = "meet_admin";
const SESSION_DAYS = 30;

function key() {
  const k = process.env.MEET_SECRET || process.env.MEET_ADMIN_PASSWORD;
  return k ? `meet:${k}` : null;
}

export function adminConfigured() {
  return Boolean(process.env.MEET_ADMIN_PASSWORD);
}

export function sign(value: string) {
  const k = key();
  if (!k) throw new Error("MEET_ADMIN_PASSWORD is not set");
  return createHmac("sha256", k).update(value).digest("base64url");
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function checkPassword(attempt: string) {
  const real = process.env.MEET_ADMIN_PASSWORD;
  if (!real) return false;
  // Compare digests so the lengths always match.
  const h = (s: string) => createHmac("sha256", "meet-pw").update(s).digest("hex");
  return safeEqual(h(attempt), h(real));
}

export function makeSession() {
  const exp = Date.now() + SESSION_DAYS * 86_400_000;
  return { value: `${exp}.${sign(`session:${exp}`)}`, maxAge: SESSION_DAYS * 86_400 };
}

export function validSession(value: string | undefined) {
  if (!value || !key()) return false;
  const [exp, sig] = value.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, sign(`session:${exp}`));
}

export async function isAdmin() {
  const store = await cookies();
  return validSession(store.get(SESSION_COOKIE)?.value);
}

/** Signed, expiring state for the Google OAuth round trip. */
export function makeOAuthState() {
  const nonce = `${Date.now() + 10 * 60_000}.${randomBytes(12).toString("base64url")}`;
  return `${nonce}.${sign(`oauth:${nonce}`)}`;
}

export function validOAuthState(state: string | null) {
  if (!state) return false;
  const parts = state.split(".");
  if (parts.length !== 3) return false;
  const [exp, rand, sig] = parts;
  if (Number(exp) < Date.now()) return false;
  return safeEqual(sig, sign(`oauth:${exp}.${rand}`));
}

/** An unguessable token for the attendee's manage link. */
export function newToken() {
  return randomBytes(24).toString("base64url");
}

export function newId(prefix: string) {
  return `${prefix}_${randomBytes(9).toString("base64url")}`;
}

/** Cloudflare Turnstile, when TURNSTILE_SECRET_KEY is set. Passes otherwise. */
export async function verifyTurnstile(token: string | undefined, ip: string | null) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
    });
    const json = (await res.json()) as { success: boolean };
    return json.success;
  } catch {
    return false;
  }
}
