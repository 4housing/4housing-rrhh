/* ==========================================================================
   RRHH · «Efectivo Oper NQN» (menú, debajo de Efectivo operarios): efectivo del mes de los jornalizados de Neuquén.
   Calcula por persona (regla y supuestos en js/rrhh-efectivo-nqn.js): días HSNQN × jornal + horas extra 50 % + sábados (importe fijo por sábado), redondeado al millar siguiente,
   y lo contrasta con lo que LIQUIDÓ Tango en 4H_OC (55011, 55014, 55017, otros). Abajo, los valores propios de cada persona (jornal propio e importe por sábado), por mes (sql/rrhh_73_nqn_persona.sql).
   Quiénes son NQN: el grupo «Operario NQN». Sección «costos»; editar los valores propios requiere Editar en «costos». Solo para ver por pantalla.
   Se monta con RRHHVistaEfectivoNqn.montar({ sb, $main, esc, PERM, XLSX, Tabla, titulo, Persona, Nqn }).
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0'), mmy = m => String(m).split('-').reverse().join('/');
  const ars = n => (n == null || !isFinite(n) ? '' : Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const corto = n => { const s = String(n || ''), i = s.indexOf(','); if (i < 0) return s; const nom = s.slice(i + 1).trim(); return s.slice(0, i) + ', ' + nom.slice(0, 3) + (nom.length > 3 ? '.' : ''); };
  async function traerTodo(sb, tabla, columnas, orden, filtros) {
    const out = [];
    for (let d = 0; ; d += 1000) {
      let q = sb.from(tabla).select(columnas); for (const [k, v] of Object.entries(filtros || {})) q = q.eq(k, v);
      const { data, error } = await orden.reduce((x, c) => x.order(c), q).range(d, d + 999); if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  }
  const ESTADOS = { ok: ['Coincide', '#d9f0de', '#1e6b32', 'Días, horas extra y sábados iguales a lo que liquidó Tango'], dif: ['Difiere', '#fff1c2', '#8a6a00', 'Distinto de lo que liquidó Tango en algún concepto (ver 55011, 55014, 55017)'], sinliq: ['Sin Tango', '#eceff1', '#5f6368', 'Tango no liquidó efectivo a esta persona este mes (o no hay liquidación importada)'], sinescala: ['Sin jornal', '#f8d7d4', '#a5271f', 'No hay jornal: ni propio ni en Escalas › Escala Neuquén'], faltasab: ['Falta sábado', '#f8d7d4', '#a5271f', 'Tiene sábados y no se cargó su importe por sábado (abajo)'] };
  const num = v => { const t = String(v == null ? '' : v).trim(); if (t === '') return null; const n = t.includes(',') ? Number(t.replace(/\./g, '').replace(',', '.')) : /^\d+\.\d{1,2}$/.test(t) ? Number(t) : Number(t.replace(/\./g, '')); return Number.isFinite(n) ? n : null; };
  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla } = ctx, PE = ctx.Persona || root.RRHHPersona, N = ctx.Nqn || root.RRHHEfectivoNqn, puedeEditar = PERM.editar.has('costos');
    if (ctx.titulo) ctx.titulo('Efectivo Oper NQN', 'Efectivo de los jornalizados de Neuquén: días, horas extra y sábados contra lo liquidado por Tango');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver esta pantalla hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const $ = id => document.getElementById(id), hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1), est = { mes: mesHoy, emp: null, cats: null, grid: null, gridV: null, filas: [], fijos: new Map(), nqn: [], jornal: null, nov: [], liq: [], sqlFalta: false };
    $main.innerHTML = '<div class="barra"><label>Mes <select id="nq-mes"></select></label><span id="nq-info" style="align-self:center;font-size:12.5px"></span><span class="sp"></span><button type="button" class="btn sec" id="nq-xlsx">Exportar a Excel</button></div>'
      + '<div class="est" id="nq-msg" style="margin:8px 0"></div><div id="nq-tabla" class="es-centro lq-compu"></div>'
      + '<p class="nota"><b>Cómo se calcula (a verificar con Tango):</b> días de novedades <i>HSNQN</i> × jornal por día (el propio de la persona o, si no tiene, el de la escala de Neuquén del mes) + horas extra al 50 % (novedades <i>HRSEX1</i> × hora × 1,5, con la hora = jornal ÷ 8 a centavos) + sábados (novedades <i>SABADO</i> × el importe fijo por sábado de la persona), '
      + 'redondeado <b>hacia arriba al millar siguiente</b>. «Tango» es el total que liquidó 4H_OC (incluye el redondeo y otros conceptos, ej. gratificación por liquidación final, que acá no se calculan). Solo para ver por pantalla.</p>'
      + '<h3 style="margin:16px 0 4px;font-size:14px">Valores propios de cada persona</h3><p class="nota" style="margin-top:0">Jornal por día propio (dejalo vacío si cobra el de la escala), importe fijo por cada sábado y gratificación por liquidación final (la regla de cálculo se define con RRHH: por ahora se escribe a mano). Se guardan para el mes elegido; el jornal y el importe por sábado, si el mes no tiene valores, usan los del último mes cargado.</p>'
      + '<div id="nq-vals" class="es-centro lq-compu"></div>';
    const msg = (t, c) => { const e = $('nq-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    $('nq-mes').innerHTML = Array.from({ length: 24 }, (_, k) => { const x = new Date(hoy.getFullYear(), hoy.getMonth() - k, 1); return x.getFullYear() + '-' + pad(x.getMonth() + 1); }).map(m => '<option value="' + m + '"' + (m === est.mes ? ' selected' : '') + '>' + mmy(m) + '</option>').join('');
    async function cargar() {
      msg('Cargando…');
      try {
        if (!est.emp) { est.emp = await traerTodo(sb, 'rrhh_empleados', '*', ['legajo']); est.cats = PE ? await PE.cargarCategorias(sb) : { catalogo: [], mix: [] }; }
        const [y, mm] = est.mes.split('-').map(Number), ini = est.mes + '-01', fin = est.mes + '-' + pad(new Date(y, mm, 0).getDate());
        // Todo el grupo NQN: entra quien está activo en el mes y también quien Tango liquidó o tiene novedades en el mes aunque ya figure inactivo (ej.: liquidación final).
        const grupo = est.emp.filter(e => PE && PE.grupoDe(e, est.cats) === 'operario_nqn'), set0 = new Set(grupo.map(e => Number(e.legajo)));
        const rj = await sb.from('rrhh_escala_nqn').select('jornal_efectivo').eq('periodo', est.mes).maybeSingle(); est.jornal = rj.error || !rj.data ? null : Number(rj.data.jornal_efectivo);
        est.liq = (await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,tipo_liquidacion,nro_concepto,importe,cantidad,valor', ['id'], { periodo: est.mes, empresa: '4H_OC' })).filter(f => set0.has(Number(f.legajo)));
        est.nov = (await traerTodo(sb, 'rrhh_novedades', 'legajo,fecha,cod_novedad,cantidad', ['fecha', 'legajo'], { periodo: est.mes, empresa: '4H_OC' }).catch(() => [])).filter(f => set0.has(Number(f.legajo)));
        const conDatos = new Set([...est.liq.map(f => Number(f.legajo)), ...est.nov.filter(f => ['HSNQN', 'HRSEX1', 'SABADO'].includes(String(f.cod_novedad).toUpperCase())).map(f => Number(f.legajo))]);
        est.nqn = grupo.filter(e => conDatos.has(Number(e.legajo)) || (e.activo !== false && !((e.fecha_egreso && String(e.fecha_egreso).slice(0, 10) < ini) || ((e.ultima_alta || e.alta_tango) && String(e.ultima_alta || e.alta_tango).slice(0, 10) > fin))));
        est.fijos = new Map(); est.sqlFalta = false;
        est.sql74Falta = false;
        let rf = await sb.from('rrhh_nqn_persona').select('periodo,legajo,jornal_dia,sabado_importe,gratificacion').lte('periodo', est.mes).order('periodo');
        if (rf.error) { est.sql74Falta = true; rf = await sb.from('rrhh_nqn_persona').select('periodo,legajo,jornal_dia,sabado_importe').lte('periodo', est.mes).order('periodo'); }
        if (rf.error) est.sqlFalta = true; else for (const x of rf.data || []) { const ant = est.fijos.get(Number(x.legajo)) || {}; est.fijos.set(Number(x.legajo), { jornal_dia: x.jornal_dia, sabado_importe: x.sabado_importe, gratificacion: x.periodo === est.mes ? x.gratificacion : null, periodo: x.periodo }); }
        recalcular(); msg(est.sqlFalta ? 'No pude leer los valores propios (¿corriste sql/rrhh_73_nqn_persona.sql?): se calcula con la escala y sin importe por sábado.' : est.sql74Falta ? 'Falta correr sql/rrhh_74_nqn_gratificacion.sql para poder cargar la gratificación.' : '', est.sqlFalta || est.sql74Falta ? 'warn' : '');
      } catch (e) { msg('No pude cargar: ' + e.message, 'mal'); }
    }
    function recalcular() {
      const arm = d => N.armar({ personas: est.nqn.map(e => ({ legajo: e.legajo, nombre: e.nombre })), jornal: est.jornal, filas: est.liq, nov: est.nov, fijos: est.fijos, desdeDia: d });
      const r = N.elegir(arm(0), N.soloSegundaQuincena(est.liq) ? arm(16) : null);
      est.filas = r.filas;
      if (PERM.editar.has('costos') && root.RRHHConciliacion && r.filas.length) root.RRHHConciliacion.guardarFoto(sb, { periodo: est.mes, grupo: 'nqn', personas: r.filas.length, totalApp: r.filas.reduce((a, f) => a + (Number(f.aPagar) || 0), 0), totalTango: r.hayLiquidacion ? r.filas.reduce((a, f) => a + (Number(f.tTotal) || 0), 0) : null });
      if (PERM.editar.has('costos') && root.RRHHEfectivoApp) root.RRHHEfectivoApp.guardar(sb, { periodo: est.mes, grupo: 'nqn', filas: r.filas.map(f => root.RRHHEfectivoApp.deFila('nqn', f, null)) });
      $('nq-info').innerHTML = (est.jornal == null ? '<span style="color:#a15c00">⚠ El mes no tiene jornal en Escalas › Escala Neuquén (las personas sin jornal propio no se calculan).</span>' : 'Jornal de la escala de ' + mmy(est.mes) + ': <b>$ ' + ars(est.jornal) + '</b> por día') + (r.hayLiquidacion ? '' : ' · <span style="color:#a15c00">no hay liquidación de efectivo (4H_OC) importada de este mes</span>') + (r.usaMitad ? ' · <span style="color:#a15c00">⚠ Tango trae solo la <b>2ª quincena</b> de este mes (no hay 1ª quincena cargada): se calcula y se compara solo lo del día 16 en adelante.</span>' : '');
      pintar(); pintarVals();
    }
    const cant = v => (v ? String(v).replace('.', ',') : '');
    function pintar() {
      const cols = [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 46, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 112, texto: f => corto(f.nombre), html: f => '<span title="' + esc(f.legajo + ' · ' + f.nombre) + '">' + esc(corto(f.nombre)) + '</span>', valor: f => f.nombre },
        { k: 'jor', titulo: 'Jornal\npor día', tipo: 'n', min: 80, texto: f => (f.jornal == null ? '' : ars(f.jornal)), valor: f => f.jornal || 0 },
        { k: 'dias', titulo: 'Días', tipo: 'n', min: 40, texto: f => cant(f.dias), valor: f => f.dias },
        { k: 'cd', titulo: '$ Días', tipo: 'n', min: 92, texto: f => ars(f.cDias), valor: f => f.cDias },
        { k: 'hs', titulo: 'Hs\nextra', tipo: 'n', min: 40, texto: f => cant(f.horas), valor: f => f.horas },
        { k: 'ch', titulo: '$ Hs\nextra', tipo: 'n', min: 80, texto: f => ars(f.cHe), valor: f => f.cHe },
        { k: 'sa', titulo: 'Sáb.', tipo: 'n', min: 38, texto: f => cant(f.sabados), valor: f => f.sabados },
        { k: 'cs', titulo: '$ Sáb.', tipo: 'n', min: 80, texto: f => ars(f.cSab), valor: f => f.cSab },
        { k: 'gr', titulo: 'Gratif.\nliq. final', tipo: 'n', min: 92, texto: f => ars(f.cGrat), html: f => '<span title="' + esc('Cargada a mano abajo (no se calcula: la regla se define con RRHH). Tango liquidó: ' + ars(f.tGrat)) + '" style="cursor:help">' + ars(f.cGrat) + '</span>', valor: f => f.cGrat },
        { k: 'ap', titulo: 'A pagar', tipo: 'n', min: 96, texto: f => ars(f.aPagar), valor: f => f.aPagar },
        { k: 'tt', titulo: 'Tango\ntotal', tipo: 'n', min: 96, texto: f => (f.dif == null ? '' : ars(f.tTotal)), html: f => '<span title="' + esc('55011: ' + ars(f.t55011) + ' · 55014: ' + ars(f.t55014) + ' · 55017: ' + ars(f.t55017) + ' · gratificación: ' + ars(f.tGrat) + ' · otros: ' + ars(f.tOtros) + (f.tOtrosDet ? ' (' + f.tOtrosDet + ')' : '') + ' · redondeo: ' + ars(f.tRedondeo)) + '" style="cursor:help">' + (f.dif == null ? '' : ars(f.tTotal)) + '</span>', valor: f => f.tTotal },
        { k: 'ot', titulo: 'Otros\nTango', tipo: 'n', min: 84, texto: f => ars(f.tOtros), html: f => '<span title="' + esc(f.tOtrosDet || 'sin otros conceptos') + '" style="cursor:help">' + ars(f.tOtros) + '</span>', valor: f => f.tOtros },
        { k: 'dif', titulo: 'Diferencia', tipo: 'n', min: 88, texto: f => (f.dif == null ? '' : ars(f.dif)), valor: f => f.dif || 0 },
        { k: 'est', titulo: 'Estado', cls: 'izq', min: 80, texto: f => ESTADOS[f.estado][0], html: f => '<span title="' + esc(ESTADOS[f.estado][3]) + '" style="background:' + ESTADOS[f.estado][1] + ';color:' + ESTADOS[f.estado][2] + ';padding:1px 6px;border-radius:8px;font-size:11.5px">' + ESTADOS[f.estado][0] + '</span>', valor: f => ESTADOS[f.estado][0] }];
      cols.forEach(c => { c.fijo = true; });
      est.grid = Tabla.crear({ el: $('nq-tabla'), id: 'efectivo-nqn-v2', columnas: cols, esc, compacta: true, vacio: 'No hay personas del grupo «Operario NQN» activas ni liquidadas en ' + mmy(est.mes) + '. El grupo se asigna en Legajos → Editar o en Categorías.',
        pie: rows => ['', 'TOTAL · ' + rows.length + ' pers.', '', '', ars(rows.reduce((s, f) => s + f.cDias, 0)), '', ars(rows.reduce((s, f) => s + f.cHe, 0)), '', ars(rows.reduce((s, f) => s + f.cSab, 0)), ars(rows.reduce((s, f) => s + f.cGrat, 0)), ars(rows.reduce((s, f) => s + f.aPagar, 0)), ars(rows.reduce((s, f) => s + (f.dif == null ? 0 : f.tTotal), 0)), ars(rows.reduce((s, f) => s + f.tOtros, 0)), ars(rows.reduce((s, f) => s + (f.dif == null ? 0 : f.dif), 0)), ''] });
      est.grid.render(est.filas);
    }
    function pintarVals() {
      const dis = puedeEditar ? '' : ' disabled', inp = (k, f, v) => '<input type="text" inputmode="decimal" data-nv="' + k + '" data-leg="' + f.legajo + '" value="' + (v == null ? '' : esc(ars(Number(v)))) + '" style="width:110px;text-align:right"' + dis + '>';
      const cols = [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', min: 46, texto: f => String(f.legajo), valor: f => f.legajo }, { k: 'persona', titulo: 'Persona', cls: 'izq', min: 120, texto: f => corto(f.nombre), valor: f => f.nombre },
        { k: 'j', titulo: 'Jornal propio\npor día', cls: 'izq', min: 130, texto: f => { const x = est.fijos.get(f.legajo); return x && x.jornal_dia != null ? ars(x.jornal_dia) : ''; }, html: f => inp('j', f, (est.fijos.get(f.legajo) || {}).jornal_dia), valor: f => ((est.fijos.get(f.legajo) || {}).jornal_dia) || 0 },
        { k: 's', titulo: 'Importe\npor sábado', cls: 'izq', min: 130, texto: f => { const x = est.fijos.get(f.legajo); return x && x.sabado_importe != null ? ars(x.sabado_importe) : ''; }, html: f => inp('s', f, (est.fijos.get(f.legajo) || {}).sabado_importe), valor: f => ((est.fijos.get(f.legajo) || {}).sabado_importe) || 0 },
        { k: 'g', titulo: 'Gratif. liq. final', cls: 'izq', min: 130, texto: f => { const x = est.fijos.get(f.legajo); return x && x.gratificacion != null ? ars(x.gratificacion) : ''; }, html: f => inp('g', f, (est.fijos.get(f.legajo) || {}).gratificacion), valor: f => ((est.fijos.get(f.legajo) || {}).gratificacion) || 0 },
        { k: 'd', titulo: 'Valores de', cls: 'izq', min: 80, texto: f => { const x = est.fijos.get(f.legajo); return x ? mmy(x.periodo) : ''; }, valor: f => ((est.fijos.get(f.legajo) || {}).periodo) || '' }];
      cols.forEach(c => { c.fijo = true; });
      est.gridV = Tabla.crear({ el: $('nq-vals'), id: 'efectivo-nqn-valores-v1', columnas: cols, esc, compacta: true, vacio: 'No hay personas del grupo «Operario NQN».' });
      est.gridV.render(est.filas);
    }
    $('nq-mes').addEventListener('change', e => { est.mes = e.target.value; cargar(); });
    $main.onchange = async ev => {
      const t = ev.target; if (!t.dataset || !t.dataset.nv || !puedeEditar) return;
      const leg = Number(t.dataset.leg), fila = t.closest('tr'), g = k => { const el = fila.querySelector('input[data-nv="' + k + '"]'); return el ? num(el.value) : null; };
      const j = g('j'), s = g('s'), gr = g('g'); if ((j != null && j <= 0) || (s != null && s < 0) || (gr != null && gr < 0)) { msg('Los importes tienen que ser números positivos.', 'mal'); return; }
      const r = j == null && s == null && gr == null ? await sb.from('rrhh_nqn_persona').delete().eq('periodo', est.mes).eq('legajo', leg) : await sb.from('rrhh_nqn_persona').upsert({ periodo: est.mes, legajo: leg, jornal_dia: j, sabado_importe: s, ...(est.sql74Falta ? {} : { gratificacion: gr }) }, { onConflict: 'periodo,legajo' });
      if (r.error) { msg('No se pudo guardar: ' + r.error.message + ' (¿corriste sql/rrhh_73_nqn_persona.sql?)', 'mal'); return; }
      if (gr != null && est.sql74Falta) { msg('Falta correr sql/rrhh_74_nqn_gratificacion.sql para guardar la gratificación.', 'mal'); return; }
      if (j == null && s == null && gr == null) est.fijos.delete(leg); else est.fijos.set(leg, { jornal_dia: j, sabado_importe: s, gratificacion: gr, periodo: est.mes });
      msg('Guardado para ' + mmy(est.mes) + '.', 'ok'); recalcular();
    };
    $('nq-xlsx').addEventListener('click', () => {
      if (typeof XLSX === 'undefined' || !est.grid) return;
      const a = [['Legajo', 'Persona', 'Jornal por día', 'Días', '$ Días', 'Hs extra', '$ Hs extra', 'Sábados', '$ Sábados', 'Gratificación liq. final a pagar', 'A pagar', 'Tango 55011', 'Tango 55014', 'Tango 55017', 'Tango gratificación 55500', 'Tango otros', 'Tango redondeo', 'Tango total', 'Diferencia', 'Estado']].concat(est.grid.filtradas().map(f => [f.legajo, f.nombre, f.jornal == null ? '' : f.jornal, f.dias, f.cDias, f.horas, f.cHe, f.sabados, f.cSab, f.cGrat, f.aPagar, f.t55011, f.t55014, f.t55017, f.tGrat, f.tOtros, f.tRedondeo, f.tTotal, f.dif == null ? '' : f.dif, ESTADOS[f.estado][0]]));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a), 'Efectivo NQN'); XLSX.writeFile(wb, 'efectivo_nqn_' + est.mes + '.xlsx');
    });
    await cargar();
  }
  root.RRHHVistaEfectivoNqn = { montar };
})(typeof self !== 'undefined' ? self : this);
