/* RRHH · «Mi día» (pantalla del operario, pensada para el celular). Config pública: la anon/publishable es pública; no hay secretos acá. */
(function () {
  'use strict';
  const CONFIG = { SUPABASE_URL: 'https://wcpkpwxhqdcdljfwzcmy.supabase.co', SUPABASE_ANON_KEY: 'sb_publishable_08decRYdCRUdtO5zogvJVg_VEBCN9pf' };
  const M = window.RRHHMiDia, main = document.getElementById('md-main'), salir = document.getElementById('md-salir'), nav = document.getElementById('md-nav');
  // Sesión PROPIA de esta pantalla (storageKey distinta): si en el mismo celular está abierta otra app del portal con una cuenta de personal, no se mezclan ni se cierran entre sí.
  const sb = window.__SB || window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { storageKey: 'sb-4housing-mi-dia' } });
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hoyIso = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  const ST = { feriados: [], vista: 'plan', plan: null };

  function pintarLogin(msg) {
    salir.hidden = true; nav.hidden = true;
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
      await iniciar();
    });
  }

  async function iniciar() {
    salir.hidden = false;
    main.innerHTML = '<p class="nota">Cargando…</p>';
    // Prueba de seguridad: este usuario NO debería poder leer datos de RRHH. Si pudiera, se corta y se avisa.
    try {
      const t = await sb.from('rrhh_empleados').select('legajo', { count: 'exact', head: true });
      if (!t.error && t.count > 0) { await sb.auth.signOut(); main.innerHTML = '<p class="err">Este usuario tiene más permisos de los que corresponden. Avisá a RRHH.</p>'; salir.hidden = true; nav.hidden = true; return; }
    } catch (e) { /* sin acceso: es lo esperado */ }
    const desde = hoyIso();
    const { data, error } = await sb.rpc('rrhh_mi_dia', { p_desde: desde, p_hasta: M.sumar(desde, 6) });
    if (error) { main.innerHTML = '<p class="err">' + esc(/habilitado/.test(error.message) ? 'Tu usuario todavía no está habilitado. Avisá a RRHH.' : 'No se pudo cargar tu día. Probá de nuevo más tarde.') + '</p>'; nav.hidden = true; return; }
    ST.plan = { desde, data }; ST.feriados = (data.feriados || []).map(f => f.fecha);
    nav.hidden = false; ir('plan');
  }

  function ir(vista) {
    ST.vista = vista;
    nav.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === vista));
    ({ plan: pintarPlan, vac: pintarVac, aus: pintarAus, sol: pintarSol })[vista]();
  }

  function pintarPlan() {
    const { desde, data } = ST.plan, dias = M.armarDias(data, desde, 7);
    main.innerHTML = '<p class="nota">Legajo ' + esc(data.legajo) + ' · próximos 7 días</p>' + dias.map((d, i) => '<div class="dia ' + d.estado + (i === 0 ? ' hoy' : '') + '"><h3>' + esc(d.titulo) + (i === 0 ? '<span class="hoyT">hoy</span>' : '') + '</h3>'
      + d.tareas.map(t => '<div class="tarea"><b>' + esc(t.proyecto || 'Sin proyecto') + '</b>' + (t.estacion ? '<span class="est">' + esc(t.estacion) + (t.horas ? ' · ' + esc(t.horas) + ' h' : '') + '</span>' : (t.horas ? '<span class="est">' + esc(t.horas) + ' h</span>' : ''))
        + (t.subtareas && t.subtareas.length ? '<ul>' + t.subtareas.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') + '</div>').join('')
      + (d.texto ? '<div class="nota" style="margin:0">' + esc(d.texto) + '</div>' : '') + '</div>').join('');
  }

  const msgRpc = e => esc(String((e && e.message) || 'No se pudo enviar. Probá de nuevo.').replace(/^.*?:\s*(?=[A-ZÁÉÍÓÚ¿])/, ''));

  function pintarVac() {
    main.innerHTML = '<h2>Pedir vacaciones</h2><form id="md-fv"><label for="v-desde">Primer día de vacaciones</label><input id="v-desde" type="date" required>'
      + '<label for="v-dias">Cantidad de días corridos (incluye sábados y domingos)</label><input id="v-dias" type="number" inputmode="numeric" min="1" max="60" required>'
      + '<div class="calc" id="v-calc"></div><label for="v-obs">Comentario (opcional)</label><input id="v-obs" maxlength="200">'
      + '<button class="btn" type="submit">Enviar pedido</button></form><div class="err" id="v-err"></div><p class="nota">Tu supervisor lo tiene que autorizar. Podés ver cómo va en «Mis solicitudes».</p>';
    const calc = () => {
      const r = M.validarVacaciones(document.getElementById('v-desde').value, document.getElementById('v-dias').value, hoyIso(), ST.feriados), c = document.getElementById('v-calc');
      c.innerHTML = r.hasta ? 'Último día: <b>' + esc(M.diaTxt(r.hasta)) + '</b><br>Volvés a trabajar: <b>' + esc(M.diaTxt(r.reincorpora)) + '</b>' : '';
    };
    document.getElementById('v-desde').addEventListener('input', calc); document.getElementById('v-dias').addEventListener('input', calc);
    document.getElementById('md-fv').addEventListener('submit', async ev => {
      ev.preventDefault();
      const desde = document.getElementById('v-desde').value, dias = document.getElementById('v-dias').value, err = document.getElementById('v-err');
      const r = M.validarVacaciones(desde, dias, hoyIso(), ST.feriados); if (r.errores.length) { err.textContent = r.errores.join(' '); return; }
      err.textContent = 'Enviando…';
      const { error } = await sb.rpc('rrhh_op_solicitar_vacaciones', { p_desde: desde, p_dias: Number(dias), p_obs: document.getElementById('v-obs').value.trim() || null });
      if (error) { err.innerHTML = msgRpc(error); return; }
      ir('sol');
    });
  }

  function pintarAus() {
    main.innerHTML = '<h2>Avisar una ausencia</h2><form id="md-fa"><label for="a-fecha">Día</label><input id="a-fecha" type="date" value="' + hoyIso() + '" required>'
      + '<label class="chk"><input id="a-entero" type="checkbox" checked> Todo el día</label>'
      + '<div id="a-horas" hidden><label for="a-desde">Desde (hora)</label><input id="a-desde" type="time"><label for="a-hasta">Hasta (hora)</label><input id="a-hasta" type="time"></div>'
      + '<label for="a-motivo">Motivo</label><select id="a-motivo"><option value="">Elegí…</option>' + M.MOTIVOS.map(m => '<option value="' + m[0] + '">' + esc(m[1]) + '</option>').join('') + '</select>'
      + '<label for="a-com">Comentario (opcional)</label><input id="a-com" maxlength="200"><button class="btn" type="submit">Enviar aviso</button></form>'
      + '<div class="err" id="a-err"></div><p class="nota">Médico es por horas (indicá desde y hasta cuándo); Enfermedad es por el día entero; Trámites, por horas o todo el día. Es solo un aviso: RRHH decide después si se justifica. Si faltaste un día que ya pasó, usá «Justificar» (próximamente).</p>';
    const ent = document.getElementById('a-entero'), hs = document.getElementById('a-horas'), mot = document.getElementById('a-motivo');
    ent.addEventListener('change', () => { hs.hidden = ent.checked; });
    // Médico = por horas; Enfermedad = día entero; Trámites = por horas (lo habitual), pero se puede tildar «Todo el día»
    mot.addEventListener('change', () => { const r = M.HORAS_DE[mot.value]; ent.disabled = r === 'si' || r === 'no'; if (r === 'si' || r === 'opcional') ent.checked = false; else if (r === 'no') ent.checked = true; hs.hidden = ent.checked; });
    document.getElementById('md-fa').addEventListener('submit', async ev => {
      ev.preventDefault();
      const a = { fecha: document.getElementById('a-fecha').value, horaDesde: ent.checked ? '' : document.getElementById('a-desde').value, horaHasta: ent.checked ? '' : document.getElementById('a-hasta').value, motivo: document.getElementById('a-motivo').value, comentario: document.getElementById('a-com').value.trim() };
      const err = document.getElementById('a-err'), e = M.validarAusencia(a, hoyIso()); if (e.length) { err.textContent = e.join(' '); return; }
      err.textContent = 'Enviando…';
      const { error } = await sb.rpc('rrhh_op_avisar_ausencia', { p_fecha: a.fecha, p_desde: a.horaDesde || null, p_hasta: a.horaHasta || null, p_motivo: a.motivo, p_comentario: a.comentario || null });
      if (error) { err.innerHTML = msgRpc(error); return; }
      ir('sol');
    });
  }

  async function pintarSol() {
    main.innerHTML = '<p class="nota">Cargando…</p>';
    const { data, error } = await sb.rpc('rrhh_op_mis_solicitudes');
    if (error) { main.innerHTML = '<p class="err">No se pudieron cargar tus solicitudes.</p>'; return; }
    const filas = [].concat((data.vacaciones || []).map(x => ({ tipo: 'vacaciones', x, f: x.desde })), (data.ausencias || []).map(x => ({ tipo: 'ausencia', x, f: x.fecha }))).sort((a, b) => (a.f < b.f ? 1 : -1));
    main.innerHTML = '<h2>Mis solicitudes</h2>' + (filas.length ? filas.map(r => {
      const est = M.ESTADOS[r.x.estado] || r.x.estado, pend = r.x.estado === 'pedido' || r.x.estado === 'pendiente';
      return '<div class="dia sol ' + esc(r.x.estado) + '"><b>' + esc(M.resumirSolicitud(r.tipo, r.x)) + '</b><div class="nota" style="margin:2px 0">' + esc(est) + (r.x.motivo_rechazo ? ' · ' + esc(r.x.motivo_rechazo) : '') + '</div>'
        + (pend ? '<button class="mini" data-c="' + esc(r.tipo + '|' + r.x.id) + '">Cancelar</button>' : '') + '</div>';
    }).join('') : '<p class="nota">Todavía no hiciste ninguna solicitud.</p>');
    main.querySelectorAll('button[data-c]').forEach(b => b.addEventListener('click', async () => {
      if (!window.confirm('¿Cancelar esta solicitud?')) return;
      const [tipo, id] = b.dataset.c.split('|'); b.disabled = true;
      const { error: e2 } = await sb.rpc('rrhh_op_cancelar', { p_tipo: tipo, p_id: id });
      if (e2) window.alert(String(e2.message || 'No se pudo cancelar.'));
      pintarSol();
    }));
  }

  nav.addEventListener('click', ev => { const b = ev.target.closest('button[data-v]'); if (b) ir(b.dataset.v); });
  salir.addEventListener('click', async () => { await sb.auth.signOut(); pintarLogin(); });
  (async () => { const { data } = await sb.auth.getSession(); if (data && data.session) iniciar(); else pintarLogin(); })();
})();
