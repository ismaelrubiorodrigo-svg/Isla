// ISLA · función "escena": lanza una rutina de Alexa a través de Voice Monkey.
// Solo responde a usuarios con sesión iniciada que estén en la tabla miembros.
// El token de Voice Monkey se guarda como secreto VOICEMONKEY_TOKEN, nunca en la app.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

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

    const { id, accion } = await req.json();
    const { data: cfg } = await sb.from("docs").select("data").eq("path", "config/escenas").maybeSingle();
    const esc = ((cfg?.data?.lista ?? []) as { id: string; device: string; deviceOff?: string }[]).find((e) => e.id === id);
    const device = accion === "off" ? esc?.deviceOff : esc?.device;
    if (!device) return json({ error: accion === "off" ? "Esta escena no tiene rutina de apagado" : "Escena no encontrada" }, 404);

    const token = Deno.env.get("VOICEMONKEY_TOKEN");
    if (!token) return json({ error: "Falta VOICEMONKEY_TOKEN" }, 500);
    const r = await fetch("https://api-v3.voicemonkey.io/trigger", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, device }),
    });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || out.success === false) return json({ error: "Voice Monkey: " + (out.message ?? r.status) }, 502);
    return json({ ok: true });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
