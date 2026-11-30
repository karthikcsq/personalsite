import { baseUrl, cancelByAttendee, rescheduleByAttendee } from "@/lib/booking/service";
import { rateLimit } from "@/lib/booking/cache";
import { clientIp, errorResponse, noStore } from "../_http";

// POST /api/meet/manage { token, action: "cancel" | "reschedule", reason?, start?, timeZone? }
export async function POST(request: Request) {
  if (!(await rateLimit(`manage:${clientIp(request)}`, 20, 3600))) {
    return Response.json({ error: "Too many requests." }, { status: 429 });
  }
  let body: Record<string, string>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Bad request." }, { status: 400 });
  }
  try {
    const base = baseUrl(request);
    const b =
      body.action === "cancel"
        ? await cancelByAttendee(String(body.token ?? ""), String(body.reason ?? ""), base)
        : body.action === "reschedule"
          ? await rescheduleByAttendee(String(body.token ?? ""), String(body.start ?? ""), String(body.timeZone ?? ""), base)
          : null;
    if (!b) return Response.json({ error: "Unknown action." }, { status: 400 });
    return Response.json({ ok: true, booking: { start: b.start, end: b.end, status: b.status, location: b.location } }, { headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
