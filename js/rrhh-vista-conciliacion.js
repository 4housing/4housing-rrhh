/* ==========================================================================
   RRHH · «Controles › Conciliación del mes»: el costo del mes cierra entre el recibo (F.931) y el efectivo de cada grupo.
   Se monta con RRHHVistaConciliacion.montar({ sb, $main, esc, PERM, XLSX, Tabla, Calc, Informe, Persona, Conc, titulo }) y
   RRHHVistaConciliacion.conSolapas(ctx, montarControles) (agrega la solapa al lado de los controles existentes).
   Solo lee. Los importes salen de lo liquidado (Tango) y del F.931 guardado; nada se envía a ningún lado.
   ========================================================================== */
(function (root) {
  'use strict';
  const N0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }), N2 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const ars = n => (n == null || Number.isNaN(n) ? '—' : N0.format(n)), ars2 = n => (n == null || Number.isNaN(n) ? '—' : N2.format(n));
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const nombreMes = p => { const m = /^(\d{4})-(\d{2})$/.exec(p || ''); return m ? MESES[+m[2] - 1] + ' ' + m[1] : (p || ''); };
  const ORDEN = { rrhh_conceptos: ['nro_concepto', 'empresa'], rrhh_empleados: ['legajo'], rrhh_efectivo_hist: ['periodo', 'legajo', 'grupo'] };
  async function traerTodo(sb, tabla, columnas, filtros) {
    const out = [];
    for (let desde = 0; ; desde += 1000) {
      let q = sb.from(tabla).select(columnas);
      for (const [k, v] of Object.entries(filtros || {})) q = q.eq(k, v);
      const { data, error } = await (ORDEN[tabla] || ['id']).reduce((x, c) => x.order(c), q).range(desde, desde + 999);
      if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  }

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla, Calc, Informe, Persona: PE, Conc: K } = ctx;
    if (!PERM.ver.has('liquidacion') || !PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver la conciliación hace falta permiso de <b>Ver</b> en «Liquidación» y en «Costos».</div>'; return; }
    $main.innerHTML = '<div class="empty">Cargando…</div>';
    let periodos, catalogo, empleados, cats;
    try {
      const rp = await sb.from('rrhh_periodos').select('periodo').order('periodo', { ascending: false });
      if (rp.error) throw new Error('períodos: ' + rp.error.message);
      periodos = rp.data || [];
      catalogo = await traerTodo(sb, 'rrhh_conceptos', '*');
      empleados = await traerTodo(sb, 'rrhh_empleados', '*');
      cats = PE ? await PE.cargarCategorias(sb).catch(() => ({ catalogo: [], mix: [] })) : { catalogo: [], mix: [] };
    } catch (e) { $main.innerHTML = '<div class="empty">No pude cargar los datos: ' + esc(e.message) + '</div>'; return; }
    if (!periodos.length) { $main.innerHTML = '<div class="empty">Todavía no hay meses importados.</div>'; return; }
    const est = { periodo: periodos[0].periodo, res: null, f931: null, gridG: null, gridC: null };
    $main.innerHTML = `
      <div class="barra"><label>Mes<select id="cc-periodo">${periodos.map(p => '<option value="' + esc(p.periodo) + '">' + esc(nombreMes(p.periodo)) + '</option>').join('')}</select></label>
        <label>Tolerancia ($)<input type="text" id="cc-tol" value="1,00" inputmode="decimal" style="width:80px"></label><span class="sp"></span>
        <button class="btn" id="cc-xlsx" type="button">Exportar a Excel</button></div>
      <div id="cc-estado"></div>
      <div class="card"><div class="card-h"><h3>Costo del mes por grupo</h3></div><div class="card-b" id="cc-grupos"></div></div>
      <div class="card"><div class="card-h"><h3>Del costo del efectivo a lo que se pagó</h3></div><div class="card-b" id="cc-puente"></div></div>
      <div class="card"><div class="card-h"><h3>Del Cuesta total al Costo Excel</h3><label style="margin-left:auto">Grupo <select id="cc-pc-grupo"><option value="">Todos</option><option value="mens">Mensualizados</option><option value="ope">Operarios</option><option value="nqn">Neuquén</option></select></label></div><div class="card-b" id="cc-pc"></div></div>
      <div class="card"><div class="card-h"><h3>Controles</h3></div><div class="card-b" id="cc-ctl"></div></div>
      <div class="card"><div class="card-h"><h3>F.931 contra el recibo 4H</h3></div><div class="card-b" id="cc-f931"></div></div>
      <p class="nota">«Efectivo Tango» = lo que Tango liquidó en 4H_OC (conceptos 55xxx y el redondeo): es contra lo que comparan las solapas de efectivo de mensualizados, operarios y Neuquén. El grupo se decide como en las solapas de efectivo: Neuquén si la persona es del grupo «Operario NQN», operarios si es jornalizada y mensualizados el resto. En operarios el efectivo Tango incluye el adelanto de copar (55041), tal cual se pagó. El F.931 se carga en la solapa anterior.</p>`;
    const $ = id => document.getElementById(id), puedeJ = PERM.editar.has('liquidacion');
    $('cc-periodo').value = est.periodo;
    $('cc-ctl').addEventListener('click', async ev => {
      const b = ev.target.closest && ev.target.closest('[data-just]'); if (!b || !puedeJ) return;
      const control = b.dataset.just, ant = (est.just.get(control) || {}).nota || '';
      const nota = window.prompt('Nota de la justificación (dejá vacío para quitarla):', ant); if (nota === null) return;
      const er = await root.RRHHJustificaciones.guardar(sb, est.periodo, control, nota);
      if (er) { window.alert('No pude guardar la justificación: ' + er + '. ¿Corriste sql/rrhh_84_control_justificacion.sql?'); return; }
      est.just = await root.RRHHJustificaciones.traer(sb, est.periodo); pintar();
    });
    const tol = () => { const v = parseFloat(String($('cc-tol').value).replace(/\./g, '').replace(',', '.')); return Number.isFinite(v) && v >= 0 ? v : 1; };
    // El grupo se decide igual que en las solapas de efectivo: Neuquén por el grupo de la persona; jornalizado = operarios; el resto, mensualizados.
    const grupoDe = l => { const e = (est.padron || new Map()).get(Number(l)); if (!e) return ''; if (PE && PE.grupoDe(e, cats) === 'operario_nqn') return 'nqn'; return e.tipo_pago === 'jornalizado' ? 'ope' : 'mens'; };
    est.padron = new Map(empleados.map(e => [Number(e.legajo), e]));

    async function cargar() {
      $('cc-grupos').innerHTML = '<div class="empty">Cargando…</div>';
      try {
        let filas = await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,empresa,tipo_liquidacion,nro_concepto,importe,cantidad', { periodo: est.periodo });
        const EA = root.RRHHEfectivoApp, desdeApp = !!(EA && EA.desdeApp(est.periodo)), regsApp = desdeApp ? await EA.traer(sb, est.periodo) : [];
        if (desdeApp) filas = EA.aplicar(filas, regsApp, est.periodo);          // desde diciembre 2026 el efectivo lo emite la app
        const inf = Informe.construir({ filas, catalogo, empleados });
        const filasOC = desdeApp ? filas.filter(f => f.empresa === '4H_OC') : await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,empresa,nro_concepto,importe', { periodo: est.periodo, empresa: '4H_OC' });      // se pide aparte, con el mismo filtro que las solapas de efectivo
        let fotos = null; try { const fr = await sb.from('rrhh_conciliacion_efectivo').select('grupo,total_app,total_tango,actualizado_en').eq('periodo', est.periodo); if (!fr.error) fotos = (fr.data || []).map(x => ({ grupo: x.grupo, totalApp: Number(x.total_app), totalTango: x.total_tango == null ? null : Number(x.total_tango), actualizadoEn: x.actualizado_en })); } catch (e) { fotos = null; }
        let efHist = null; try { const h = await traerTodo(sb, 'rrhh_efectivo_hist', 'legajo,importe', { periodo: est.periodo }); if (h.length) efHist = h; } catch (e) { /* sin rrhh_22 */ }
        const r = await sb.from('rrhh_f931').select('*').eq('periodo', est.periodo); est.f931 = !r.error && r.data && r.data[0] ? r.data[0] : null;
        est.just = await root.RRHHJustificaciones.traer(sb, est.periodo);
        est.filas = filas; est.filasOC = filasOC; est.inf = inf; est.efHist = efHist; est.fotos = fotos; est.hayOC = filasOC.length > 0; est.desdeApp = desdeApp;
      } catch (e) { $('cc-grupos').innerHTML = '<div class="empty">No pude cargar el mes: ' + esc(e.message) + '</div>'; return; }
      pintar();
    }
    const colN = (k, titulo, min, f) => ({ k, titulo, tipo: 'n', min: min || 92, fijo: true, texto: x => ars(f ? f(x) : x[k]), valor: x => (f ? f(x) : x[k]) || 0 });
    function pintar() {
      est.res = K.conciliar({ informeFilas: est.inf.filas, filas: est.filasOC, grupoDe, efHist: est.efHist, fotos: est.fotos, tol: tol() });
      const r = est.res, filasG = r.grupos.concat([r.total]);
      $('cc-estado').innerHTML = (est.desdeApp ? '<div class="alertas"><div class="est ok">Desde diciembre 2026 el efectivo se emite desde la app: «Efectivo Tango» es el efectivo emitido y guardado por las solapas (control interno). Tango se compara solo en recibo y F.931.</div></div>' : '') + (est.hayOC || est.desdeApp ? '' : '<div class="alertas"><div class="est av">Este mes no tiene liquidación OC de Tango cargada: el efectivo sale en 0 (ver el efectivo histórico, si está cargado).</div></div>');
      const cols = [{ k: 'etiqueta', titulo: 'Grupo', tipo: 'txt', cls: 'izq', sticky: true, fijo: true, min: 118, texto: f => f.etiqueta }, colN('personas', 'Pers.', 50), colN('costo4H', 'Recibo 4H\n(costo)', 100), colN('oc', 'Efectivo\ncosto OC', 100), colN('lineas', 'Aguin. y\nbajas', 84), colN('bono', 'Bono\nproyecto', 84), colN('cuesta', 'Cuesta\ntotal', 100),
        colN('efectivoTango', 'Efectivo\nTango', 100), colN('efApp', 'Efectivo\napp', 100, f => f.efApp), ...(r.total.efHist != null ? [colN('efHist', 'Efectivo\nhistórico', 100, f => f.efHist)] : [])];
      const filasSinTotal = filasG.slice(0, -1);
      est.gridG = Tabla.crear({ el: $('cc-grupos'), id: 'conciliacion-grupos-v1', columnas: cols, esc, compacta: true, vacio: 'Sin datos en este mes.',
        pie: rows => { const t = r.total; return cols.map(c => c.k === 'etiqueta' ? 'TOTAL' : c.k === 'personas' ? String(t.personas) : c.k === 'efHist' ? ars(t.efHist) : c.k === 'efApp' ? ars(r.grupos.reduce((a, g) => a + (g.efApp || 0), 0)) : ars(t[c.k])); } });
      est.gridG.render(filasSinTotal);
      const colsC = [{ k: 'etiqueta', titulo: 'Control', tipo: 'txt', cls: 'izq', fijo: true, min: 330, texto: f => f.etiqueta, html: f => '<span title="' + esc(f.nota || '') + '">' + esc(f.etiqueta) + '</span>' }, colN('a', 'Uno', 100), colN('b', 'Otro', 100), colN('dif', 'Diferencia', 92),
        { k: 'ok', titulo: 'Estado', tipo: 'txt', cls: 'izq', fijo: true, min: 84, texto: f => (f.ok ? 'Coincide' : f.pendiente ? 'Sin dato' : 'Difiere'), html: f => (f.ok ? '<span class="est ok">✓ coincide</span>' : f.pendiente ? '<span class="est av">sin total guardado</span>' : '<span class="est mal">✗ difiere</span>') }];
      const JJ = root.RRHHJustificaciones, jc = f => JJ.clave('conc', f.clave), jdif = f => !f.ok && !f.pendiente && f.clave;
      colsC.push({ k: 'just', titulo: 'Justificación', tipo: 'txt', cls: 'izq', fijo: true, min: 170, texto: f => ((est.just.get(jc(f)) || {}).nota || ''),
        html: f => (!jdif(f) ? '' : (est.just.has(jc(f)) ? '<span class="est ok" title="' + esc(est.just.get(jc(f)).nota) + '">✓</span> <span style="font-size:12px">' + esc(est.just.get(jc(f)).nota) + '</span> ' : '') + (puedeJ ? '<button type="button" class="btn sec" data-just="' + esc(jc(f)) + '">' + (est.just.has(jc(f)) ? 'Editar' : 'Justificar') + '</button>' : '')) });
      const rj = JJ.resumen(r.controles.map(f => ({ control: jc(f), difiere: !!jdif(f) })), est.just);
      $('cc-estado').innerHTML += (rj.difieren ? '<div class="alertas"><div class="est ' + (rj.pendientes.length ? 'mal' : 'ok') + '">' + (rj.pendientes.length ? rj.pendientes.length + ' diferencia(s) sin justificar' : 'Todas las diferencias están justificadas') + (rj.justificadas ? ' · ' + rj.justificadas + ' justificada(s)' : '') + '.</div></div>' : '');
      // puente: efectivo costo OC (informe) → efectivo pagado, por grupo y concepto según el catálogo
      const pu = K.puente(est.filas, catalogo, grupoDe, null), ETQ = { mens: 'Mensualizados', ope: 'Operarios', nqn: 'Neuquén', '': 'Sin grupo' };
      const filasP = r.grupos.map(g => { const p = pu.get(g.clave) || { oc: 0, benef: 0, bono: 0, adel: 0, lineas: 0, otros: 0, total: 0 }; return { grupo: ETQ[g.clave] || g.etiqueta, ocInf: g.oc, ...p, pagado: g.efectivoTango, dif: Math.round((p.total - g.efectivoTango) * 100) / 100 }; });
      const tot = filasP.reduce((s, f) => { for (const k of ['ocInf', 'oc', 'benef', 'bono', 'adel', 'lineas', 'otros', 'total', 'pagado']) s[k] = (s[k] || 0) + f[k]; return s; }, {});
      const colP = (k, t, m) => ({ k, titulo: t, tipo: 'n', min: m || 96, fijo: true, texto: f => ars(f[k]), valor: f => f[k] || 0 });
      est.gridP = Tabla.crear({ el: $('cc-puente'), id: 'conciliacion-puente-v1', esc, compacta: true, vacio: 'Sin datos.', columnas: [{ k: 'grupo', titulo: 'Grupo', tipo: 'txt', cls: 'izq', sticky: true, fijo: true, min: 110, texto: f => f.grupo },
        colP('ocInf', 'Costo OC\n(informe)'), colP('oc', 'Costo OC\n(conceptos)'), colP('benef', 'Beneficios\ncuenta RRHH'), colP('bono', 'Bono\nproyecto'), colP('adel', 'Adelantos\nde copar'), colP('lineas', 'Gratif. y\nlíneas'), colP('otros', 'Otros'), colP('total', 'Efectivo\npagado'), colP('dif', 'Dif. con\nTango', 84)],
        pie: rows => ['TOTAL'].concat(['ocInf', 'oc', 'benef', 'bono', 'adel', 'lineas', 'otros', 'total', 'dif'].map(k => ars(tot[k] == null ? rows.reduce((s, f) => s + (f[k] || 0), 0) : tot[k]))) });
      est.gridP.render(filasP);
      // panel con casillas: del Cuesta total al Costo Excel (por grupo o todos)
      if (root.RRHHPuenteCosto) { const gsel = $('cc-pc-grupo').value, lista = est.inf.filas.filter(f => !gsel || grupoDe(f.legajo) === gsel); if (est.pc) est.pc.actualizar(lista); else est.pc = root.RRHHPuenteCosto.pintar($('cc-pc'), { Tabla, esc, ars, id: 'conciliacion-puente-costo-v1', filas: lista }); }
      est.gridC = Tabla.crear({ el: $('cc-ctl'), id: 'conciliacion-ctl-v2', columnas: colsC, esc, compacta: true, vacio: 'Sin controles.' });
      est.gridC.render(r.controles);
      // F.931 contra el recibo (mismas líneas que la solapa anterior)
      if (!est.f931) { $('cc-f931').innerHTML = '<div class="empty">Este mes no tiene F.931 cargado. Cargalo en la solapa «F.931 y novedades».</div>'; est.gridF = null; return; }
      const v = est.f931, f931 = { remuneracion_1: Number(v.rem1), remuneracion_2: v.rem2 == null ? NaN : Number(v.rem2), contrib_ss: Number(v.contrib_ss), contrib_os: Number(v.contrib_os), lrt: Number(v.lrt), scvo: Number(v.scvo), aportes_ss: Number(v.aportes_ss), aportes_os: Number(v.aportes_os), empleados: v.empleados };
      const c = Calc.controlF931(est.filas, catalogo, f931, { tolerancia: tol() });
      const lin = c.lineas.map(l => ({ etiqueta: l.etiqueta + (l.contra ? ' (contra ' + l.contra + ')' : '') + (l.informativo ? ' · informativa' : ''), a: l.liquidacion, b: l.f931, dif: Number.isFinite(l.f931) ? l.diferencia : null, ok: Number.isFinite(l.f931) && l.ok, informativo: l.informativo }));
      const colsF = [{ k: 'etiqueta', titulo: 'Concepto', tipo: 'txt', cls: 'izq', fijo: true, min: 330, texto: f => f.etiqueta }, colN('a', 'Liquidado', 110, f => f.a), colN('b', 'F.931', 110, f => f.b), colN('dif', 'Diferencia', 100, f => f.dif),
        { k: 'ok', titulo: 'Estado', tipo: 'txt', cls: 'izq', fijo: true, min: 84, texto: f => (f.ok ? 'Coincide' : f.informativo ? 'Diferencia' : 'Difiere'), html: f => (f.ok ? '<span class="est ok">✓ coincide</span>' : f.informativo ? '<span class="est">diferencia</span>' : '<span class="est mal">✗ difiere</span>') }];
      est.gridF = Tabla.crear({ el: $('cc-f931'), id: 'conciliacion-f931-v1', columnas: colsF, esc, compacta: true, vacio: 'Sin datos.' });
      est.gridF.render(lin);
      if (c.sinCatalogar.length) $('cc-f931').insertAdjacentHTML('afterbegin', '<div class="alertas"><div class="est mal">Conceptos 4H sin catalogar: ' + esc(c.sinCatalogar.join(', ')) + '.</div></div>');
    }
    function exportar() {
      if (!est.res) return;
      const r = est.res, aoa = [['Grupo', 'Personas', 'Recibo 4H (costo)', 'Efectivo costo OC', 'Aguinaldo y bajas', 'Bono proyecto', 'Cuesta total', 'Efectivo Tango', 'Efectivo app', 'Efectivo histórico']];
      for (const g of r.grupos.concat([r.total])) aoa.push([g.etiqueta, g.personas, g.costo4H, g.oc, g.lineas, g.bono, g.cuesta, g.efectivoTango, g.efApp == null ? '' : g.efApp, g.efHist == null ? '' : g.efHist]);
      aoa.push([], ['Control', 'Uno', 'Otro', 'Diferencia', 'Estado']);
      for (const c of r.controles) aoa.push([c.etiqueta, c.a, c.b, c.dif, c.ok ? 'Coincide' : 'Difiere']);
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Conciliación'); XLSX.writeFile(wb, 'conciliacion_' + est.periodo + '.xlsx');
    }
    $('cc-periodo').addEventListener('change', ev => { est.periodo = ev.target.value; cargar(); });
    $('cc-tol').addEventListener('change', () => { if (est.filas) pintar(); });
    $('cc-xlsx').addEventListener('click', exportar);
    $('cc-pc-grupo').addEventListener('change', () => { if (est.filas) pintar(); });
    await cargar();
  }

  /** Controles con dos solapas: «F.931 y novedades» (lo de siempre) y «Conciliación del mes». */
  function conSolapas(ctx, montarControles) {
    const { $main } = ctx;
    $main.innerHTML = '<div class="barra" id="cn-tabs" style="margin-bottom:8px"><button type="button" class="btn" data-cn="f931">F.931 y novedades</button><button type="button" class="btn sec" data-cn="conc">Conciliación del mes</button></div><div id="cn-cuerpo"></div>';
    const abrir = t => {
      document.querySelectorAll('[data-cn]').forEach(b => b.classList.toggle('sec', b.dataset.cn !== t));
      const viejo = document.getElementById('cn-cuerpo'), nuevo = document.createElement('div'); nuevo.id = 'cn-cuerpo'; viejo.replaceWith(nuevo);
      const c = { ...ctx, $main: nuevo };
      if (t === 'conc') { if (ctx.titulo) ctx.titulo('Controles', 'Conciliación del mes: el costo cierra entre el recibo (F.931) y el efectivo de cada grupo'); montar(c); }
      else montarControles(c);
    };
    document.getElementById('cn-tabs').addEventListener('click', ev => { const b = ev.target.closest('[data-cn]'); if (b) abrir(b.dataset.cn); });
    abrir('f931');
  }
  root.RRHHVistaConciliacion = { montar, conSolapas };
})(typeof window !== 'undefined' ? window : this);
