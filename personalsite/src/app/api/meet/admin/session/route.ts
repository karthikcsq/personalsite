import { cookies } from "next/headers";
import { adminConfigured, checkPassword, makeSession, SESSION_COOKIE } from "@/lib/booking/auth";
import { rateLimit } from "@/lib/booking/cache";
import { clientIp } from "../../_http";

// POST signs in with { password }; DELETE signs out.
export async function POST(request: Request) {
  if (!adminConfigured()) return Response.json({ error: "Set MEET_ADMIN_PASSWORD first." }, { status: 503 });
  if (!(await rateLimit(`login:${clientIp(request)}`, 10, 900))) {
    return Response.json({ error: "Too many attempts. Wait a few minutes." }, { status: 429 });
  }
  const { password } = (await request.json().catch(() => ({}))) as { password?: string };
  if (!password || !checkPassword(password)) return Response.json({ error: "Wrong password." }, { status: 401 });
  const session = makeSession();
  (await cookies()).set(SESSION_COOKIE, session.value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: session.maxAge,
  });
  return Response.json({ ok: true });
}

export async function DELETE() {
  (await cookies()).delete(SESSION_COOKIE);
  return Response.json({ ok: true });
}
