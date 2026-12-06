/* ==========================================================================
   RRHH · Vacaciones · solapa «Plan anual»: tabla limpia (días por ley, pendiente, días del año, tomados, planificados, disponible) y Gantt por semana.
   Se monta desde rrhh-vista-vacaciones.js con RRHHVistaVacPlan.crear({ sb, esc, Tabla, XLSX, V, P, est, $, msg, traer, puedeEditar }) → { pintar() }.
   Necesita sql/rrhh_37_vac_plan.sql. Los datos de Tango se suben una vez por mes (export de Vacaciones: hojas «Vacaciones» y «Tramos»).
   No muestra controles contra Tango ni análisis: eso se resuelve con RRHH fuera de la app.
   ========================================================================== */
(function (root) {
  'use strict';
  const dmy = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
  const dmyc = iso => { if (!iso) return ''; const [a, m, d] = String(iso).slice(0, 10).split('-'); return d + '/' + m + '/' + a.slice(2); };
  const RECUERDO = { sub: null, per: null, gf: {} };   // solo en memoria de la página: sobrevive al cambiar de solapa y se pierde al refrescar
  const dec = n => (n == null || n === '' ? '' : String(Number(n)).replace('.', ','));
  const pad = n => String(n).padStart(2, '0');
  const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

  function crear(ctx) {
    const { sb, esc, Tabla, XLSX, V, P, est, $, msg, traer, puedeEditar } = ctx;
    const hoy = new Date(), corte = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1) + '-' + pad(hoy.getDate());
    const p = est.plan = est.plan || { cargado: false, planes: new Map(), anios: [], tramos: [], subvista: 'tabla', per: P.periodoPorDefecto(corte), filas: [], abierto: null, anio: hoy.getFullYear() };
    if (RECUERDO.sub) p.subvista = RECUERDO.sub; if (RECUERDO.per) p.per = RECUERDO.per; p.gf = RECUERDO.gf;

    async function cargarDatos() {
      $('va-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      try {
        const [pl, an, tr] = await Promise.all([traer(sb, 'rrhh_vac_plan', '*', ['legajo']), traer(sb, 'rrhh_vac_tango_anios', '*', ['legajo', 'anio']), traer(sb, 'rrhh_vac_tango_tramos', '*', ['legajo', 'desde', 'id'])]);
        p.planes = new Map(pl.map(x => [x.legajo, x])); p.anios = an; p.tramos = tr; p.cargado = true;
      } catch (e) { $('va-tabla').innerHTML = '<div class="empty">No pude cargar el plan de vacaciones: ' + esc(e.message) + '<br>¿Se corrió <code>sql/rrhh_37_vac_plan.sql</code> en Supabase?</div>'; return false; }
      return true;
    }
    const cargadoEn = () => { const f = p.anios.map(x => x.cargado_en).filter(Boolean).sort(); return f.length ? f[f.length - 1] : null; };

    function pintarForm() {
      const c = cargadoEn(), nPed = P.tramosDePedidos(est.pedidos, p.tramos, p.anio).length;
      $('va-form').innerHTML = `<div class="barra" style="margin-bottom:8px">
        <button type="button" class="btn${p.subvista === 'tabla' ? '' : ' sec'}" data-sv="tabla">Tabla</button> <button type="button" class="btn${p.subvista === 'gantt' ? '' : ' sec'}" data-sv="gantt">Gantt</button>
        <span class="sp"></span>
        ${puedeEditar ? '<label class="btn sec" style="cursor:pointer">Subir export de Vacaciones de Tango<input type="file" id="vp-archivo" accept=".xlsx,.xls" style="display:none"></label>' : ''}
        <span class="nota" style="margin:0 0 0 8px" title="pend. = pendiente al cierre del año anterior · tom. = tomados hasta el corte · plan. = planificados después del corte · disp. = disponible sin planificar · ● alta original · ✎ fecha ajustada">${c ? 'Datos de Tango cargados el ' + esc(dmy(c)) : '<b>Todavía no se cargó el export de Tango.</b>'} · corte: ${esc(dmy(corte))}${nPed ? ' · incluye ' + nPed + ' pedido(s) de la solapa Pedidos que Tango todavía no tiene' : ''}</span></div>`;
      $('va-form').querySelectorAll('[data-sv]').forEach(b => b.addEventListener('click', () => { p.subvista = RECUERDO.sub = b.dataset.sv; p.abierto = null; pintar(); }));
      const f = $('vp-archivo'); if (f) f.addEventListener('change', subir);
    }

    async function subir(ev) {
      const f = ev.target.files && ev.target.files[0]; ev.target.value = ''; if (!f) return;
      try {
        msg('Leyendo el archivo…');
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: false });
        const mats = wb.SheetNames.map(n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true }));
        const r = P.leerTango(mats);
        if (r.errores.length) { msg(r.errores.slice(0, 4).join(' '), 'mal'); return; }
        const legs = new Set(r.anios.map(x => x.legajo)), anios = [...new Set(r.anios.map(x => x.anio))].sort();
        const txt = 'Se reemplazan los datos de Tango por los de este archivo:\n· ' + legs.size + ' legajos, años de cierre ' + anios.join(', ') + '\n· ' + r.tramos.length + ' tramos de vacaciones' + (r.avisos.length ? '\n· Avisos: ' + r.avisos.slice(0, 3).join(' ') : '') + '\n\n¿Cargar?';
        if (!window.confirm(txt)) { msg(''); return; }
        const { data, error } = await sb.rpc('rrhh_vac_tango_reemplazar', { p_anios: r.anios, p_tramos: r.tramos }); if (error) throw new Error(error.message);
        await cargarDatos(); pintar(); msg('Listo: ' + (data ? data.anios : r.anios.length) + ' filas de años y ' + (data ? data.tramos : r.tramos.length) + ' tramos cargados.', 'ok');
      } catch (e) { msg('No se pudo cargar: ' + e.message, 'mal'); }
    }

    const tramosConPedidos = () => p.tramos.concat(P.tramosDePedidos(est.pedidos, p.tramos, p.anio));   // los pedidos de la app que Tango todavía no tiene
    const armarFilas = () => P.calcular({ empleados: est.empleados, planes: p.planes, anios: p.anios, tramos: tramosConPedidos(), corte, anio: p.anio });

    function tabla() {
      const A = p.anio, filas = p.filas = armarFilas();
      const ico = f => (f.ok ? '<span style="color:#1e8e3e;font-weight:700;font-size:15px" title="Los días por ley (' + f.ley + ') coinciden con los días ' + A + ' (' + f.dias + ')">✓︎</span>'
        : '<span style="color:#c5221f;font-weight:700;font-size:15px" title="Los días por ley (' + f.ley + ') no coinciden con los días ' + A + ' (' + f.dias + ')">✘</span>');
      const cols = [
        ...(puedeEditar ? [{ k: 'acc', titulo: '', cls: 'izq', min: 34, fijo: true, texto: () => '', html: f => '<button type="button" class="btn-mini" data-ed="' + f.legajo + '" title="Editar la fecha base o los días reconocidos">✎</button>' }] : []),
        { k: 'legajo', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 38, fijo: true, texto: f => String(f.legajo) },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 118, fijo: true, texto: f => f.corto, html: f => '<span title="' + esc(f.nombre) + '">' + esc(f.corto) + '</span>' },
        { k: 'base', titulo: 'Ingreso\nbase', cls: 'izq', min: 66, fijo: true, texto: f => dmyc(f.base), valor: f => f.base || '',
          html: f => '<span style="cursor:help" title="' + esc('Fecha base: ' + dmy(f.base) + ' · Fuente: ' + f.fuente + (f.antiguedad ? ' · Antigüedad al 31/12/' + A + ': ' + f.antiguedad : '')) + '">' + esc(dmyc(f.base)) + (f.fuente !== 'Tango' ? ' <span style="color:#8a6d00">' + (f.fuente === 'Ajustada' ? '✎' : '●') + '</span>' : '') + '</span>' },
        { k: 'ley', titulo: 'Días\nley', tipo: 'n', min: 40, fijo: true, texto: f => dec(f.ley), valor: f => f.ley },
        { k: 'ok', titulo: 'Ok', cls: 'izq', min: 34, fijo: true, texto: f => (f.ok ? '✓︎' : '✘'), html: f => ico(f) },
        { k: 'pend', titulo: A - 1 + '\npend.', tipo: 'n', min: 44, fijo: true, texto: f => dec(f.pendiente), valor: f => f.pendiente },
        { k: 'dias', titulo: 'Días\n' + A, tipo: 'n', min: 40, fijo: true, texto: f => dec(f.dias), valor: f => f.dias, html: f => esc(dec(f.dias)) + (f.reconocidos != null ? ' <span title="Días reconocidos distintos de la ley" style="color:#8a6d00;cursor:help">*</span>' : '') },
        { k: 'tom', titulo: A + ':\ntom.', tipo: 'n', min: 44, fijo: true, texto: f => dec(f.tomados), valor: f => f.tomados },
        { k: 'plan', titulo: A + ':\nplan.', tipo: 'n', min: 44, fijo: true, texto: f => dec(f.planificados), valor: f => f.planificados },
        { k: 'disp', titulo: 'Disp.\nsin plan.', tipo: 'n', min: 56, fijo: true, texto: f => dec(f.disponible), valor: f => f.disponible }];
      const off = puedeEditar ? 1 : 0;
      est.cols = cols;
      est.grid = Tabla.crear({ el: $('va-tabla'), id: 'vacaciones-plan-v1', columnas: cols, esc, compacta: true,
        pie: rows => { const s = k => dec(rows.reduce((t, f) => t + f[k], 0)); return [...(off ? [''] : []), '', 'TOTAL · ' + rows.length, '', '', '', s('pendiente'), s('dias'), s('tomados'), s('planificados'), s('disponible')]; } });
      est.grid.render(filas);
    }

    function selectorPeriodo() {
      const a1 = Math.min(Number(corte.slice(0, 4)) - 1, Number(p.tramos.reduce((m, t) => (t.desde < m ? t.desde : m), corte).slice(0, 4))), a2 = String(Math.max(Number(corte.slice(0, 4)) + 2, ...p.tramos.map(t => Number(String(t.hasta).slice(0, 4)))));
      const anios = []; for (let a = Number(a1); a <= Number(a2); a++) anios.push(a);
      const mes = (id, v) => '<select id="' + id + '">' + MESES.map((m, i) => '<option value="' + pad(i + 1) + '"' + (v === pad(i + 1) ? ' selected' : '') + '>' + m + '</option>').join('') + '</select>';
      const anio = (id, v) => '<select id="' + id + '">' + anios.map(a => '<option value="' + a + '"' + (String(a) === v ? ' selected' : '') + '>' + a + '</option>').join('') + '</select>';
      return '<div class="barra" style="margin:0 0 8px"><label>Desde ' + mes('gp-md', p.per.desde.slice(5)) + ' ' + anio('gp-ad', p.per.desde.slice(0, 4)) + '</label>'
        + '<label>Hasta ' + mes('gp-mh', p.per.hasta.slice(5)) + ' ' + anio('gp-ah', p.per.hasta.slice(0, 4)) + '</label>'
        + '<button type="button" class="btn sec" id="gp-def" title="El mes actual y los 3 siguientes">Mes actual + 3</button><span class="nota" style="margin:0">Máximo ' + P.MAX_MESES + ' meses.</span></div>';
    }
    function gantt() {
      const filas = p.filas = armarFilas(), rg = P.rangoSemanas(p.per.desde, p.per.hasta), ancho = rg.semanas <= 20 ? 30 : rg.semanas <= 40 ? 24 : 18;
      p.per = RECUERDO.per = { desde: rg.ym1, hasta: rg.ym2 };
      const gf = p.gf || (p.gf = {}), valG = { legajo: f => String(f.legajo), nombre: f => f.nombre || '', disp: f => dec(f.disponible) };
      const vis = filas.filter(f => Object.keys(valG).every(k => !gf[k] || gf[k].has(valG[k](f))));
      const g = P.gantt({ filas: vis, tramos: tramosConPedidos(), corte, desde: rg.desde, semanas: rg.semanas }), semCorte = P.lunes(corte);
      const fb = k => '<button type="button" class="th-fil' + (gf[k] ? ' on' : '') + '" data-gf="' + k + '" title="Filtrar" aria-label="Filtrar">▾</button>';
      let meses = '', ult = null, span = 0;
      const cierre = () => { if (span) meses += '<th colspan="' + span + '" style="text-align:left;font-size:10px;padding:0 2px;border-left:1px solid #cdd5c5">' + esc(ult) + '</th>'; };
      g.semanas.forEach(w => { const [a, m] = w.split('-'), et = MESES[Number(m) - 1] + ' ' + a.slice(2); if (et !== ult) { cierre(); ult = et; span = 0; } span++; }); cierre();
      const dias = g.semanas.map(w => '<th style="font-size:9px;font-weight:600;padding:0;width:' + ancho + 'px;min-width:' + ancho + 'px;text-align:center;' + (w === semCorte ? 'background:#d6ecfa;' : '') + '">' + w.slice(8) + '</th>').join('');
      const cuerpo = g.filas.map((fg, i) => {
        const f = vis[i];
        return '<tr><td class="izq" style="position:sticky;left:0;background:#fff;z-index:1;white-space:nowrap">' + f.legajo + '</td><td class="izq" style="position:sticky;left:54px;background:#fff;z-index:1;white-space:nowrap" title="' + esc(f.nombre) + '">' + esc(f.corto) + '</td>'
          + '<td style="position:sticky;left:176px;background:#fff;z-index:1;text-align:center;border-right:2px solid #cdd5c5">' + esc(dec(f.disponible)) + '</td>'
          + fg.celdas.map((c, j) => '<td style="padding:0;height:20px;border-left:1px solid #eef1ea;' + (g.semanas[j] === semCorte && !c ? 'background:#e8f4fc;' : '') + (c === 1 ? 'background:#5baa6b;' : c === 2 ? 'background:#4a90d9;' : c === 3 ? 'background:#e0a030;' : '') + '"' + (fg.detalle[j] ? ' title="' + esc(fg.detalle[j]) + '"' : '') + '></td>').join('') + '</tr>';
      }).join('');
      $('va-tabla').innerHTML = selectorPeriodo() + (Object.keys(gf).length ? '<p class="nota" style="margin:0 0 6px"><b>' + vis.length + ' de ' + filas.length + ' personas</b> <button type="button" class="btn sec" id="gp-limpiar">Quitar filtros</button></p>' : '') + '<p class="nota" style="margin:0 0 6px"><span style="display:inline-block;width:12px;height:12px;background:#5baa6b;vertical-align:-2px"></span> ya tomadas (hasta el corte) · <span style="display:inline-block;width:12px;height:12px;background:#4a90d9;vertical-align:-2px"></span> planificadas (después del corte) · <span style="display:inline-block;width:12px;height:12px;background:#e0a030;vertical-align:-2px"></span> pedido cargado en la app que todavía no está en Tango · celeste: semana de hoy · cada columna es una semana (lunes); pasá el cursor por una marca para ver las fechas.</p>'
        + '<div class="tblwrap" style="overflow:auto"><table class="tbl fija" style="width:auto;table-layout:fixed"><thead><tr><th rowspan="2" class="izq" style="position:sticky;left:0;background:#dde6d3;z-index:2;width:54px;min-width:54px"><span>Leg.</span>' + fb('legajo') + '</th><th rowspan="2" class="izq" style="position:sticky;left:54px;background:#dde6d3;z-index:2;width:122px;min-width:122px"><span>Persona</span>' + fb('nombre') + '</th><th rowspan="2" style="position:sticky;left:176px;background:#dde6d3;z-index:2;width:86px;min-width:86px;border-right:2px solid #cdd5c5"><span>Disponible</span>' + fb('disp') + '</th>' + meses + '</tr><tr>' + dias + '</tr></thead><tbody>' + cuerpo + '</tbody></table></div>';
      est.grid = null; est.cols = null;
      // Si el «hasta» queda antes del «desde», el «hasta» se iguala al «desde» (al cambiar de a un selector se pasa por estados intermedios).
      const cambio = () => {
        let d = $('gp-ad').value + '-' + $('gp-md').value, h = $('gp-ah').value + '-' + $('gp-mh').value;
        if (h < d) h = d;
        p.per = { desde: d, hasta: h }; gantt();
      };
      ['gp-md', 'gp-ad', 'gp-mh', 'gp-ah'].forEach(id => $(id).addEventListener('change', cambio));
      $('gp-def').addEventListener('click', () => { p.per = P.periodoPorDefecto(corte); gantt(); });
      if ($('gp-limpiar')) $('gp-limpiar').addEventListener('click', () => { Object.keys(gf).forEach(k => delete gf[k]); gantt(); });
      $('va-tabla').querySelectorAll('[data-gf]').forEach(b => b.addEventListener('click', () => {
        const k = b.dataset.gf, otros = filas.filter(f => Object.keys(valG).every(j => j === k || !gf[j] || gf[j].has(valG[j](f))));   // opciones que dejan los otros filtros (como en Excel)
        const ops = [...new Set(otros.map(valG[k]))].sort((a, c) => (k === 'nombre' ? a.localeCompare(c, 'es') : Number(String(a).replace(',', '.')) - Number(String(c).replace(',', '.'))));
        Tabla.filtroPopup({ boton: b, titulo: k === 'legajo' ? 'Leg.' : k === 'nombre' ? 'Persona' : 'Disponible', opciones: ops, seleccion: gf[k] ? [...gf[k]].filter(t => ops.includes(t)) : null, esc, alAplicar: sel => { if (sel) gf[k] = new Set(sel); else delete gf[k]; gantt(); } });
      }));
    }

    function panelEdicion(leg) {
      const f = p.filas.find(x => x.legajo === leg), e = est.empleados.find(x => x.legajo === leg); if (!f || !e) { $('va-panel').innerHTML = ''; return; }
      const pl = p.planes.get(leg) || {}, original = e.alta_original || e.ultima_alta || e.alta_tango || '';
      p.abierto = leg;
      $('va-panel').innerHTML = `<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>${esc(f.nombre)} · legajo ${leg}</h3></div><div class="card-b"><div class="barra">
        <label>Fecha de ingreso base<input type="date" id="vp-base" value="${esc(pl.fecha_base || '')}"></label>
        <label>Días ${p.anio} reconocidos<input type="text" id="vp-dias" inputmode="decimal" style="width:80px" value="${pl.dias_reconocidos == null ? '' : esc(dec(pl.dias_reconocidos))}"></label>
        <label>Nota<input type="text" id="vp-nota" maxlength="200" size="34" value="${esc(pl.nota || '')}"></label>
        <button type="button" class="btn" id="vp-guardar">Guardar</button> <button type="button" class="btn sec" id="vp-cerrar">Cerrar</button></div>
        <p class="nota" style="margin-bottom:0">Si dejás la fecha vacía se usa la de Legajos (<b>${esc(dmy(original) || 'sin dato')}</b>). Si dejás los días vacíos se usan los de la ley (<b>${dec(f.ley)}</b> con la fecha actual). Los días reconocidos solo se completan cuando lo acordado difiere de la ley (por ejemplo, antigüedad reconocida).</p></div></div>`;
      $('vp-cerrar').addEventListener('click', () => { p.abierto = null; $('va-panel').innerHTML = ''; });
      $('vp-guardar').addEventListener('click', async () => {
        try {
          const base = $('vp-base').value || null, ds = $('vp-dias').value.trim(), dias = ds === '' ? null : Number(ds.replace(',', '.')), nota = $('vp-nota').value.trim() || null;
          if (base && !/^\d{4}-\d{2}-\d{2}$/.test(base)) { msg('La fecha no es válida.', 'mal'); return; }
          if (dias != null && (!Number.isFinite(dias) || dias < 0 || dias > 366 || (dias * 2) % 1 !== 0)) { msg('Los días reconocidos tienen que ser un número entre 0 y 366 (de a medio día).', 'mal'); return; }
          const fila = { legajo: leg, fecha_base: base, dias_reconocidos: dias, nota, excluido: !!pl.excluido, actualizado_por: est.uid, actualizado_en: new Date().toISOString() };
          const { data, error } = await sb.from('rrhh_vac_plan').upsert(fila, { onConflict: 'legajo' }).select(); if (error) throw new Error(error.message);
          p.planes.set(leg, data[0]); p.abierto = null; pintar(); msg('Guardado.', 'ok');
        } catch (e) { msg('No se pudo guardar: ' + e.message, 'mal'); }
      });
      $('va-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    async function pintar() {
      if (!p.cargado && !(await cargarDatos())) return;
      pintarForm(); $('va-panel').innerHTML = '';
      if (!p.anios.length) { $('va-tabla').innerHTML = '<div class="empty">Todavía no hay datos de Tango. ' + (puedeEditar ? 'Subí el export de Vacaciones de Tango con el botón de arriba.' : 'Pedile a RRHH que suba el export de Vacaciones de Tango.') + '</div>'; return; }
      if (p.subvista === 'gantt') gantt(); else tabla();
    }
    $('va-tabla').addEventListener('click', ev => { const b = ev.target.closest('button[data-ed]'); if (b && est.vista === 'plan') panelEdicion(Number(b.dataset.ed)); });
    return { pintar };
  }
  const api = { crear };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaVacPlan = api;
})(typeof self !== 'undefined' ? self : this);
