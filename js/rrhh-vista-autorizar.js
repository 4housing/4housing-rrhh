/* ==========================================================================
   RRHH · Autorizaciones: el supervisor (y dirección) autoriza o rechaza los pedidos de vacaciones y los avisos de ausencia que cargan los operarios desde «Mi día».
   Se monta con RRHHVistaAutorizar.montar({ sb, $main, esc, PERM, XLSX, Tabla, titulo }). Permiso: sección «autorizar» (Ver para mirar, Editar para decidir).
   Los datos vienen de rrhh_aut_listar() y se deciden con rrhh_aut_decidir(): la base valida el permiso, esta pantalla solo lo refleja.
   ========================================================================== */
(function (root) {
  'use strict';
  const DIAS3 = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], MOTIVOS = { medico: 'Médico', enfermedad: 'Enfermedad', tramites: 'Trámites', tramite: 'Trámite (ant.)', salud: 'Salud (ant.)', familiar: 'Familiar (ant.)', otro: 'Otro (ant.)' };
  const corto = n => { const [ap, resto] = String(n || '').split(','); const no = String(resto || '').trim().split(' ')[0] || ''; return ap.trim() + (no ? ', ' + no.slice(0, 3) + '.' : ''); };
  const diaC = f => (f ? DIAS3[new Date(f + 'T12:00:00Z').getUTCDay()] + ' ' + f.slice(8, 10) + '/' + f.slice(5, 7) : '');
  const hh = v => String(v || '').slice(0, 5);
  const ESTADO = { pendiente: ['Pendiente', '#ffe0b3', '#8a4a00'], autorizada: ['Autorizada', '#d6e9f8', '#1d4f7a'], rechazada: ['Rechazada', '#f8d7d4', '#a5271f'] };

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla, titulo } = ctx;
    titulo('Autorizaciones', 'Pedidos de vacaciones y avisos de ausencia de los operarios');
    if (!PERM.ver.has('autorizar')) { $main.innerHTML = '<div class="empty">Para ver las solicitudes hace falta permiso de <b>Ver</b> en «Autorizar solicitudes». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('autorizar');
    const est = { filas: [], solo: 'pendiente', grid: null, cols: null };
    const $ = id => document.getElementById(id);
    $main.innerHTML = '<div class="barra"><button type="button" class="btn" data-f="pendiente">Pendientes</button> <button type="button" class="btn sec" data-f="todas">Todas (últimos 45 días)</button>'
      + '<span class="sp"></span><button type="button" class="btn sec" id="au-xlsx">Exportar a Excel</button></div><div class="est" id="au-msg" style="margin:8px 0"></div><div id="au-tabla"></div>'
      + '<p class="nota" style="margin-top:8px">Naranja = pendiente · azul = autorizada. Al autorizar unas vacaciones, RRHH genera después la novedad para Delta. Los avisos de ausencia son solo una previsión: RRHH decide si se justifican.</p>';
    const msg = (t, c) => { const e = $('au-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };

    function pintar() {
      document.querySelectorAll('[data-f]').forEach(b => b.classList.toggle('sec', b.dataset.f !== est.solo));
      const filas = est.solo === 'pendiente' ? est.filas.filter(f => f.estado === 'pendiente') : est.filas;
      const cols = [
        ...(puedeEditar ? [{ k: 'acc', titulo: '', cls: 'izq', min: 70, fijo: true, texto: () => '', html: f => f.estado === 'pendiente'
          ? '<button type="button" class="btn-mini" data-ok="' + esc(f.tipo + '|' + f.id) + '" title="Autorizar" style="color:#1e8e3e;font-weight:700;padding:4px 7px">✓︎</button> <button type="button" class="btn-mini" data-no="' + esc(f.tipo + '|' + f.id) + '" title="Rechazar" style="color:#c5221f;font-weight:700;padding:4px 7px">✘</button>' : '' }] : []),
        { k: 'legajo', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 38, fijo: true, texto: f => String(f.legajo) },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 106, fijo: true, texto: f => corto(f.persona), html: f => '<span title="' + esc((f.persona || '') + ' · cargado el ' + diaC(String(f.creado_en || '').slice(0, 10))) + '">' + esc(corto(f.persona) || '(sin padrón)') + '</span>' },
        { k: 'cuando', titulo: 'Cuándo', cls: 'izq', min: 80, fijo: true, texto: f => (f.tipo === 'vacaciones' ? f.desde.slice(8, 10) + '/' + f.desde.slice(5, 7) + ' al ' + f.hasta.slice(8, 10) + '/' + f.hasta.slice(5, 7) : diaC(f.desde)), valor: f => f.desde },
        { k: 'detalle', titulo: 'Días /\nhorario', cls: 'izq', min: 70, fijo: true, texto: f => (f.tipo === 'vacaciones' ? f.dias + (Number(f.dias) === 1 ? ' día' : ' días') : (f.hora_desde ? hh(f.hora_desde) + '–' + hh(f.hora_hasta) : 'Día entero')) },
        { k: 'motivo', titulo: 'Tipo /\nmotivo', cls: 'izq', min: 78, fijo: true, texto: f => (f.tipo === 'vacaciones' ? 'Vacaciones' : (MOTIVOS[f.motivo] || 'Ausencia')), html: f => esc(f.tipo === 'vacaciones' ? 'Vacaciones' : (MOTIVOS[f.motivo] || 'Ausencia')) + (f.comentario ? ' <span style="cursor:help" title="' + esc(f.comentario) + '">💬</span>' : '') },
        { k: 'estado', titulo: 'Estado', cls: 'izq', min: 74, fijo: true, texto: f => (ESTADO[f.estado] || [f.estado])[0],
          html: f => { const e = ESTADO[f.estado] || [f.estado, '#eee', '#333']; return '<span style="background:' + e[1] + ';color:' + e[2] + ';padding:1px 6px;border-radius:4px;font-weight:600"' + (f.motivo_rechazo ? ' title="' + esc(f.motivo_rechazo) + '"' : '') + '>' + esc(e[0]) + '</span>'; } }];
      est.cols = cols;
      est.grid = Tabla.crear({ el: $('au-tabla'), id: 'autorizaciones-v1', columnas: cols, esc, compacta: true, pie: rows => [...(puedeEditar ? [''] : []), '', 'TOTAL · ' + rows.length, '', '', '', ''] });
      est.grid.render(filas);
    }

    async function cargar() {
      msg('Cargando…');
      const { data, error } = await sb.rpc('rrhh_aut_listar');
      if (error) { msg('No se pudo cargar: ' + error.message, 'mal'); return; }
      est.filas = data || []; msg(''); pintar();
    }

    async function decidir(clave, ok) {
      const [tipo, id] = clave.split('|'); let motivo = null;
      if (!ok) { motivo = (window.prompt('Motivo del rechazo (se lo ve el operario):') || '').trim(); if (!motivo) return; }
      else if (!window.confirm('¿Autorizar esta solicitud?')) return;
      msg('Guardando…');
      const { error } = await sb.rpc('rrhh_aut_decidir', { p_tipo: tipo, p_id: id, p_ok: ok, p_motivo: motivo });
      if (error) { msg(String(error.message || 'No se pudo guardar.'), 'mal'); return; }
      await cargar(); msg(ok ? 'Autorizada.' : 'Rechazada.', 'ok');
    }

    $main.addEventListener('click', ev => {
      const f = ev.target.closest('[data-f]'); if (f) { est.solo = f.dataset.f; pintar(); return; }
      const ok = ev.target.closest('[data-ok]'), no = ev.target.closest('[data-no]');
      if (ok) decidir(ok.dataset.ok, true); else if (no) decidir(no.dataset.no, false);
    });
    $('au-xlsx').addEventListener('click', () => {
      if (!est.grid || !est.cols) return;
      const L = Tabla._logica, cols = est.cols.filter(c => c.titulo);
      const aoa = [cols.map(c => L.tituloPlano(c.titulo))].concat(est.grid.filtradas().map(f => cols.map(c => L.textoDe(c, f))));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Autorizaciones'); XLSX.writeFile(wb, 'autorizaciones.xlsx');
    });
    await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaAutorizar = api;
})(typeof self !== 'undefined' ? self : this);
