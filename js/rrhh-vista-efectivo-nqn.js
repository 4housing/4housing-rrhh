/* ==========================================================================
   RRHH · «Efectivo Oper NQN» (menú, debajo de Efectivo operarios): efectivo del mes de los jornalizados de Neuquén.
   VERSIÓN DE PARTIDA a verificar: por persona, lo que LIQUIDÓ Tango en 4H_OC (concepto 55011 «Copar. Neuquén» = días × jornal, y otros conceptos de efectivo)
   contra días × jornal efectivo de la escala de Neuquén del mes (Escalas › Escala Neuquén, tabla rrhh_escala_nqn). Lógica en js/rrhh-efectivo-nqn.js.
   Quiénes son NQN: el grupo «Operario NQN» (Legajos → Editar, o el de su categoría). Sección «costos». Solo para ver por pantalla.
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
  const ESTADOS = { ok: ['Coincide', '#d9f0de', '#1e6b32', 'Días × jornal de la escala = lo que liquidó Tango'], dif: ['Difiere', '#fff1c2', '#8a6a00', 'Distinto de lo que liquidó Tango'], sinliq: ['Sin Tango', '#eceff1', '#5f6368', 'Tango no liquidó efectivo a esta persona este mes (o no hay liquidación importada)'], sinescala: ['Sin escala', '#f8d7d4', '#a5271f', 'El mes no tiene jornal efectivo en Escalas › Escala Neuquén'] };
  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla } = ctx, PE = ctx.Persona || root.RRHHPersona, N = ctx.Nqn || root.RRHHEfectivoNqn;
    if (ctx.titulo) ctx.titulo('Efectivo Oper NQN', 'Efectivo de los jornalizados de Neuquén: lo liquidado por Tango contra días × jornal de la escala');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver esta pantalla hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const $ = id => document.getElementById(id), hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1), est = { mes: mesHoy, emp: null, cats: null, grid: null };
    $main.innerHTML = '<div class="barra"><label>Mes <select id="nq-mes"></select></label><span id="nq-info" style="align-self:center;font-size:12.5px"></span><span class="sp"></span><button type="button" class="btn sec" id="nq-xlsx">Exportar a Excel</button></div>'
      + '<div class="est" id="nq-msg" style="margin:8px 0"></div><div id="nq-tabla" class="es-centro lq-compu"></div>'
      + '<p class="nota"><b>Versión de partida, a verificar con Tango.</b> «Liquidado 55011» es lo que Tango pagó en el concepto <i>Copar. Neuquén</i> (cantidad = días); «Calculado» = esos días × el jornal efectivo de la escala de Neuquén del mes; «Diferencia» = calculado − liquidado. '
      + '«Otros efectivo» suma los demás conceptos de efectivo (códigos desde 55000) que Tango liquidó a la persona. Todavía no se calculan sábados, feriados ni horas extra de Neuquén: falta confirmar la regla. Solo para ver por pantalla.</p>';
    const msg = (t, c) => { const e = $('nq-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    $('nq-mes').innerHTML = Array.from({ length: 24 }, (_, k) => { const x = new Date(hoy.getFullYear(), hoy.getMonth() - k, 1); return x.getFullYear() + '-' + pad(x.getMonth() + 1); }).map(m => '<option value="' + m + '"' + (m === est.mes ? ' selected' : '') + '>' + mmy(m) + '</option>').join('');
    async function cargar() {
      msg('Cargando…');
      try {
        if (!est.emp) { est.emp = await traerTodo(sb, 'rrhh_empleados', '*', ['legajo']); est.cats = PE ? await PE.cargarCategorias(sb) : { catalogo: [], mix: [] }; }
        const [y, mm] = est.mes.split('-').map(Number), ini = est.mes + '-01', fin = est.mes + '-' + pad(new Date(y, mm, 0).getDate());
        const nqn = est.emp.filter(e => e.activo !== false && PE && PE.grupoDe(e, est.cats) === 'operario_nqn' && !((e.fecha_egreso && String(e.fecha_egreso).slice(0, 10) < ini) || ((e.ultima_alta || e.alta_tango) && String(e.ultima_alta || e.alta_tango).slice(0, 10) > fin)));
        const set = new Set(nqn.map(e => Number(e.legajo)));
        const rj = await sb.from('rrhh_escala_nqn').select('jornal_efectivo').eq('periodo', est.mes).maybeSingle(); const jornal = rj.error || !rj.data ? null : Number(rj.data.jornal_efectivo);
        const filas = (await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,nro_concepto,importe,cantidad,valor', ['id'], { periodo: est.mes, empresa: '4H_OC' })).filter(f => set.has(Number(f.legajo)));
        const r = N.armar({ personas: nqn.map(e => ({ legajo: e.legajo, nombre: e.nombre })), jornal, filas });
        $('nq-info').innerHTML = (jornal == null ? '<span style="color:#a15c00">⚠ El mes no tiene jornal efectivo en Escalas › Escala Neuquén.</span>' : 'Jornal efectivo de ' + mmy(est.mes) + ': <b>$ ' + ars(jornal) + '</b> por día') + (r.hayLiquidacion ? '' : ' · <span style="color:#a15c00">no hay liquidación de efectivo (4H_OC) importada de este mes</span>');
        est.filas = r.filas; pintar(); msg('');
      } catch (e) { msg('No pude cargar: ' + e.message, 'mal'); }
    }
    function pintar() {
      const cols = [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 50, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 120, texto: f => corto(f.nombre), html: f => '<span title="' + esc(f.legajo + ' · ' + f.nombre) + '">' + esc(corto(f.nombre)) + '</span>', valor: f => f.nombre },
        { k: 'dias', titulo: 'Días', tipo: 'n', min: 52, texto: f => String(f.dias).replace('.', ','), valor: f => f.dias },
        { k: 'vt', titulo: 'Valor Tango\npor día', tipo: 'n', min: 96, texto: f => (f.valorTango == null ? '' : ars(f.valorTango)), valor: f => f.valorTango || 0 },
        { k: 'liq', titulo: 'Liquidado\n55011', tipo: 'n', min: 100, texto: f => ars(f.liq55011), valor: f => f.liq55011 },
        { k: 'cal', titulo: 'Calculado\ndías × jornal', tipo: 'n', min: 104, texto: f => (f.calculado == null ? '' : ars(f.calculado)), valor: f => f.calculado || 0 },
        { k: 'dif', titulo: 'Diferencia', tipo: 'n', min: 92, texto: f => (f.dif == null ? '' : ars(f.dif)), valor: f => f.dif || 0 },
        { k: 'otros', titulo: 'Otros\nefectivo', tipo: 'n', min: 92, texto: f => ars(f.otros), html: f => '<span title="' + esc(f.otrosDet || 'sin otros conceptos') + '" style="cursor:help">' + ars(f.otros) + '</span>', valor: f => f.otros },
        { k: 'tot', titulo: 'Total\nTango', tipo: 'n', min: 104, texto: f => ars(f.total), valor: f => f.total },
        { k: 'est', titulo: 'Estado', cls: 'izq', min: 84, texto: f => ESTADOS[f.estado][0], html: f => '<span title="' + esc(ESTADOS[f.estado][3]) + '" style="background:' + ESTADOS[f.estado][1] + ';color:' + ESTADOS[f.estado][2] + ';padding:1px 6px;border-radius:8px;font-size:11.5px">' + ESTADOS[f.estado][0] + '</span>', valor: f => ESTADOS[f.estado][0] }];
      cols.forEach(c => { c.fijo = true; });
      est.grid = Tabla.crear({ el: $('nq-tabla'), id: 'efectivo-nqn-v1', columnas: cols, esc, compacta: true, vacio: 'No hay personas del grupo «Operario NQN» activas en ' + mmy(est.mes) + '. El grupo se asigna en Legajos → Editar o en Categorías.',
        pie: rows => ['', 'TOTAL · ' + rows.length + ' pers.', '', '', ars(rows.reduce((s, f) => s + f.liq55011, 0)), ars(rows.reduce((s, f) => s + (f.calculado || 0), 0)), ars(rows.reduce((s, f) => s + (f.dif || 0), 0)), ars(rows.reduce((s, f) => s + f.otros, 0)), ars(rows.reduce((s, f) => s + f.total, 0)), ''] });
      est.grid.render(est.filas);
    }
    $('nq-mes').addEventListener('change', e => { est.mes = e.target.value; cargar(); });
    $('nq-xlsx').addEventListener('click', () => {
      if (typeof XLSX === 'undefined' || !est.grid) return;
      const a = [['Legajo', 'Persona', 'Días', 'Valor Tango por día', 'Liquidado 55011', 'Calculado días × jornal', 'Diferencia', 'Otros efectivo', 'Total Tango', 'Estado']].concat(est.grid.filtradas().map(f => [f.legajo, f.nombre, f.dias, f.valorTango == null ? '' : f.valorTango, f.liq55011, f.calculado == null ? '' : f.calculado, f.dif == null ? '' : f.dif, f.otros, f.total, ESTADOS[f.estado][0]]));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a), 'Efectivo NQN'); XLSX.writeFile(wb, 'efectivo_nqn_' + est.mes + '.xlsx');
    });
    await cargar();
  }
  root.RRHHVistaEfectivoNqn = { montar };
})(typeof self !== 'undefined' ? self : this);
