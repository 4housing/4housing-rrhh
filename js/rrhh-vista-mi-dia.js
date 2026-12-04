/* RRHH · «Mi día» (pantalla del operario, pensada para el celular). Config pública: la anon/publishable es pública; no hay secretos acá. */
(function () {
  'use strict';
  const CONFIG = { SUPABASE_URL: 'https://wcpkpwxhqdcdljfwzcmy.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_08decRYdCRUdtO5zogvJVg_VEBCN9pf' };
  const M = window.RRHHMiDia, main = document.getElementById('md-main'), salir = document.getElementById('md-salir');
  // Sesión PROPIA de esta pantalla (storageKey distinta): si en el mismo celular está abierta otra app del portal con una cuenta de personal, no se mezclan ni se cierran entre sí.
  const sb = window.__SB || window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { storageKey: 'sb-4housing-mi-dia' } });
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hoyIso = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };

  function pintarLogin(msg) {
    salir.hidden = true;
    main.innerHTML = '<h2>Ingresá</h2><form id="md-form" autocomplete="on"><label for="md-leg">Legajo</label><input id="md-leg" inputmode="numeric" autocomplete="username" required>'
      + '<label for="md-clave">Clave</label><input id="md-clave" type="password" autocomplete="current-password" required><button class="btn" type="submit">Entrar</button></form>'
      + '<div class="err" id="md-err">' + esc(msg || '') + '</div><p class="nota">Si no tenés clave o te la olvidaste, pedísela a RRHH.</p>';
    document.getElementById('md-form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const leg = document.getElementById('md-leg').value.trim(), clave = document.getElementById('md-clave').value, err = document.getElementById('md-err');
      const e = M.validarIngreso(leg, clave); if (e.length) { err.textContent = e.join(' '); return; }
      err.textContent = 'Entrando…';
      const { error } = await sb.auth.signInWithPassword({ email: M.emailDe(leg), password: clave });
      if (error) { err.textContent = 'Legajo o clave incorrectos.'; return; }
      await pintarDia();
    });
  }

  async function pintarDia() {
    salir.hidden = false;
    main.innerHTML = '<p class="nota">Cargando…</p>';
    // Prueba de seguridad: este usuario NO debería poder leer datos de RRHH. Si pudiera, se corta y se avisa.
    try {
      const t = await sb.from('rrhh_empleados').select('legajo', { count: 'exact', head: true });
      if (!t.error && t.count > 0) { await sb.auth.signOut(); main.innerHTML = '<p class="err">Este usuario tiene más permisos de los que corresponden. Avisá a RRHH.</p>'; salir.hidden = true; return; }
    } catch (e) { /* sin acceso: es lo esperado */ }
    const desde = hoyIso();
    const { data, error } = await sb.rpc('rrhh_mi_dia', { p_desde: desde, p_hasta: M.sumar(desde, 6) });
    if (error) { main.innerHTML = '<p class="err">' + esc(/habilitado/.test(error.message) ? 'Tu usuario todavía no está habilitado. Avisá a RRHH.' : 'No se pudo cargar tu día. Probá de nuevo más tarde.') + '</p>'; return; }
    const dias = M.armarDias(data, desde, 7);
    main.innerHTML = '<p class="nota">Legajo ' + esc(data.legajo) + ' · próximos 7 días</p>' + dias.map((d, i) => '<div class="dia ' + d.estado + (i === 0 ? ' hoy' : '') + '"><h3>' + esc(d.titulo) + (i === 0 ? '<span class="hoyT">hoy</span>' : '') + '</h3>'
      + d.tareas.map(t => '<div class="tarea"><b>' + esc(t.proyecto || 'Sin proyecto') + '</b>' + (t.estacion ? '<span class="est">' + esc(t.estacion) + (t.horas ? ' · ' + esc(t.horas) + ' h' : '') + '</span>' : (t.horas ? '<span class="est">' + esc(t.horas) + ' h</span>' : ''))
        + (t.subtareas && t.subtareas.length ? '<ul>' + t.subtareas.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') + '</div>').join('')
      + (d.texto ? '<div class="nota" style="margin:0">' + esc(d.texto) + '</div>' : '') + '</div>').join('');
  }

  salir.addEventListener('click', async () => { await sb.auth.signOut(); pintarLogin(); });
  (async () => { const { data } = await sb.auth.getSession(); if (data && data.session) pintarDia(); else pintarLogin(); })();
})();
