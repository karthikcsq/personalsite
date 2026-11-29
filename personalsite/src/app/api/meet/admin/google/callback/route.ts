import { isAdmin, validOAuthState } from "@/lib/booking/auth";
import { exchangeCode } from "@/lib/booking/google";
import { baseUrl } from "@/lib/booking/service";

// GET: Google sends Karthik back here with a code; save the refresh token.
export async function GET(request: Request) {
  const base = baseUrl(request);
  const q = new URL(request.url).searchParams;
  if (!(await isAdmin()) || !validOAuthState(q.get("state"))) return new Response("Unauthorized", { status: 401 });
  const code = q.get("code");
  if (!code) return Response.redirect(`${base}/meet/admin?google=denied`, 302);
  try {
    await exchangeCode(code, `${base}/api/meet/admin/google/callback`);
    return Response.redirect(`${base}/meet/admin?google=connected`, 302);
  } catch (e) {
    console.error("[meet]", e);
    return Response.redirect(`${base}/meet/admin?google=failed`, 302);
  }
}
