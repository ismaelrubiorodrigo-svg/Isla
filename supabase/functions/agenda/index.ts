// ISLA · función "agenda": lee el calendario compartido "Isla" de Google a través de su
// dirección secreta iCal (secreto ISLA_ICAL_URL) y devuelve los eventos de un intervalo.
// Solo responde a miembros con sesión iniciada. La URL secreta nunca llega a la app.
import { createClient } from "npm:@supabase/supabase-js@2";
import ICAL from "npm:ical.js@2.1.0";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

let cache: { t: number; ics: string } | null = null;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = await sb.auth.getUser(jwt);
    const email = u?.user?.email?.toLowerCase();
    if (!email) return json({ error: "Sin sesión" }, 401);
    const { data: m } = await sb.from("miembros").select("email").ilike("email", email).maybeSingle();
    if (!m) return json({ error: "No autorizado" }, 403);

    const url = Deno.env.get("ISLA_ICAL_URL");
    if (!url) return json({ error: "Falta ISLA_ICAL_URL" }, 500);
    const { desde, hasta } = await req.json(); // milisegundos (inicio y fin del día local)
    const d0 = Number(desde), d1 = Number(hasta);
    if (!d0 || !d1 || d1 <= d0 || d1 - d0 > 40 * 864e5) return json({ error: "Intervalo no válido" }, 400);

    if (!cache || Date.now() - cache.t > 5 * 60e3) {
      const r = await fetch(url);
      if (!r.ok) return json({ error: "No se pudo leer el calendario (" + r.status + ")" }, 502);
      cache = { t: Date.now(), ics: await r.text() };
    }
    const comp = new ICAL.Component(ICAL.parse(cache.ics));
    for (const tz of comp.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(tz);

    const out: unknown[] = [];
    const push = (ev: ICAL.Event, s: ICAL.Time, e: ICAL.Time) => {
      const allDay = s.isDate;
      const sMs = s.toJSDate().getTime(), eMs = e ? e.toJSDate().getTime() : sMs;
      if (allDay) {
        // fechas "flotantes": comparamos por fecha AAAA-MM-DD
        const sd = s.toString(), ed = e ? e.toString() : sd;
        const day = (ms: number) => new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
        const a = day(d0), b = day(d1 - 1);
        if (!(sd <= b && ed > a)) return;
        out.push({ summary: ev.summary || "", location: ev.location || "", status: "confirmed", start: { date: sd }, end: { date: ed } });
      } else {
        if (!(sMs < d1 && eMs > d0)) return;
        out.push({ summary: ev.summary || "", location: ev.location || "", status: "confirmed",
          start: { dateTime: new Date(sMs).toISOString() }, end: { dateTime: new Date(eMs).toISOString() } });
      }
    };
    const vevs = comp.getAllSubcomponents("vevent");
    const excs = vevs.filter((v) => v.hasProperty("recurrence-id")).map((v) => new ICAL.Event(v));
    for (const v of vevs) {
      const ev = new ICAL.Event(v);
      if (ev.isRecurring()) for (const x of excs) if (x.uid === ev.uid) ev.relateException(x);
      if ((v.getFirstPropertyValue("status") || "").toString().toUpperCase() === "CANCELLED") continue;
      if (ev.isRecurring()) {
        const it = ev.iterator();
        let n = 0, t: ICAL.Time | null;
        while ((t = it.next()) && n++ < 5000) {
          if (t.toJSDate().getTime() >= d1 + 864e5) break;
          const det = ev.getOccurrenceDetails(t);
          push(det.item, det.startDate, det.endDate);
        }
      } else if (!ev.isRecurrenceException()) {
        push(ev, ev.startDate, ev.endDate);
      }
    }
    return json({ ok: true, eventos: out });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
