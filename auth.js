// ISLA · inicio de sesión con Supabase (email + contraseña).
// Expone window.ISLA_READY: una promesa que se resuelve con la base de datos cuando hay sesión.
(function () {
  const cfg = window.ISLA_CONFIG || {};
  const esc = s => String((s==null?'':s)).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function overlay(html) {
    let o = document.getElementById('login');
    if (!o) { o = document.createElement('div'); o.id = 'login'; document.body.appendChild(o); }
    o.innerHTML = html;
    return o;
  }
  function hide() { const o = document.getElementById('login'); if (o) o.remove(); }

  const shell = inner => `<div class="lg-card">
    <div class="lg-brand"><svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c4 3 6 6.5 6 10a6 6 0 0 1-12 0c0-3.5 2-7 6-10z" fill="currentColor"/><path d="M12 9v12" stroke="var(--bg)" stroke-width="1.6" stroke-linecap="round"/></svg><span>ISLA</span></div>${inner}</div>`;

  window.ISLA_READY = new Promise(async resolve => {
    if (!cfg.url || !cfg.anonKey || !window.supabase) {
      overlay(shell(`<h2>Falta la configuración</h2><p class="mut">Rellena <b>config.js</b> con la URL y la clave pública (anon) de tu proyecto de Supabase.</p>`));
      return;
    }
    const sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
      // Sin bloqueo entre pestañas (Web Locks): en algunos Safari se quedaba esperando y la app no terminaba de cargar.
      lock: function (_name, _timeout, fn) { return fn(); } } });
    window.islaSB = sb;
    let done = false;
    let recovering = /type=recovery/.test(location.hash) || /type=recovery/.test(location.search);
    const go = async () => {
      if (done) return; done = true;
      const { data: m, error } = await sb.from('miembros').select('email').limit(1);
      if (!error && (!m || !m.length)) {
        const o = overlay(shell(`<h2>Sin acceso</h2><p class="mut">Este correo no está en la lista de miembros de ISLA. Pide que lo añadan en la tabla <b>miembros</b> de Supabase.</p><button class="btn ghost" id="lg-out" style="width:100%;margin-top:14px">Cerrar sesión</button>`));
        o.querySelector('#lg-out').addEventListener('click', () => window.islaLogout());
        return;
      }
      hide(); resolve(window.islaDB(sb));
    };

    // Formulario para poner una contraseña nueva (al llegar desde el correo de recuperación)
    const newPass = () => {
      const o = overlay(shell(`<h2>Nueva contraseña</h2><p class="mut">Escribe la contraseña nueva para tu cuenta de ISLA.</p>
        <form id="np-f"><label class="lbl" for="np-1">Contraseña nueva</label><input class="f" id="np-1" type="password" autocomplete="new-password" minlength="6" required>
        <label class="lbl" for="np-2">Repítela</label><input class="f" id="np-2" type="password" autocomplete="new-password" minlength="6" required>
        <div class="lg-msg mut" role="status"></div>
        <button class="btn co" style="width:100%;margin-top:14px">Guardar y entrar</button></form>`));
      const f = o.querySelector('#np-f'), a = o.querySelector('#np-1'), b = o.querySelector('#np-2'), m = o.querySelector('.lg-msg');
      const say = (t, err) => { m.textContent = t; m.className = 'lg-msg ' + (err ? 'err' : 'mut'); };
      f.addEventListener('submit', async e => {
        e.preventDefault();
        if (a.value.length < 6) { say('Tiene que tener al menos 6 caracteres.', true); return; }
        if (a.value !== b.value) { say('Las dos contraseñas no coinciden.', true); return; }
        say('Guardando…');
        const { error } = await sb.auth.updateUser({ password: a.value });
        if (error) { say(/different/i.test(error.message) ? 'Tiene que ser distinta de la anterior.' : 'No se pudo cambiar: ' + error.message, true); return; }
        recovering = false; history.replaceState(null, '', location.pathname); go();
      });
      setTimeout(() => a.focus(), 50);
    };

    sb.auth.onAuthStateChange((ev, session) => {
      if (ev === 'PASSWORD_RECOVERY') { recovering = true; newPass(); return; }
      if (session && !recovering) go();
    });
    const { data } = await sb.auth.getSession();
    if (recovering && data && data.session) { newPass(); return; }
    if (recovering) return; // el evento PASSWORD_RECOVERY mostrará el formulario
    if (data && data.session) { go(); return; }

    const form = (msg, isErr) => {
      const o = overlay(shell(`<h2>Hola</h2><p class="mut">Entra con tu correo para ver vuestra ISLA.</p>
        <form id="lg-f"><label class="lbl" for="lg-e">Correo</label><input class="f" id="lg-e" type="email" autocomplete="email" required>
        <label class="lbl" for="lg-p">Contraseña</label><input class="f" id="lg-p" type="password" autocomplete="current-password" minlength="6" required>
        <div class="lg-msg ${isErr ? 'err' : 'mut'}" role="status">${esc(msg || '')}</div>
        <button class="btn co" style="width:100%;margin-top:14px">Entrar</button>
        <button type="button" class="btn ghost" id="lg-new" style="width:100%;margin-top:8px">Es la primera vez: crear mi cuenta</button>
        <button type="button" class="btn ghost" id="lg-fgt" style="width:100%;margin-top:8px;border:0">¿Has olvidado la contraseña?</button></form>`));
      const f = o.querySelector('#lg-f'), em = o.querySelector('#lg-e'), pw = o.querySelector('#lg-p'), m = o.querySelector('.lg-msg');
      const say = (t, err) => { m.textContent = t; m.className = 'lg-msg ' + (err ? 'err' : 'mut'); };
      f.addEventListener('submit', async e => {
        e.preventDefault(); say('Entrando…');
        const { error } = await sb.auth.signInWithPassword({ email: em.value.trim(), password: pw.value });
        if (error) say(/confirm/i.test(error.message) ? 'Confirma primero tu correo con el enlace que te hemos enviado.' : 'Correo o contraseña incorrectos.', true);
      });
      o.querySelector('#lg-new').addEventListener('click', async () => {
        if (!em.value || pw.value.length < 6) { say('Escribe tu correo y una contraseña de al menos 6 caracteres.', true); return; }
        say('Creando cuenta…');
        const { data: r, error } = await sb.auth.signUp({ email: em.value.trim(), password: pw.value, options: { emailRedirectTo: location.origin + location.pathname } });
        if (error) { say(/registered/i.test(error.message) ? 'Ese correo ya tiene cuenta: pulsa Entrar.' : error.message, true); return; }
        if (!r.session) say('Te hemos enviado un correo para confirmar la cuenta. Ábrelo y después entra aquí.');
      });
      o.querySelector('#lg-fgt').addEventListener('click', async () => {
        const mail = em.value.trim();
        if (!mail) { say('Escribe primero tu correo y vuelve a pulsar «¿Has olvidado la contraseña?».', true); em.focus(); return; }
        say('Enviando correo…');
        const { error } = await sb.auth.resetPasswordForEmail(mail, { redirectTo: location.origin + location.pathname });
        if (error) { say(/rate|seconds/i.test(error.message) ? 'Espera un momento antes de pedir otro correo.' : 'No se pudo enviar: ' + error.message, true); return; }
        say('Te hemos enviado un correo a ' + mail + '. Abre el enlace desde este dispositivo para poner una contraseña nueva.');
      });
      setTimeout(() => em.focus(), 50);
    };
    form();
  });

  // Cambiar la contraseña estando dentro de la app
  window.islaChangePassword = async pw => { const { error } = await window.islaSB.auth.updateUser({ password: pw }); return error ? error.message : ''; };
  window.islaLogout = async () => { try { await window.islaSB.auth.signOut(); } catch (e) {} location.reload(); };
})();
