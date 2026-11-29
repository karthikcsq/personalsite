import "server-only";
import { BookingError } from "@/lib/booking/service";

export function clientIp(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

export function errorResponse(e: unknown) {
  if (e instanceof BookingError) return Response.json({ error: e.message }, { status: e.status });
  console.error("[meet]", e);
  return Response.json({ error: "Something went wrong. Try again." }, { status: 500 });
}

export const noStore = { "Cache-Control": "private, no-store" };
