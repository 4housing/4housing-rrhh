/* ==========================================================================
   RRHH · pantalla «Extras mensualizados»: horas extra, sábados y feriados de personas que no fichan. Los carga y autoriza a la vez el supervisor (permiso «Autorizar solicitudes» con Editar);
   RRHH exporta lo autorizado en el formato de novedades de Delta y lo marca como pasado (permiso «Liquidación» con Editar).
   Se monta con RRHHVistaExtras.montar({ sb, $main, esc, PERM, XLSX, Ext: RRHHExtras, Tabla, titulo }). Necesita sql/rrhh_54_extras_mensualizados.sql.
   Todo pasa por funciones de la base que validan el permiso: rrhh_extra_personas / listar / cargar / anular / pasar.
   ========================================================================== */
(function (root) {
  'use strict';
  const DIAS3 = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const diaC = f => (f ? DIAS3[new Date(f + 'T12:00:00Z').getUTCDay()] + ' ' + f.slice(8, 10) + '/' + f.slice(5, 7) : '');
  const corto = n => { const s = String(n || ''), i = s.indexOf(','); if (i < 0) return s; const nom = s.slice(i + 1).trim(); return s.slice(0, i) + ', ' + nom.slice(0, 3) + (nom.length > 3 ? '.' : ''); };
  const hoyIso = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
  const ESTADO = { autorizada: ['Por pasar', '#ffe0b3', '#8a4a00'], pasada: ['Pasada', '#d6e9f8', '#1d4f7a'], anulada: ['Anulada', '#f8d7d4', '#a5271f'] };

  // Las de efectivo no van a Delta: quedan «Autorizada» y alimentan la liquidación en efectivo
  const vistaEstado = f => (f.estado !== 'anulada' && root.RRHHExtras && root.RRHHExtras.TIPOS[f.tipo] && root.RRHHExtras.TIPOS[f.tipo].destino === 'efectivo' ? ['Efectivo', '#d9f0de', '#1e6b32'] : ESTADO[f.estado]);

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla, titulo } = ctx, X = ctx.Ext || root.RRHHExtras;
    titulo('Extras mensualizados', 'Horas extra, sábados y feriados de quienes no fichan: los carga el supervisor');
    if (!(PERM.ver.has('autorizar') || PERM.ver.has('liquidacion'))) { $main.innerHTML = '<div class="empty">Para ver las extras hace falta permiso de <b>Ver</b> en «Autorizar solicitudes» o en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeCargar = PERM.editar.has('autorizar'), puedePasar = PERM.editar.has('liquidacion'), $ = id => document.getElementById(id);
    const est = { filas: [], personas: [], solo: 'todas', grid: null, cols: null, val: null };
    $main.innerHTML = (puedeCargar ? '<div class="card"><div class="card-b"><div class="barra" style="flex-wrap:wrap;gap:8px">'
        + '<label>Persona <input id="ex-per" list="ex-lista" placeholder="legajo o apellido" style="min-width:190px" autocomplete="off"></label><datalist id="ex-lista"></datalist>'
        + '<label>Fecha <input type="date" id="ex-fecha"></label>'
        + '<label>Tipo <select id="ex-tipo">' + Object.keys(X.TIPOS).map(k => '<option value="' + k + '">' + esc(X.TIPOS[k].etq) + '</option>').join('') + '</select></label>'
        + '<label><span id="ex-uni">Horas</span> <input type="number" id="ex-cant" min="0.25" max="24" step="0.25" style="width:80px"></label>'
        + '<label>Comentario <input id="ex-com" maxlength="200" placeholder="tarea, obra (opcional)" style="min-width:180px"></label>'
        + '<button type="button" class="btn" id="ex-cargar">Cargar y autorizar</button></div>'
        + '<p class="nota" style="margin:6px 0 0">Al cargarla queda autorizada. Sábado, feriado y vacaciones trabajadas se cargan por día; los de efectivo (extra en efectivo, sábado, feriado, vacaciones trabajadas) no van a Delta y se valorizan acá (Importe). «Vacaciones trabajadas» es un caso no habitual: se paga el día además de las vacaciones. No hay topes de horas. Un mismo legajo, día y tipo no se puede cargar dos veces.</p></div></div>' : '')
      + '<div class="barra"><button type="button" class="btn sec" data-f="pendiente">Por pasar a Delta</button> <button type="button" class="btn" data-f="todas">Todas (últimos 90 días)</button><span class="sp"></span>'
      + (puedePasar ? '<button type="button" class="btn sec" id="ex-pasar">Marcar como pasadas</button> ' : '') + '<button type="button" class="btn sec" id="ex-delta">Exportar para Delta</button> <button type="button" class="btn sec" id="ex-xlsx">Exportar a Excel</button></div>'
      + '<div class="est" id="ex-msg" style="margin:8px 0"></div><div id="ex-res" class="nota" style="margin:0 0 6px"></div><div id="ex-tabla"></div>'
      + '<p class="nota" style="margin-top:8px"><b>Extra 50% (recibo)</b> va a Delta: queda «Por pasar» hasta que RRHH la carga (código HRSEX1 de 4H) y la marca como <b>Pasada</b>. '
      + '<b>Extra 50% (efectivo), sábado y feriado</b> se pagan en efectivo: NO van a Delta, quedan en estado «Efectivo» y alimentan la solapa «Liquidación». '
      + '«Exportar para Delta» y «Marcar como pasadas» actúan sobre las «Por pasar» que estén a la vista (filtros incluidos). Para anular una carga ya pasada hay que corregirla en Delta.</p>';
    const msg = (t, c) => { const e = $('ex-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    const aOnce = () => est.grid ? est.grid.filtradas().filter(X.porPasar) : [];

    async function cargar() {
      msg('Cargando…');
      const r = await sb.rpc('rrhh_extra_listar', { p_dias: 90 });
      if (r.error) { msg('No pude leer las extras: ' + r.error.message + ' (¿ya se corrió sql/rrhh_54_extras_mensualizados.sql?)', 'mal'); return; }
      est.filas = r.data || []; msg(''); await cargarValores(); pintar();
    }
    // Para valorizar las de efectivo hace falta la escala (permiso «Costos»); sin permiso o sin datos, la columna Importe no se muestra
    async function cargarValores() {
      est.val = null; const E = ctx.Efm || root.RRHHEfectivoMens; if (!E || !PERM.ver.has('costos')) return;
      try {
        const pg = async (tabla, cols, ord, fil) => { const out = []; for (let d = 0; ; d += 1000) { let q = sb.from(tabla).select(cols); for (const [k, v] of Object.entries(fil || {})) q = q.eq(k, v); const { data, error } = await ord.reduce((x, c) => x.order(c), q).range(d, d + 999); if (error) throw new Error(error.message); out.push(...(data || [])); if (!data || data.length < 1000) break; } return out; };
        let emp; try { emp = await pg('rrhh_empleados', 'legajo,categoria_escala,categoria_recibo', ['legajo']); } catch (e) { emp = await pg('rrhh_empleados', 'legajo,categoria_escala', ['legajo']); }
        const esc = await pg('rrhh_escala_categoria', 'grupo,categoria,periodo,sueldo_recibo,copar', ['grupo', 'categoria', 'periodo'], { grupo: 'administrativo' });
        est.val = { E, cat: new Map(emp.map(e => [Number(e.legajo), e.categoria_escala || e.categoria_recibo || ''])), esc };
      } catch (e) { est.val = null; }
    }
    // importe de una carga de efectivo (null = no se valoriza: va por recibo, está anulada o no hay escala)
    const importe = f => {
      const t = X.TIPOS[f.tipo]; if (!est.val || !t || t.destino !== 'efectivo' || f.estado === 'anulada') return null;
      const e = est.val.E.vigente(est.val.esc, est.val.cat.get(Number(f.legajo)), String(f.fecha).slice(0, 7)); if (!e) return null;
      const bruto = Number(e.sueldo_recibo || 0) / est.val.E.NETO; return est.val.E.importeExtra(f.tipo, bruto + Number(e.copar || 0), f.cantidad, bruto);
    };
    async function cargarPersonas() {
      if (!puedeCargar) return;
      const r = await sb.rpc('rrhh_extra_personas'); if (r.error) { msg('No pude leer las personas: ' + r.error.message, 'mal'); return; }
      est.personas = r.data || []; $('ex-lista').innerHTML = est.personas.map(p => '<option value="' + esc(p.legajo + ' · ' + p.nombre) + '"></option>').join('');
    }
    function pintar() {
      document.querySelectorAll('[data-f]').forEach(b => b.classList.toggle('sec', b.dataset.f !== est.solo));
      const filas = est.solo === 'pendiente' ? est.filas.filter(X.porPasar) : est.filas;
      const cols = [];
      if (puedeCargar) cols.push({ k: 'acc', titulo: '', fijo: true, min: 62, anchoMin: 62, sticky: true, texto: () => '', html: f => (f.estado === 'autorizada' ? '<button type="button" class="btn sec" data-anular="' + esc(f.id) + '" title="Anular esta carga">Anular</button>' : '') });
      cols.push({ k: 'legajo', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, fijo: true, min: 44, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, fijo: true, min: 112, texto: f => corto(f.persona) || '(sin padrón)', html: f => '<span title="' + esc((f.persona || '') + (f.cargado_por ? ' · cargó ' + f.cargado_por : '')) + '">' + esc(corto(f.persona) || '(sin padrón)') + '</span>', valor: f => f.persona },
        { k: 'fecha', titulo: 'Fecha', cls: 'izq', fijo: true, min: 70, texto: f => diaC(f.fecha), valor: f => f.fecha },
        { k: 'tipo', titulo: 'Tipo', cls: 'izq', fijo: true, min: 108, texto: f => (X.TIPOS[f.tipo] ? X.TIPOS[f.tipo].etq : f.tipo) },
        { k: 'cantidad', titulo: 'Cant.', tipo: 'n', fijo: true, min: 46, texto: f => String(Number(f.cantidad)).replace('.', ','), valor: f => Number(f.cantidad) },
        ...(est.val ? [{ k: 'importe', titulo: 'Importe', tipo: 'n', fijo: true, min: 82, texto: f => (importe(f) == null ? '' : Math.round(importe(f)).toLocaleString('es-AR')), valor: f => importe(f) || 0 }] : []),
        { k: 'estado', titulo: 'Estado', cls: 'izq', fijo: true, min: 64, texto: f => vistaEstado(f)[0], html: f => { const e = vistaEstado(f); return '<span style="background:' + e[1] + ';color:' + e[2] + ';padding:1px 6px;border-radius:4px;font-weight:600"' + (f.motivo_anulada ? ' title="' + esc(f.motivo_anulada) + '"' : '') + '>' + esc(e[0]) + '</span>'; } },
        { k: 'com', titulo: 'Coment.', cls: 'izq', fijo: true, min: 40, texto: f => (f.comentario ? 'Sí' : ''), html: f => (f.comentario ? '<span title="' + esc(f.comentario) + '" style="cursor:help">💬</span>' : '') });
      est.cols = cols;
      est.grid = Tabla.crear({ el: $('ex-tabla'), id: 'extras-v2', columnas: cols, esc, compacta: true, vacio: est.solo === 'pendiente' ? 'No hay extras por pasar a Delta (lo de efectivo está en «Todas»).' : 'No hay extras cargadas en los últimos 90 días.',
        pie: rows => cols.map((c, i) => (c.k === 'persona' ? 'TOTAL · ' + rows.length : c.k === 'cantidad' ? String(Math.round(rows.reduce((s, f) => s + Number(f.cantidad), 0) * 100) / 100).replace('.', ',') : c.k === 'importe' ? Math.round(rows.reduce((s, f) => s + (importe(f) || 0), 0)).toLocaleString('es-AR') : '')) });
      est.grid.render(filas);
      const p = X.pendientes(est.filas), txt = emp => (p[emp].cargas ? p[emp].cargas + ' carga(s): ' + Object.entries(p[emp].porCodigo).map(([c, v]) => c + ' ' + String(v).replace('.', ',')).join(' · ') : 'nada');
      $('ex-res').innerHTML = '<b>Por pasar a Delta</b> (solo lo que va por recibo): ' + esc(txt('4H')) + '. Lo de efectivo no va a Delta: va a la solapa «Liquidación».';
    }

    $main.addEventListener('click', async ev => {
      const f = ev.target.closest('[data-f]'); if (f) { est.solo = f.dataset.f; pintar(); return; }
      const a = ev.target.closest('[data-anular]'); if (!a) return;
      const motivo = prompt('Motivo de la anulación (obligatorio):'); if (motivo == null) return;
      const r = await sb.rpc('rrhh_extra_anular', { p_id: a.dataset.anular, p_motivo: motivo });
      if (r.error) { msg('No se pudo anular: ' + r.error.message, 'mal'); return; }
      await cargar(); msg('Carga anulada.', 'ok');
    });
    if (puedeCargar) {
      const ajustarTipo = () => { const t = X.TIPOS[$('ex-tipo').value]; $('ex-uni').textContent = t.unidad === 'DIA' ? 'Días' : 'Horas'; if (t.cantidad) $('ex-cant').value = t.cantidad; else if ($('ex-cant').value === '1' && t.unidad === 'HS') $('ex-cant').value = ''; };
      $('ex-tipo').addEventListener('change', ajustarTipo); ajustarTipo();
      $('ex-cargar').addEventListener('click', async () => {
        const legajo = Number(String($('ex-per').value).split('·')[0].trim().replace(/\D/g, '')) || (est.personas.find(p => String(p.nombre).toLowerCase().includes($('ex-per').value.trim().toLowerCase())) || {}).legajo;
        const f = { legajo, fecha: $('ex-fecha').value, tipo: $('ex-tipo').value, cantidad: $('ex-cant').value, comentario: $('ex-com').value.trim() };
        const e = X.validar(f); if (e.length) { msg(e.join(' '), 'warn'); return; }
        if (X.duplicada(est.filas, f)) { msg('Ya hay una carga de ese legajo para ese día y tipo. Si hay que corregirla, anulala primero.', 'warn'); return; }
        const b = $('ex-cargar'); b.disabled = true; msg('Cargando…');
        const r = await sb.rpc('rrhh_extra_cargar', { p_legajo: f.legajo, p_fecha: f.fecha, p_tipo: f.tipo, p_cantidad: Number(String(f.cantidad).replace(',', '.')), p_comentario: f.comentario || null });
        b.disabled = false;
        if (r.error) { msg('No se pudo cargar: ' + r.error.message, 'mal'); return; }
        $('ex-fecha').value = ''; $('ex-com').value = ''; if (!X.TIPOS[f.tipo].cantidad) $('ex-cant').value = '';
        await cargar(); msg('Cargada y autorizada: legajo ' + f.legajo + ' · ' + diaC(f.fecha) + ' · ' + X.TIPOS[f.tipo].etq + '.', 'ok');
      });
    }
    if (puedePasar) $('ex-pasar').addEventListener('click', async () => {
      const ids = aOnce().map(f => f.id); if (!ids.length) { msg('No hay extras «Por pasar» a la vista.', 'warn'); return; }
      if (!confirm('¿Marcar como pasadas a Delta ' + ids.length + ' carga(s)? Hacelo después de cargarlas en Delta.')) return;
      const r = await sb.rpc('rrhh_extra_pasar', { p_ids: ids, p_pasada: true });
      if (r.error) { msg('No se pudo marcar: ' + r.error.message, 'mal'); return; }
      await cargar(); msg(r.data + ' carga(s) marcadas como pasadas.', 'ok');
    });
    $('ex-delta').addEventListener('click', () => {
      const d = X.paraDelta(aOnce()), n = d['4H'].length;
      if (!n) { msg('No hay extras «Por pasar» a la vista para exportar.', 'warn'); return; }
      const wb = XLSX.utils.book_new(), enc = ['Fecha', 'Número de legajo', 'Código de novedad', 'Cantidad', 'Valor', 'Observaciones'];
      for (const emp of ['4H']) if (d[emp].length) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([enc].concat(d[emp].map(f => [f.fecha.split('-').reverse().join('/'), f.legajo, f.codigo, f.cantidad, f.valor, f.observaciones]))), emp === '4H' ? 'Novedades 4H' : 'Novedades 4H OC');
      XLSX.writeFile(wb, 'extras_para_delta_' + hoyIso() + '.xlsx');
      msg(n + ' renglón(es) exportados (por recibo, 4H). Cargalos en Delta y después tocá «Marcar como pasadas».', 'ok');
    });
    $('ex-xlsx').addEventListener('click', () => {
      if (!est.grid) return;
      const aoa = [['Legajo', 'Persona', 'Fecha', 'Tipo', 'Código', 'Cantidad', 'Estado', 'Comentario', 'Cargó']].concat(est.grid.filtradas().map(f => { const t = X.TIPOS[f.tipo] || {}; return [f.legajo, f.persona, f.fecha, t.etq || f.tipo, t.codigo || '', Number(f.cantidad), vistaEstado(f)[0], f.comentario || '', f.cargado_por || '']; }));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Extras'); XLSX.writeFile(wb, 'extras_mensualizados.xlsx');
    });
    await cargarPersonas(); await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaExtras = api;
})(typeof self !== 'undefined' ? self : this);
