import { availability } from "@/lib/booking/service";
import { rateLimit } from "@/lib/booking/cache";
import { clientIp, errorResponse, noStore } from "../_http";

// GET /api/meet/slots?slug=30min&from=ISO&to=ISO[&token=manageToken]
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  if (!(await rateLimit(`slots:${clientIp(request)}`, 120, 60))) {
    return Response.json({ error: "Too many requests." }, { status: 429 });
  }
  const from = Date.parse(q.get("from") ?? "");
  const to = Date.parse(q.get("to") ?? "");
  if (!q.get("slug") || !Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
    return Response.json({ error: "slug, from and to are required." }, { status: 400 });
  }
  try {
    const slots = await availability(q.get("slug")!, from, to, q.get("token") ?? undefined);
    return Response.json({ slots }, { headers: noStore });
  } catch (e) {
    return errorResponse(e);
  }
}
