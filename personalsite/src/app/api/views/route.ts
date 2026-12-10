import { isAdmin } from "@/lib/booking/auth";
import { rateLimit } from "@/lib/booking/cache";
import { cleanPath, deviceOf, isBot, sourceOf } from "@/lib/views/clean";
import { recordHit } from "@/lib/views/store";
import { clientIp } from "../meet/_http";

// The view counter's beacon (src/app/components/ViewTracker.tsx). Each call is
// { id, path, ref?, src?, ms, depth }: the first records the view, later ones
// with the same id update how long the visitor was active and how far they
// scrolled. Always answers 204 so the page never cares.

const done = () => new Response(null, { status: 204 });

export async function POST(request: Request) {
  const ua = request.headers.get("user-agent") ?? "";
  if (isBot(ua)) return done();

  // Only this site's pages may report views.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin && host) {
    try {
      if (new URL(origin).host !== host) return done();
    } catch {
      return done();
    }
  }

  // sendBeacon posts text/plain, so parse the body by hand.
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(await request.text());
  } catch {
    return done();
  }
  if (!body || typeof body !== "object") return done();

  const id = typeof body.id === "string" && /^[A-Za-z0-9-]{16,64}$/.test(body.id) ? body.id : null;
  const path = cleanPath(body.path);
  if (!id || !path) return done();

  // Karthik's own visits don't count once he has signed in to /admin.
  if (await isAdmin()) return done();

  const ip = clientIp(request);
  if (!(await rateLimit(`views:${ip}`, 120, 60))) return done();

  try {
    await recordHit({
      id,
      path,
      ip,
      ua,
      source: sourceOf(body.ref, body.src, host),
      country: request.headers.get("x-vercel-ip-country"),
      device: deviceOf(ua),
      engagedMs: Number(body.ms) || 0,
      depth: Number(body.depth) || 0,
    });
  } catch (e) {
    console.error("[views]", e);
  }
  return done();
}
