// ISLA · función "alexa": recibe las peticiones de la skill de Alexa y lee/escribe en la base de datos.
// Secretos: ALEXA_SKILL_ID (el ID de vuestra skill). SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo.
// IMPORTANTE: desplegar con "Enforce JWT verification" DESACTIVADO (Alexa no envía sesión de Supabase).
import { createClient } from "npm:@supabase/supabase-js@2";

const SKILL_ID = Deno.env.get("ALEXA_SKILL_ID") ?? "";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const DK = ["dom", "lun", "mar", "mie", "jue", "vie", "sab"];
const pad = (n: number) => String(n).padStart(2, "0");
function hoyMadrid() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  const d = new Date(Date.UTC(+p.year, +p.month - 1, +p.day));
  const wd = d.getUTCDay();
  const mon = new Date(d); mon.setUTCDate(d.getUTCDate() - ((wd + 6) % 7));
  return { dk: DK[wd], semana: `${mon.getUTCFullYear()}-${pad(mon.getUTCMonth() + 1)}-${pad(mon.getUTCDate())}` };
}
const xml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" }[c]!));
function say(text: string, end = true, reprompt?: string) {
  const r: any = { version: "1.0", response: { outputSpeech: { type: "SSML", ssml: `<speak>${xml(text)}</speak>` }, shouldEndSession: end } };
  if (reprompt) r.response.reprompt = { outputSpeech: { type: "SSML", ssml: `<speak>${xml(reprompt)}</speak>` } };
  return new Response(JSON.stringify(r), { headers: { "content-type": "application/json" } });
}
const lista = (xs: string[]) => xs.length <= 1 ? (xs[0] || "") : xs.slice(0, -1).join(", ") + " y " + xs[xs.length - 1];

async function getDoc(path: string) {
  const { data } = await sb.from("docs").select("data").eq("path", path).maybeSingle();
  return data?.data ?? null;
}
async function setDoc(path: string, data: unknown) {
  const { error } = await sb.from("docs").upsert({ path, col: path.slice(0, path.lastIndexOf("/")), data, updated_at: new Date().toISOString() });
  if (error) throw error;
}

async function anadir(producto: string) {
  const items = producto.split(/,|\s+y\s+|\s+e\s+/i).map((s) => s.trim()).filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1));
  if (!items.length) return say("¿Qué quieres que añada a la lista?", false, "Dime qué falta, por ejemplo: leche.");
  const { semana } = hoyMadrid();
  const path = `compra/${semana}`;
  const doc = (await getDoc(path)) || {};
  const extras = Array.isArray(doc.extras) ? doc.extras : [];
  const ya = new Set(extras.filter((x: any) => !x.ok).map((x: any) => String(x.t).toLowerCase()));
  const nuevos = items.filter((t) => !ya.has(t.toLowerCase()));
  await setDoc(path, { ...doc, marcados: doc.marcados || {}, extras: extras.concat(nuevos.map((t) => ({ t, ok: false, por: "alexa" }))) });
  if (!nuevos.length) return say(`${lista(items)} ya estaba en la lista.`);
  return say(`Hecho, he añadido ${lista(nuevos)} a la lista de la compra.`);
}

async function leerCompra() {
  const { semana } = hoyMadrid();
  const doc = (await getDoc(`compra/${semana}`)) || {};
  const pend = (doc.extras || []).filter((x: any) => !x.ok).map((x: any) => String(x.t));
  if (!pend.length) return say("En la lista no hay nada apuntado a mano. Los ingredientes del menú de la semana los tienes en la app.");
  return say(`En la lista tienes ${lista(pend.slice(0, 15))}${pend.length > 15 ? `, y ${pend.length - 15} cosas más` : ""}. Los ingredientes del menú los tienes en la app.`);
}

async function menuHoy() {
  const { semana, dk } = hoyMadrid();
  const menu = await getDoc(`menu/${semana}`);
  const dia = menu?.dias?.[dk] || {};
  const nombres = async (its: any[] = []) => {
    const out: string[] = [];
    for (const it of its) { const r = await getDoc(`recetas/${it.r}`); if (r?.nombre) out.push(r.nombre); }
    return out;
  };
  const [des, com, cen] = await Promise.all([nombres(dia.desayuno), nombres(dia.comida), nombres(dia.cena)]);
  const partes = [];
  if (des.length) partes.push(`de desayuno ${lista(des)}`);
  if (com.length) partes.push(`para comer ${lista(com)}`);
  if (cen.length) partes.push(`para cenar ${lista(cen)}`);
  if (!partes.length) return say("Hoy no hay nada planificado en el menú.");
  return say(`Hoy hay ${lista(partes)}.`);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ISLA · Alexa", { status: 200 });
  let body: any;
  try { body = await req.json(); } catch { return new Response("bad request", { status: 400 }); }
  const appId = body?.context?.System?.application?.applicationId || body?.session?.application?.applicationId;
  if (!SKILL_ID || appId !== SKILL_ID) return new Response("forbidden", { status: 403 });
  const ts = Date.parse(body?.request?.timestamp || "");
  if (!ts || Math.abs(Date.now() - ts) > 150000) return new Response("stale", { status: 400 });

  const r = body.request;
  try {
    if (r.type === "LaunchRequest") return say("Hola, soy Isla. Puedes decirme: añade leche, qué hay en la lista, o qué comemos hoy.", false, "¿Qué necesitas?");
    if (r.type === "SessionEndedRequest") return new Response(JSON.stringify({ version: "1.0", response: {} }), { headers: { "content-type": "application/json" } });
    if (r.type === "IntentRequest") {
      const name = r.intent?.name;
      if (name === "AnadirCompraIntent") return await anadir(String(r.intent?.slots?.producto?.value || ""));
      if (name === "LeerCompraIntent") return await leerCompra();
      if (name === "MenuHoyIntent") return await menuHoy();
      if (name === "AMAZON.HelpIntent") return say("Puedes decirme: añade huevos y pan, qué hay en la lista, o qué comemos hoy.", false, "¿Qué necesitas?");
      if (name === "AMAZON.StopIntent" || name === "AMAZON.CancelIntent" || name === "AMAZON.NavigateHomeIntent") return say("Hasta luego.");
      return say("No te he entendido. Prueba con: añade leche a la lista.", false, "¿Qué necesitas?");
    }
    return say("No te he entendido.");
  } catch (e) {
    console.error(e);
    return say("Ha habido un problema con Isla. Inténtalo en un momento.");
  }
});
