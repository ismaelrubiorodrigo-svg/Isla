# ISLA — app del hogar (PWA)

Recetas con macros, menú semanal, lista de la compra, tareas de casa, agenda y cumpleaños.
Web estática + Supabase (base de datos, cuentas y tiempo real). Sin compilación: los archivos se publican tal cual.

```
index.html              la app
db.js                   capa de datos sobre Supabase (tiempo real)
auth.js                 inicio de sesión (correo + contraseña)
config.js               ← aquí van la URL y la clave pública de Supabase
sw.js, manifest…        para instalarla como app y que abra sin conexión
vendor/supabase.js      librería de Supabase (incluida, no depende de CDN)
supabase/schema.sql     tablas y reglas de seguridad
```

## Puesta en marcha (una sola vez, ~20 min)

### 1. Supabase (base de datos)
1. Crea una cuenta en https://supabase.com y un proyecto nuevo (región Europa, p. ej. Frankfurt o París). Guarda la contraseña de la base de datos.
2. En el proyecto: **SQL Editor → New query**, pega todo `supabase/schema.sql` y pulsa **Run**.
   - Ya incluye vuestros dos correos como miembros. Para añadir a alguien más: `insert into miembros (email, nombre) values ('correo@…', 'Nombre');`
3. **Authentication → Sign In / Providers → Email**: déjalo activado. Si preferís no tener que confirmar el correo al crear la cuenta, desactiva "Confirm email" (las reglas de seguridad ya impiden entrar a quien no sea miembro).
4. **Authentication → URL Configuration**: en *Site URL* pon la dirección final de la app (la de Vercel del paso 2).
5. **Project Settings → API** (o el botón **Connect**): copia la *Project URL* y la clave *anon / publishable* y pégalas en `config.js`.

### 2. GitHub + Vercel (alojamiento)
1. Crea una cuenta en https://github.com y un repositorio privado llamado `isla`. Sube todos los archivos de esta carpeta (botón *Add file → Upload files*, arrastrando la carpeta entera).
2. Crea una cuenta en https://vercel.com entrando con GitHub → **Add New → Project** → importa `isla` → **Deploy** (sin tocar nada: no hay compilación).
3. Te da una dirección tipo `https://isla-xxxx.vercel.app`. Esa es vuestra app. Ponla en Supabase (paso 1.4).
4. Cada vez que se cambie algo en el repositorio, Vercel publica la nueva versión sola en ~30 s.

### 3. Cuentas y datos
1. Abre la app → **"Es la primera vez: crear mi cuenta"** con tu correo y una contraseña. Lo mismo Carla con el suyo.
2. En la ISLA antigua (la de claude.ai): **Despensa → Exportar datos → Copiar**.
3. En la nueva: icono de persona arriba a la derecha → **Importar datos** → pegar → **Importar**.
4. En el iPhone / iPad: Safari → Compartir → **Añadir a pantalla de inicio**.

## Tiempo (AEMET)
El widget del tiempo de la pantalla Hoy usa Open-Meteo hasta que esté activa la función de AEMET; entonces cambia solo a AEMET.
1. Pide la clave gratuita en https://opendata.aemet.es/centrodedescargas/altaUsuario (llega por correo).
2. Supabase → **Edge Functions → Secrets** → añade `AEMET_API_KEY` con la clave.
3. Supabase → **Edge Functions → Deploy a new function → Via Editor** → nombre `tiempo` → pega `supabase/functions/tiempo/index.ts` → **Deploy**.

## Alexa (skill privada "nuestra isla")
"Alexa, dile a nuestra isla que añada leche y pan" · "Alexa, pregunta a nuestra isla qué hay en la lista" · "Alexa, pregunta a nuestra isla qué comemos hoy".
1. https://developer.amazon.com/alexa/console/ask (misma cuenta de Amazon que los Echo) → Create Skill: nombre *Isla*, idioma **Spanish (ES)**, tipo **Custom**, hosting **Provision your own** → plantilla **Start from scratch**.
2. Build → **Interaction Model → JSON Editor** → pegar `alexa/modelo-interaccion.json` → **Save** → **Build skill**.
3. Copiar el **Skill ID** (amzn1.ask.skill…) → Supabase → Edge Functions → Secrets → `ALEXA_SKILL_ID`.
4. Supabase → Edge Functions → nueva función `alexa` con `supabase/functions/alexa/index.ts` → Deploy → en sus ajustes, **desactivar "Enforce JWT verification"**.
5. Alexa console → **Endpoint** → HTTPS → `https://<proyecto>.supabase.co/functions/v1/alexa` → certificado: *wildcard certificate* → Save.
6. Pestaña **Test** → activar **Development**. Funciona en los Echo de esa cuenta.

## Pendiente (siguientes fases)
- **Calendario Isla**: función en Supabase que lee la dirección iCal secreta del calendario compartido (agenda del día y cumpleaños automáticos).
- **Alexa**: botones de rutinas (vía Voice Monkey / webhooks), avisos por voz y "Alexa, dile a Isla que añada…" con una skill propia.
- Tareas recurrentes con avisos, fotos de recetas, modo "qué cocino con lo que tengo".

## Botones de Ambiente (Alexa + Voice Monkey)
1. App Alexa → activar la skill **Voice Monkey**. Entrar en app.voicemonkey.io con la cuenta de Amazon.
2. En Voice Monkey → **Routine Triggers** → crear uno por escena (p. ej. `isla-peli`). Copiar su ID.
3. App Alexa → Rutinas → + → *Cuando ocurra*: Dispositivo inteligente → el trigger de Voice Monkey → *Alexa hará*: las luces.
4. Voice Monkey → API → copiar el token. Supabase → Edge Functions → Secrets → `VOICEMONKEY_TOKEN`.
5. Desplegar la función `escena` (supabase/functions/escena) con verificación JWT activada.
6. ISLA → Hoy → Ambiente → Configurar: nombre, icono e ID de cada trigger.

## Agenda (calendario Isla)
1. Google Calendar → Configuración → calendario «Isla» → «Dirección secreta en formato iCal» → copiar.
2. Supabase → Edge Functions → Secrets → `ISLA_ICAL_URL` = esa dirección (no compartirla).
3. Desplegar la función `agenda` (supabase/functions/agenda) con verificación JWT activada.
