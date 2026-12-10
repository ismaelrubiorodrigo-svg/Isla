// ISLA · función "tiempo": predicción de AEMET para Burgos (municipio INE 09059).
// La clave de AEMET se guarda como secreto en Supabase (AEMET_API_KEY), nunca en la app.
const MUNICIPIO = "09059";
const KEY = Deno.env.get("AEMET_API_KEY") ?? "";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

async function aemet(path: string) {
  const r = await fetch(`https://opendata.aemet.es/opendata/api/${path}`, { headers: { api_key: KEY, accept: "application/json" } });
  const meta = await r.json();
  if (!meta.datos) throw new Error(meta.descripcion || `AEMET ${r.status}`);
  const d = await fetch(meta.datos);
  const txt = new TextDecoder("iso-8859-15").decode(await d.arrayBuffer());
  return JSON.parse(txt);
}

// Código de cielo de AEMET ("11", "12n", "43"…) → tipo de icono
function tipo(code: string) {
  const n = parseInt(String(code || "").replace(/\D/g, ""), 10);
  if (!n) return "nubes";
  if (n === 11) return "sol";
  if (n === 12 || n === 13 || n === 17) return "pocas";
  if (n >= 14 && n <= 16) return "nubes";
  if ((n >= 23 && n <= 26) || (n >= 43 && n <= 46)) return "lluvia";
  if ((n >= 33 && n <= 36) || (n >= 71 && n <= 74)) return "nieve";
  if ((n >= 51 && n <= 54) || (n >= 61 && n <= 64)) return "tormenta";
  if (n >= 81 && n <= 83) return "niebla";
  return "nubes";
}

function ahoraMadrid() {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: p.hour };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (!KEY) throw new Error("Falta el secreto AEMET_API_KEY");
    const [diaria, horaria] = await Promise.all([
      aemet(`prediccion/especifica/municipio/diaria/${MUNICIPIO}`),
      aemet(`prediccion/especifica/municipio/horaria/${MUNICIPIO}`),
    ]);
    const { fecha, hora } = ahoraMadrid();

    // Ahora: la hora actual de la predicción horaria
    const hd = (horaria[0]?.prediccion?.dia || []).find((d: any) => String(d.fecha).startsWith(fecha)) || horaria[0]?.prediccion?.dia?.[0];
    const at = (arr: any[]) => (arr || []).find((x) => x.periodo === hora) || (arr || []).find((x) => x.value !== "") || {};
    const cielo = at(hd?.estadoCielo);
    const temp = at(hd?.temperatura);
    const sens = at(hd?.sensTermica);
    const h = parseInt(hora, 10);
    const ahora = {
      t: Math.round(Number(temp.value)),
      st: Math.round(Number(sens.value ?? temp.value)),
      k: tipo(cielo.value),
      d: cielo.descripcion || "",
      noche: String(cielo.value || "").endsWith("n") || h < 8 || h >= 19,
    };

    // Próximos días: predicción diaria
    const dias = (diaria[0]?.prediccion?.dia || []).slice(0, 5).map((d: any) => {
      const ec = (d.estadoCielo || []).find((x: any) => x.periodo === "00-24" && x.value) || (d.estadoCielo || []).find((x: any) => x.value) || {};
      const ll = Math.max(0, ...(d.probPrecipitacion || []).map((x: any) => Number(x.value) || 0));
      return { f: String(d.fecha).slice(0, 10), max: d.temperatura?.maxima, min: d.temperatura?.minima, k: tipo(ec.value), d: ec.descripcion || "", ll };
    });

    return new Response(JSON.stringify({ fuente: "AEMET", ahora, dias, actualizado: Date.now() }), {
      headers: { ...CORS, "content-type": "application/json", "cache-control": "max-age=900" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String((e as Error).message || e) }), { status: 502, headers: { ...CORS, "content-type": "application/json" } });
  }
});
