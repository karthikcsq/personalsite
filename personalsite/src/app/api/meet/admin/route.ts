import { isAdmin } from "@/lib/booking/auth";
import { disconnectGoogle, googleStatus, listCalendars } from "@/lib/booking/google";
import { mailConfigured } from "@/lib/booking/mail";
import { getStore } from "@/lib/booking/store";
import {
  baseUrl, BookingError, hostAction, invalidateBusy, loadConfig,
  sanitizeEventType, sanitizeOoo, sanitizeSchedule, sanitizeSettings, type HostAction,
} from "@/lib/booking/service";
import { errorResponse, noStore } from "../_http";

// The dashboard's API. GET returns everything; POST { op, ... } changes one thing.

export async function GET() {
  if (!(await isAdmin())) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const store = getStore();
    const [config, bookings, google] = await Promise.all([loadConfig(store), store.allBookings(), googleStatus()]);
    let calendars: { id: string; summary: string; primary?: boolean }[] = [];
    if (google.connected) calendars = await listCalendars().catch(() => []);
    return Response.json(
      {
        ...config,
        bookings,
        status: { store: store.kind, google, calendars, email: mailConfigured() },
      },
      { headers: noStore },
    );
  } catch (e) {
    return errorResponse(e);
  }
}

export async function POST(request: Request) {
  if (!(await isAdmin())) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { op?: string; data?: Record<string, unknown>; id?: string; action?: string; message?: string };
  const store = getStore();
  try {
    const config = await loadConfig(store);
    const data = body.data ?? {};
    switch (body.op) {
      case "saveEventType": {
        const et = sanitizeEventType(data, config);
        await store.putDoc("eventType", et.id, et);
        return Response.json({ ok: true, eventType: et });
      }
      case "deleteEventType":
        await store.deleteDoc("eventType", String(body.id));
        return Response.json({ ok: true });
      case "saveSchedule": {
        const s = sanitizeSchedule(data);
        await store.putDoc("schedule", s.id, s);
        await invalidateBusy();
        return Response.json({ ok: true, schedule: s });
      }
      case "deleteSchedule": {
        const id = String(body.id);
        const users = config.eventTypes.filter((e) => e.scheduleId === id);
        if (users.length) throw new BookingError(`In use by ${users.map((u) => u.title).join(", ")}. Move those links first.`);
        if (config.schedules.length <= 1) throw new BookingError("Keep at least one set of working hours.");
        await store.deleteDoc("schedule", id);
        return Response.json({ ok: true });
      }
      case "saveOoo": {
        const o = sanitizeOoo(data);
        await store.putDoc("ooo", o.id, o);
        return Response.json({ ok: true, ooo: o });
      }
      case "deleteOoo":
        await store.deleteDoc("ooo", String(body.id));
        return Response.json({ ok: true });
      case "saveSettings": {
        const s = sanitizeSettings(data);
        await store.putDoc("settings", "main", s);
        await invalidateBusy();
        return Response.json({ ok: true, settings: s });
      }
      case "booking": {
        const actions: HostAction[] = ["approve", "decline", "cancel", "request_reschedule"];
        if (!actions.includes(body.action as HostAction)) throw new BookingError("Unknown action.");
        const b = await hostAction(String(body.id), body.action as HostAction, String(body.message ?? ""), baseUrl(request));
        return Response.json({ ok: true, booking: b });
      }
      case "disconnectGoogle":
        await disconnectGoogle();
        return Response.json({ ok: true });
      case "refreshBusy":
        await invalidateBusy();
        return Response.json({ ok: true });
      default:
        throw new BookingError("Unknown op.");
    }
  } catch (e) {
    return errorResponse(e);
  }
}
