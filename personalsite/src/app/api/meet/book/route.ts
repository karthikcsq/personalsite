import { baseUrl, createBooking } from "@/lib/booking/service";
import { rateLimit } from "@/lib/booking/cache";
import { verifyTurnstile } from "@/lib/booking/auth";
import { clientIp, errorResponse, noStore } from "../_http";

// POST /api/meet/book
export async function POST(request: Request) {
  const ip = clientIp(request);
  if (!(await rateLimit(`book:${ip}`, 8, 3600))) {
    return Response.json({ error: "Too many bookings from here. Try again later." }, { status: 429 });
  }
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Bad request." }, { status: 400 });
  }
  // Honeypot: a field people never see. Pretend it worked.
  if (body.website) return Response.json({ ok: true }, { headers: noStore });
  if (!(await verifyTurnstile(body.turnstileToken as string | undefined, ip))) {
    return Response.json({ error: "Couldn't verify you're human. Reload and try again." }, { status: 400 });
  }
  const email = String(body.email ?? "").toLowerCase();
  if (email && !(await rateLimit(`book-email:${email}`, 5, 86400))) {
    return Response.json({ error: "Too many bookings for this email today." }, { status: 429 });
  }
  try {
    const b = await createBooking(
      {
        slug: String(body.slug ?? ""),
        start: String(body.start ?? ""),
        timeZone: String(body.timeZone ?? ""),
        name: String(body.name ?? ""),
        email,
        guests: Array.isArray(body.guests) ? (body.guests as string[]) : [],
        answers: (body.answers ?? {}) as Record<string, string>,
        notes: typeof body.notes === "string" ? body.notes : undefined,
      },
      baseUrl(request),
    );
    return Response.json(
      { ok: true, booking: { start: b.start, end: b.end, status: b.status, location: b.location, manageToken: b.manageToken } },
      { headers: noStore },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
