import { rateLimit } from "@/lib/booking/cache";
import { cleanNote } from "@/lib/game/clean";
import { addNote, randomNotes } from "@/lib/game/notes";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };

// GET /api/game/notes?n=116: notes other players left, at random.
export async function GET(request: Request) {
  const n = Math.min(150, Math.max(1, Math.floor(Number(new URL(request.url).searchParams.get("n"))) || 100));
  try {
    return Response.json({ notes: await randomNotes(n) }, { headers });
  } catch (e) {
    console.error("[game] read failed", e);
    return Response.json({ notes: [] }, { status: 500, headers });
  }
}

// POST /api/game/notes { text, part }. The game doesn't wait for the answer.
export async function POST(request: Request) {
  if (Number(request.headers.get("content-length") ?? 0) > 1000) return Response.json({ ok: false }, { status: 413, headers });
  // The site only: other pages can't fill the wall from their visitors' browsers.
  const origin = request.headers.get("origin");
  if (origin && URL.parse(origin)?.host !== request.headers.get("host")) return Response.json({ ok: false }, { status: 403, headers });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!(await rateLimit(`game:${ip}`, 12, 600))) return Response.json({ ok: false }, { status: 429, headers });
  const body = (await request.json().catch(() => null)) as { text?: unknown; part?: unknown } | null;
  const text = cleanNote(body?.text);
  const part = Number(body?.part);
  if (!text || ![1, 5, 10].includes(part)) return Response.json({ ok: false }, { status: 422, headers });
  try {
    await addNote(text, part);
    return Response.json({ ok: true }, { headers });
  } catch (e) {
    console.error("[game] write failed", e);
    return Response.json({ ok: false }, { status: 500, headers });
  }
}
