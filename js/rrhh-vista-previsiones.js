/* ==========================================================================
   RRHH · pantalla «Previsiones para Tango»: lo que la persona de RRHH carga en Tango ANTES de subir el .txt de fichadas.
     1) Previsión de ausencias · 2) Previsión de anormalidades · 3) Vacaciones (tramos en Vacaciones y generar las novedades).
   Sale de los avisos de ausencia autorizados (rrhh_avisos_ausencia) y de los pedidos de vacaciones aprobados (rrhh_vac_pedidos).
   Se monta con RRHHVistaPrevisiones.montar({ sb, $main, esc, PERM, XLSX, Previsiones, Tabla, titulo }). Permiso: sección «liquidación» (Ver para mirar, Editar para marcar).
   «Cargada en Tango» es una marca de RRHH (no verifica nada en Tango). Las vacaciones se dan por resueltas cuando ya tienen las novedades generadas.
   ========================================================================== */
(function (root) {
  'use strict';
  const DIAS3 = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const diaC = f => (f ? DIAS3[new Date(f + 'T12:00:00Z').getUTCDay()] + ' ' + f.slice(8, 10) + '/' + f.slice(5, 7) : '');
  const corto = n => { const [ap, resto] = String(n || '').split(','); const no = String(resto || '').trim().split(' ')[0] || ''; return ap.trim() + (no ? ', ' + no.slice(0, 3) + '.' : ''); };
  const sumar = (iso, d) => new Date(new Date(iso + 'T12:00:00Z').getTime() + d * 86400000).toISOString().slice(0, 10);
  const hoyIso = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla, titulo } = ctx, P = ctx.Previsiones || root.RRHHPrevisiones;
    titulo('Previsiones para Tango', 'Lo que hay que cargar en Tango antes de subir el .txt de fichadas');
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver las previsiones hace falta permiso de <b>Ver</b> en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('liquidacion');
    const est = { items: [], nombres: new Map(), solo: 'pend', grid: null, cols: null, uid: null, per: '' };
    const $ = id => document.getElementById(id);
    $main.innerHTML = '<div class="card"><div class="card-b"><p style="margin:0 0 6px"><b>Orden para depurar y subir las fichadas a Tango:</b></p>'
      + '<ol style="margin:0 0 0 18px;padding:0;font-size:13px"><li>Cargar las <b>previsiones de ausencias</b> (Control de personal → Novedades).</li><li>Cargar las <b>previsiones de anormalidades</b> (ídem, con desde/hasta fecha y hora).</li>'
      + '<li>Revisar <b>Vacaciones</b>: cargar los tramos y generar las novedades.</li><li>Recién ahí, subir el .txt (así Tango no marca anomalías).</li></ol></div></div>'
      + '<div class="barra"><button type="button" class="btn" data-f="pend">Pendientes</button> <button type="button" class="btn sec" data-f="todas">Todas</button>'
      + '<label style="margin-left:8px">Período <select id="pv-per"></select></label><span class="sp"></span><button type="button" class="btn sec" id="pv-xlsx">Exportar a Excel</button></div><div class="est" id="pv-msg" style="margin:8px 0"></div><div id="pv-resumen" class="nota" style="margin:0 0 6px"></div><div id="pv-tabla"></div>'
      + '<p class="nota" style="margin-top:8px">Salen de los avisos de ausencia <b>autorizados</b> por el supervisor y de las vacaciones <b>aprobadas</b> (las últimas quincenas; «Período» filtra por quincena). «Cargada» es una marca tuya: la app no consulta Tango. '
      + 'Los avisos viejos (motivo anterior) quedan «A definir con RRHH». Concepto → novedad de Sueldos según el modelo JORNALIZA: Enfermedad → HSENF · Médico → MÉDICO · Trámites (día entero) → HSJUS; Trámites por horas es anormalidad y no figura en el modelo (⚠: confirmar con RRHH).</p>';
    est.quin = P.quincenas(hoyIso(), 6);
    $('pv-per').innerHTML = '<option value="">Todo (últimos 60 días)</option>' + est.quin.map(q => '<option value="' + q.id + '">' + esc(q.etiqueta) + '</option>').join('');
    $('pv-per').addEventListener('change', () => { est.per = $('pv-per').value; pintar(); });
    const msg = (t, c) => { const e = $('pv-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };

    function pintar() {
      document.querySelectorAll('[data-f]').forEach(b => b.classList.toggle('sec', b.dataset.f !== est.solo));
      const sel = est.quin.find(q => q.id === est.per), base = sel ? est.items.filter(x => P.enPeriodo(x, sel.desde, sel.hasta)) : est.items;
      const filas = est.solo === 'pend' ? base.filter(x => !x.cargada) : base, pen = P.pendientes(base);
      $('pv-resumen').innerHTML = '<b>Pendientes:</b> ' + pen.ausencias + ' de ausencia · ' + pen.anormalidades + ' de anormalidad · ' + pen.vacaciones + ' vacaciones sin novedad';
      const cols = [
        ...(puedeEditar ? [{ k: 'acc', titulo: '', cls: 'izq', min: 74, fijo: true, texto: () => '', html: f => f.tipo !== 'aviso' ? '' : (f.cargada
          ? '<button type="button" class="btn-mini" data-des="' + esc(f.id) + '" title="Deshacer la marca">↩︎</button>'
          : '<button type="button" class="btn-mini" data-ok="' + esc(f.id) + '" title="Marcar como cargada en Tango" style="color:#1e8e3e;font-weight:700;padding:4px 7px">✓︎ Cargada</button>') }] : []),
        { k: 'legajo', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 38, fijo: true, texto: f => String(f.legajo) },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 106, fijo: true, texto: f => corto(est.nombres.get(f.legajo)), html: f => '<span title="' + esc(est.nombres.get(f.legajo) || '') + '">' + esc(corto(est.nombres.get(f.legajo)) || '(sin padrón)') + '</span>' },
        { k: 'paso', titulo: 'Qué\ncargar', cls: 'izq', min: 74, fijo: true, texto: f => f.paso + ' · ' + f.pasoTxt, valor: f => f.paso },
        { k: 'concepto', titulo: 'Concepto\nen Tango', cls: 'izq', min: 92, fijo: true, texto: f => f.conceptoTxt, html: f => '<span title="' + esc(f.motivo + (f.novedad ? ' → novedad ' + f.novedad : '') + (f.comentario ? ' · ' + f.comentario : '') + (f.nota ? ' · ' + f.nota : '')) + '">' + esc(f.conceptoTxt) + '</span>' },
        { k: 'desde', titulo: 'Desde', cls: 'izq', min: 62, fijo: true, texto: f => diaC(f.desde), valor: f => f.desde },
        { k: 'hasta', titulo: 'Hasta', cls: 'izq', min: 62, fijo: true, texto: f => diaC(f.hasta), valor: f => f.hasta },
        { k: 'horario', titulo: 'Horario /\ndías', cls: 'izq', min: 76, fijo: true, texto: f => f.horario },
        { k: 'estado', titulo: 'Estado', cls: 'izq', min: 70, fijo: true, texto: f => (f.cargada ? 'Cargada' : 'Pendiente'),
          html: f => '<span style="background:' + (f.cargada ? '#d6e9f8;color:#1d4f7a' : '#ffe0b3;color:#8a4a00') + ';padding:1px 6px;border-radius:4px;font-weight:600">' + (f.cargada ? 'Cargada' : 'Pendiente') + '</span>' }];
      est.cols = cols;
      est.grid = Tabla.crear({ el: $('pv-tabla'), id: 'previsiones-v1', columnas: cols, esc, compacta: true, pie: rows => [...(puedeEditar ? [''] : []), '', 'TOTAL · ' + rows.length, '', '', '', '', '', ''] });
      est.grid.render(filas);
    }

    async function cargar() {
      msg('Cargando…');
      try {
        const desde = sumar(hoyIso(), -60) < est.quin[est.quin.length - 1].desde ? sumar(hoyIso(), -60) : est.quin[est.quin.length - 1].desde;
        const [av, vac, emp, u] = await Promise.all([
          sb.from('rrhh_avisos_ausencia').select('id,legajo,fecha,hora_desde,hora_hasta,motivo,comentario,tango_cargado_en').eq('estado', 'autorizada').gte('fecha', desde).order('fecha').limit(1000),
          sb.from('rrhh_vac_pedidos').select('id,legajo,desde,hasta,dias,novedades_generadas_en').eq('estado', 'aprobado').gte('hasta', desde).order('desde').limit(1000),
          sb.from('rrhh_empleados').select('legajo,nombre').limit(2000), sb.auth.getUser()]);
        for (const r of [av, vac, emp]) if (r.error) throw new Error(r.error.message);
        est.uid = u && u.data && u.data.user ? u.data.user.id : null;
        est.nombres = new Map((emp.data || []).map(e => [e.legajo, e.nombre]));
        est.items = (av.data || []).map(P.deAviso).concat((vac.data || []).map(P.deVacaciones)).sort((a, b) => a.paso - b.paso || a.desde.localeCompare(b.desde) || a.legajo - b.legajo);
        msg(''); pintar();
      } catch (e) { msg('No se pudo cargar: ' + (e.message || e), 'mal'); }
    }

    async function marcar(id, ok) {
      msg('Guardando…');
      const { data, error } = await sb.from('rrhh_avisos_ausencia').update(ok ? { tango_cargado_en: new Date().toISOString(), tango_cargado_por: est.uid } : { tango_cargado_en: null, tango_cargado_por: null }).eq('id', id).select('id');
      if (error || !data || !data.length) { msg('No se pudo guardar' + (error ? ': ' + error.message : ' (¿tenés permiso de Editar en Liquidación?)'), 'mal'); return; }
      const it = est.items.find(x => x.tipo === 'aviso' && x.id === id); if (it) it.cargada = ok;
      msg(ok ? 'Marcada como cargada en Tango.' : 'Marca deshecha.', 'ok'); pintar();
    }

    $main.addEventListener('click', ev => {
      const f = ev.target.closest('[data-f]'); if (f) { est.solo = f.dataset.f; pintar(); return; }
      const ok = ev.target.closest('[data-ok]'), des = ev.target.closest('[data-des]');
      if (ok) marcar(ok.dataset.ok, true); else if (des) marcar(des.dataset.des, false);
    });
    $('pv-xlsx').addEventListener('click', () => {
      if (!est.grid || !est.cols) return;
      const L = Tabla._logica, cols = est.cols.filter(c => c.titulo);
      const aoa = [cols.map(c => L.tituloPlano(c.titulo))].concat(est.grid.filtradas().map(f => cols.map(c => L.textoDe(c, f))));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Previsiones'); XLSX.writeFile(wb, 'previsiones_para_tango.xlsx');
    });
    await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaPrevisiones = api;
})(typeof self !== 'undefined' ? self : this);
