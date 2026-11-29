import { isAdmin, makeOAuthState } from "@/lib/booking/auth";
import { consentUrl } from "@/lib/booking/google";
import { baseUrl } from "@/lib/booking/service";

// GET: sends Karthik to Google to connect his calendar.
export async function GET(request: Request) {
  if (!(await isAdmin())) return new Response("Unauthorized", { status: 401 });
  const url = consentUrl(`${baseUrl(request)}/api/meet/admin/google/callback`, makeOAuthState());
  if (!url) return new Response("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first.", { status: 503 });
  return Response.redirect(url, 302);
}
