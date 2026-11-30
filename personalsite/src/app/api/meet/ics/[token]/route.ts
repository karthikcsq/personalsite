import { buildIcs } from "@/lib/booking/engine";
import { getBookingForManage } from "@/lib/booking/service";

// GET /api/meet/ics/<token>: "Add to calendar" for the attendee.
export async function GET(_request: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const found = await getBookingForManage(token);
  if (!found) return new Response("Not found", { status: 404 });
  const { booking: b, config } = found;
  const ics = buildIcs({
    uid: b.id,
    title: `${b.title} with ${config.settings.hostName}`,
    start: Date.parse(b.start),
    end: Date.parse(b.end),
    location: b.location,
    organizer: config.settings.hostEmail ? { name: config.settings.hostName, email: config.settings.hostEmail } : undefined,
    cancelled: b.status === "cancelled" || b.status === "declined",
  });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="meeting.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
