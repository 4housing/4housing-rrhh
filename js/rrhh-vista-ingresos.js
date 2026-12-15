/* ==========================================================================
   RRHH · pantalla «Ingresos por persona»: cuánto cobra una persona mes a mes (recibo, bonos y efectivo), con la variación contra el mes anterior.
   Se monta con RRHHVistaIngresos.montar({ sb, $main, esc, PERM, XLSX, Informe, Ingresos, Tabla, titulo }). Solo lee (permisos de «Costo por empleado»).
   Los meses sin liquidación importada muestran solo los bonos del histórico (ver js/rrhh-ingresos.js).
   ========================================================================== */
(function (root) {
  'use strict';
  const N0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }), N1 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const corto = p => { const m = /^(\d{4})-(\d{2})$/.exec(p || ''); return m ? MESES[+m[2] - 1] + '-' + m[1].slice(2) : (p || ''); };
  const num = n => (n == null || Number.isNaN(n) ? '—' : N0.format(n));
  const ORDEN = { rrhh_conceptos: ['nro_concepto', 'empresa'], rrhh_empleados: ['legajo'], rrhh_bonos_mes: ['num_bono', 'mes'], rrhh_efectivo_hist: ['periodo', 'legajo', 'grupo'], rrhh_bonos: ['num_bono'], rrhh_bonos_persona: ['num_bono', 'legajo'] };
  async function traerTodo(sb, tabla, columnas, periodo) {
    const out = [];
    for (let desde = 0; ; desde += 1000) {                       // la base entrega máx. 1000 filas por pedido
      let q = sb.from(tabla).select(columnas); if (periodo) q = q.eq('periodo', periodo);
      const { data, error } = await (ORDEN[tabla] || ['id']).reduce((x, c) => x.order(c), q).range(desde, desde + 999);
      if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  }
  const FUENTE = { 'liquidación': 'Liquidación', 'histórico': 'Histórico', 'liquidación + histórico': 'Liq. + histórico' };
  const TIP = { 'liquidación': 'Sale de la liquidación importada de ese mes', 'histórico': 'Sin recibo de esa persona en ese mes: solo se ven los bonos del histórico', 'liquidación + histórico': 'Se sumaron bonos del histórico: la liquidación de ese mes no los trae, o se pagaron fuera de Tango' };
  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Informe, Ingresos, Tabla, titulo } = ctx;
    titulo('Ingresos por persona', 'Cuánto cobra una persona mes a mes: recibo, bonos y efectivo');
    if (!PERM.ver.has('costos') || !PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver los ingresos hace falta permiso de <b>Ver</b> en «Costos» y en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    $main.innerHTML = '<div class="empty">Cargando…</div>';
    let periodos, catalogo, empleados, historico = new Map(), hayHist = false, efMes = new Map();
    try {
      const rp = await sb.from('rrhh_periodos').select('periodo').order('periodo', { ascending: true });
      if (rp.error) throw new Error('períodos: ' + rp.error.message);
      periodos = (rp.data || []).map(x => x.periodo).sort();
      catalogo = await traerTodo(sb, 'rrhh_conceptos', '*');
      empleados = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,departamento');
      try { const [b, p] = await Promise.all([traerTodo(sb, 'rrhh_bonos', '*'), traerTodo(sb, 'rrhh_bonos_persona', 'num_bono,legajo,importe')]); let bm = []; try { bm = await traerTodo(sb, 'rrhh_bonos_mes', 'num_bono,mes,monto'); } catch (e) { /* sin rrhh_21: se usa el último mes del período */ } historico = Ingresos.bonosHistoricos(b, p, bm); hayHist = b.length > 0; } catch (e) { /* sin histórico de bonos */ }
      try { efMes = Ingresos.efectivoPorMes(await traerTodo(sb, 'rrhh_efectivo_hist', 'periodo,legajo,grupo,importe')); } catch (e) { /* sin rrhh_22 */ }
    } catch (e) { $main.innerHTML = '<div class="empty">No pude cargar los datos: ' + esc(e.message) + '</div>'; return; }
    const est = { informes: {}, legajo: null, grid: null, cargado: false };
    const nombre = new Map(empleados.map(e => [e.legajo, e.nombre]));
    const lista = [...new Set([...empleados.map(e => e.legajo), ...historico.keys()])].sort((a, b) => a - b);
    $main.innerHTML = `
      <div class="barra">
        <label>Persona<input type="search" id="in-persona" list="in-lista" placeholder="Legajo o nombre" autocomplete="off" style="min-width:260px"></label>
        <datalist id="in-lista">${lista.map(l => '<option value="' + esc(l + ' · ' + (nombre.get(l) || '(sin padrón)')) + '"></option>').join('')}</datalist>
        <span class="sp"></span><button class="btn" id="in-export" type="button">Exportar a Excel</button>
      </div>
      <div id="in-alertas"></div><div id="in-tabla"><div class="empty">Elegí una persona (escribí el legajo o el nombre).</div></div><p class="nota" id="in-nota"></p>`;
    const $ = id => document.getElementById(id);
    async function asegurar() {
      if (est.cargado) return;
      for (const p of periodos) {
        $('in-tabla').innerHTML = '<div class="empty">Cargando ' + esc(corto(p)) + '…</div>';
        const filas = await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,empresa,tipo_liquidacion,nro_concepto,importe,cantidad', p);
        est.informes[p] = Ingresos.conEfectivoHistorico(Informe.construir({ filas, catalogo, empleados }), efMes.get(p)).informe;
      }
      est.cargado = true;
    }
    async function pintar() {
      if (!est.legajo) return;
      try { await asegurar(); } catch (e) { $('in-tabla').innerHTML = '<div class="empty">No pude cargar los meses: ' + esc(e.message) + '</div>'; return; }
      const r = Ingresos.serie(est.informes, est.legajo, historico);
      est.filas = r.filas;
      if (!r.filas.length) { est.grid = null; $('in-tabla').innerHTML = '<div class="empty">No hay datos de esta persona en los meses cargados.</div>'; $('in-nota').textContent = ''; return; }
      const pct = f => (f.pTotal == null ? '—' : (f.pTotal > 0 ? '+' : '') + N1.format(f.pTotal * 100) + ' %');
      const cols = [
        { k: 'periodo', titulo: 'Mes', sticky: true, cls: 'izq', min: 70, fijo: true, texto: f => corto(f.periodo), valor: f => f.periodo },
        { k: 'recibo', titulo: 'Recibo', tipo: 'n', min: 84, fijo: true, texto: f => num(f.recibo), valor: f => f.recibo },
        { k: 'bonos', titulo: 'Bonos', tipo: 'n', min: 84, fijo: true, texto: f => num(f.bonos), valor: f => f.bonos },
        { k: 'efectivo', titulo: 'Efectivo\n(copar y otros)', tipo: 'n', min: 92, fijo: true, texto: f => num(f.efectivo), valor: f => f.efectivo },
        { k: 'total', titulo: 'Total\ncobrado', tipo: 'n', min: 92, fijo: true, texto: f => num(f.total), valor: f => f.total },
        { k: 'dTotal', titulo: 'Variación\n($)', tipo: 'n', min: 84, fijo: true, texto: f => (f.dTotal == null ? '—' : (f.dTotal > 0 ? '+' : '') + num(f.dTotal)), valor: f => f.dTotal },
        { k: 'pTotal', titulo: 'Variación\n(%)', tipo: 'n', min: 70, fijo: true, texto: pct, valor: f => f.pTotal },
        { k: 'fuente', titulo: 'Fuente', cls: 'izq', min: 76, fijo: true, texto: f => FUENTE[f.fuente], html: f => '<span title="' + esc(TIP[f.fuente]) + '">' + esc(FUENTE[f.fuente]) + '</span>' }];
      est.cols = cols;
      est.grid = Tabla.crear({ el: $('in-tabla'), id: 'ingresos-persona-v1', compacta: true, columnas: cols, esc,
        pie: rows => ['TOTAL · ' + rows.length + ' meses', num(rows.reduce((s, f) => s + (f.recibo || 0), 0)), num(rows.reduce((s, f) => s + f.bonos, 0)), num(rows.reduce((s, f) => s + (f.efectivo || 0), 0)), num(rows.reduce((s, f) => s + f.total, 0)), '', '', ''] });
      est.grid.render(r.filas);
      const conLiq = r.filas.filter(f => f.fuente === 'liquidación').length, hist = r.filas.length - conLiq;
      $('in-nota').innerHTML = '<b>Recibo</b> = lo acreditado por el recibo de sueldo. <b>Bonos</b> = bonos de proyecto liquidados ese mes. <b>Efectivo</b> = el resto de lo liquidado por OC (coparticipación, sábados, extras…), neto de descuentos OC como Combo Hogar. '
        + (hist ? 'Los ' + hist + ' meses marcados «Histórico» no tienen liquidación importada: solo muestran los bonos del histórico, cada uno en el mes en que se contabilizó (el de «Resumen bonos»; si un bono no lo tiene, el último de su período), y no tienen recibo ni efectivo. ' : '')
        + (hayHist ? '' : 'Todavía no hay bonos históricos cargados. ') + 'La variación compara el total con el mes anterior que tenga datos.';
    }
    $('in-persona').addEventListener('change', e => { const m = /^\s*(\d+)/.exec(e.target.value); est.legajo = m ? Number(m[1]) : null; if (!est.legajo) { $('in-tabla').innerHTML = '<div class="empty">Elegí una persona de la lista.</div>'; return; } pintar(); });
    $('in-export').addEventListener('click', () => {
      if (!est.grid) return; const fl = est.grid.filtradas();
      const aoa = [est.cols.map(c => String(c.titulo).replace(/\n/g, ' ')), ...fl.map(f => est.cols.map(c => { const v = c.texto ? c.texto(f) : f[c.k]; return v == null ? '' : v; }))];
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Ingresos'); XLSX.writeFile(wb, 'ingresos_legajo_' + est.legajo + '.xlsx');
    });
  }
  root.RRHHVistaIngresos = { montar };
})(typeof self !== 'undefined' ? self : this);
