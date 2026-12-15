/* ==========================================================================
   RRHH · pantalla «Costo por concepto»: lo liquidado agrupado por familias de concepto, mes a mes (sueldos trabajados, licencias pagadas, SAC…).
   Se monta con RRHHVistaCostoConcepto.montar({ sb, $main, esc, PERM, XLSX, Concepto, Ingresos, Tabla, titulo }). Solo lee, salvo la asignación de familia
   de cada concepto (rrhh_concepto_familia, Editar en «costos»). Ver: «costos» y «liquidación». La lógica está en js/rrhh-costo-concepto.js.
   ========================================================================== */
(function (root) {
  'use strict';
  const N0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const corto = p => { const m = /^(\d{4})-(\d{2})$/.exec(p || ''); return m ? MESES[+m[2] - 1] + '-' + m[1].slice(2) : (p || ''); };
  const largo = p => { const m = /^(\d{4})-(\d{2})$/.exec(p || ''); return m ? ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][+m[2] - 1] + ' ' + m[1] : (p || ''); };
  const num = n => (n == null || Number.isNaN(n) ? '—' : N0.format(n));
  const nombreCorto = n => { const m = /^([^,]+),\s*(\S+)/.exec(n || ''); return m ? m[1].trim() + ', ' + (m[2].length > 3 ? m[2].slice(0, 3) + '.' : m[2]) : (n || ''); };
  const ORDEN = { rrhh_conceptos: ['nro_concepto', 'empresa'], rrhh_empleados: ['legajo'], rrhh_bonos: ['num_bono'], rrhh_bonos_persona: ['num_bono', 'legajo'], rrhh_bonos_mes: ['num_bono', 'mes'],
    rrhh_efectivo_hist: ['periodo', 'legajo', 'grupo'], rrhh_concepto_familia: ['empresa', 'nro_concepto'] };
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

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Concepto: CC, Ingresos, Tabla, titulo } = ctx;
    titulo('Costo por concepto', 'Lo liquidado agrupado por familias de concepto, mes a mes');
    if (!PERM.ver.has('costos') || !PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver el costo por concepto hace falta permiso de <b>Ver</b> en «Costos» y en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('costos');
    $main.innerHTML = '<div class="empty">Cargando…</div>';
    let periodos, catalogo, empleados, overrides = new Map(), hayTablaFam = true, extras = { efectivo: new Map(), bonos: new Map() };
    try {
      const rp = await sb.from('rrhh_periodos').select('periodo').order('periodo', { ascending: true });
      if (rp.error) throw new Error('períodos: ' + rp.error.message);
      periodos = (rp.data || []).map(x => x.periodo).sort();
      catalogo = await traerTodo(sb, 'rrhh_conceptos', '*');
      try { empleados = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,grupo,tipo_pago'); } catch (e) { empleados = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre'); }
      try { overrides = new Map((await traerTodo(sb, 'rrhh_concepto_familia', 'nro_concepto,empresa,familia')).map(x => [x.empresa + '|' + x.nro_concepto, x.familia])); } catch (e) { hayTablaFam = false; }
      try { const fe = await traerTodo(sb, 'rrhh_efectivo_hist', 'periodo,legajo,grupo,importe'); extras.efectivo = Ingresos.efectivoPorMes(fe);
        extras.efectivoDet = new Map(); for (const r of fe) { if (!extras.efectivoDet.has(r.periodo)) extras.efectivoDet.set(r.periodo, []); extras.efectivoDet.get(r.periodo).push({ legajo: Number(r.legajo), grupo: r.grupo, centavos: Math.round((Number(r.importe) || 0) * 100) }); }
      } catch (e) { /* sin rrhh_22 */ }
      try {
        const [b, pb, bm] = await Promise.all([traerTodo(sb, 'rrhh_bonos', '*'), traerTodo(sb, 'rrhh_bonos_persona', 'num_bono,legajo,importe,concepto').catch(() => traerTodo(sb, 'rrhh_bonos_persona', 'num_bono,legajo,importe')), traerTodo(sb, 'rrhh_bonos_mes', 'num_bono,mes,monto').catch(() => [])]);
        for (const [mes, m] of Ingresos.bonosPorMesYTipo(b, pb, bm)) { extras.bonos.set(mes, new Map([...m].map(([l, x]) => [l, x.bonoMontaje + x.bonoPosventa + x.bonoOtro + x.bonoProduccion]))); (extras.bonosFuera = extras.bonosFuera || new Map()).set(mes, new Map([...m].map(([l, x]) => [l, x.fuera.bonoMontaje + x.fuera.bonoPosventa + x.fuera.bonoOtro + x.fuera.bonoProduccion]).filter(([, v]) => v))); }
        // Detalle para llevar cada bono al renglón de su concepto de Tango: el concepto cargado en la persona o, si falta, el del tipo de bono y el grupo de la persona.
        const bonoDe = new Map(b.map(x => [Number(x.num_bono), x])), conc = new Map(pb.map(x => [x.num_bono + '|' + x.legajo, x.concepto])), fuera = Ingresos.fueraDeTango(b);
        const grupoDe = new Map(empleados.map(e => [Number(e.legajo), e.grupo || (e.tipo_pago === 'jornalizado' ? 'operario' : e.tipo_pago === 'mensualizado' ? 'administrativo' : '')]));
        extras.bonosDet = new Map();
        for (const r of Ingresos.repartirPorMes(b, pb, bm)) { if (!r.mes) continue; if (!extras.bonosDet.has(r.mes)) extras.bonosDet.set(r.mes, []);
          extras.bonosDet.get(r.mes).push({ legajo: r.legajo, centavos: Math.round(r.importe * 100), concepto: conc.get(r.num_bono + '|' + r.legajo), tipo: (bonoDe.get(r.num_bono) || {}).tipo, grupo: grupoDe.get(r.legajo), fuera: fuera.has(r.num_bono) }); }
      } catch (e) { /* sin histórico de bonos */ }
    } catch (e) { $main.innerHTML = '<div class="empty">No pude cargar los datos: ' + esc(e.message) + '</div>'; return; }
    if (!periodos.length) { $main.innerHTML = '<div class="empty">Todavía no hay meses importados. Importá los informes del mes en «Importar de Tango».</div>'; return; }

    const nombre = new Map(empleados.map(e => [e.legajo, e.nombre]));
    const opts = periodos.map(p => '<option value="' + esc(p) + '">' + esc(largo(p)) + '</option>').join('');
    const est = { desde: periodos[0], hasta: periodos[periodos.length - 1], vista: 'familia', ok: null, filas: {}, res: null, grid: null, cols: [], abiertas: new Set(), abierto: null };
    $main.innerHTML = `
      <div class="barra">
        <label>Desde<select id="cc-desde">${opts}</select></label>
        <label>Hasta<select id="cc-hasta">${opts}</select></label>
        <span class="sp"></span><button class="btn" id="cc-export" type="button">Exportar a Excel</button>
      </div>
      <div class="barra" id="cc-tabs"></div>
      <fieldset class="bonos-sel" id="cc-fams"><legend>Familias que se suman</legend></fieldset>
      <div id="cc-alertas"></div><div id="cc-tabla"><div class="empty">Cargando…</div></div><p class="nota" id="cc-nota"></p>
      <div id="cc-panel"></div><style id="cc-css"></style>`;
    const $ = id => document.getElementById(id);
    $('cc-desde').value = est.desde; $('cc-hasta').value = est.hasta;
    const lista = () => periodos.filter(p => p >= est.desde && p <= est.hasta);

    async function cargar() {
      const ps = lista();
      try {
        for (const p of ps) if (!est.filas[p]) { $('cc-tabla').innerHTML = '<div class="empty">Cargando ' + esc(largo(p)) + '…</div>'; est.filas[p] = await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,empresa,tipo_liquidacion,nro_concepto,importe', p); }
      } catch (e) { $('cc-tabla').innerHTML = '<div class="empty">No pude cargar los meses: ' + esc(e.message) + '</div>'; return; }
      recalcular();
    }
    function recalcular() {
      const ps = lista(), fm = Object.fromEntries(ps.map(p => [p, est.filas[p] || []]));
      est.res = CC.construir(fm, catalogo, overrides, extras);
      if (!est.ok) est.ok = new Set(est.res.familias.filter(f => f !== CC.F.BENEF && f !== CC.F.ADEL));          // por defecto como «Costo por mes»: sin los beneficios de la cuenta RRHH ni los adelantos y descuentos
      pintarFamilias(); pintarTabs(); pintarAlertas(); pintar();
    }
    function pintarFamilias() {
      $('cc-fams').innerHTML = '<legend>Familias que se suman</legend><button type="button" class="btn-mini" data-todas="1">Todas</button> <button type="button" class="btn-mini" data-todas="0">Ninguna</button> ' + est.res.familias.map(f => '<label><input type="checkbox" data-fam="' + esc(f) + '"' + (est.ok.has(f) ? ' checked' : '') + '> ' + esc(f) + '</label>').join('');
    }
    function pintarTabs() {
      $('cc-tabs').innerHTML = [['familia', 'Por familia'], ['concepto', 'Por concepto'], ['persona', 'Por persona']].map(([k, t]) => '<button type="button" class="btn' + (est.vista === k ? '' : ' sec') + '" data-v="' + k + '">' + esc(t) + '</button>').join('');
    }
    function pintarAlertas() {
      const m = [], a = est.res.avisos;
      if (a.sinClasificar.size) m.push(['mal', 'Conceptos sin clasificar (no están en el catálogo o no tienen tratamiento): ' + [...a.sinClasificar].map(([k, d]) => k.split('|')[1] + ' ' + d).join(', ') + '. Asignales una familia en «Por concepto».']);
      if (a.efectivoHistorico.length) m.push(['av', 'Meses sin liquidación OC en Tango: el efectivo sale de las hojas Admin, Ope y Gcia y se muestra en el concepto de Tango de cada grupo (administrativos 55000, operarios 55010, Neuquén 55011, socios 55303); es una deducción, las hojas no traen el detalle (' + a.efectivoHistorico.map(x => largo(x.mes) + ' ' + num(x.monto)).join(', ') + ').']);
      if (a.bonosHistorico.length) m.push(['av', 'Meses en que se sumaron bonos del histórico (la liquidación no los trae, o se pagaron fuera de Tango), por el mes contable, en el concepto de Tango de cada persona (' + a.bonosHistorico.map(x => largo(x.mes) + ' ' + num(x.monto)).join(', ') + ').' + (a.bonosSinConcepto ? ' Quedaron ' + num(a.bonosSinConcepto) + ' sin concepto de Tango (bonos de producción o sin tipo, o personas sin grupo): cargales el concepto en Bonos → Por persona.' : '')]);
      if (!hayTablaFam) m.push(['av', 'Todavía no se puede cambiar la familia de un concepto: falta correr rrhh_23_concepto_familia.sql.']);
      $('cc-alertas').innerHTML = m.length ? '<div class="alertas">' + m.map(([k, t]) => '<div class="est ' + k + '">' + esc(t) + '</div>').join('') + '</div>' : '';
    }
    const mesCols = () => lista().map(p => ({ k: 'm' + p, titulo: corto(p), tipo: 'n', min: 78, valor: f => f.meses[p] || 0, texto: f => (f.meses[p] ? num(f.meses[p]) : '—') }));
    const sumaMes = (rows, p) => rows.reduce((s, f) => s + Math.round((f.meses[p] || 0) * 100), 0) / 100;

    function pintar() {
      const ps = lista(), ok = est.ok;
      if (est.vista === 'familia') {
        const orden = new Map(est.res.familias.map((f, i) => [f, i])), filas = CC.agrupar(est.res, 'concepto', ok);
        const nombreFam = f => '<span data-gfam="' + esc(f) + '" style="cursor:pointer;font-weight:700" title="Tocá para abrir o cerrar el detalle">' + (est.abiertas.has(f) ? '▾ ' : '▸ ') + esc(f) + '</span>';
        est.cols = [{ k: 'etiqueta', titulo: 'Familia / concepto', sticky: true, cls: 'izq', min: 230, texto: f => f.familia + ' · ' + (f.empresa === '4H_OC' ? 'OC ' : '') + f.nro + ' ' + f.descripcion, valor: f => f.familia + ' ' + f.descripcion,
            html: f => '<span title="' + esc(f.descripcion) + '" style="padding-left:14px">' + (f.empresa === '4H_OC' ? 'OC ' : '') + esc(f.nro) + ' · ' + esc(f.descripcion) + '</span>' },
          ...mesCols(), { k: 'total', titulo: 'Total', tipo: 'n', min: 92, valor: f => f.total, texto: f => num(f.total) }];
        const sumC = (rows, p) => Math.round(rows.reduce((t, f) => t + Math.round((f.meses[p] || 0) * 100), 0)) / 100;
        est.grid = Tabla.crear({ el: $('cc-tabla'), id: 'costo-concepto-familia-v2', compacta: true, columnas: est.cols, esc,
          filaAttrs: f => 'data-fam="' + esc(f.familia) + '" data-k="' + esc(f.clave) + '" data-t="' + esc(f.familia + ' · ' + (f.empresa === '4H_OC' ? 'OC ' : '') + f.nro + ' ' + f.descripcion) + '" style="cursor:pointer"',
          agrupar: { clave: f => f.familia, orden: (x, y) => orden.get(x) - orden.get(y), fila: (fam, rows) => [nombreFam(fam) + ' <span class="nota" style="margin:0">(' + rows.length + ')</span>', ...ps.map(p => '<b>' + num(sumC(rows, p)) + '</b>'), '<b>' + num(rows.reduce((t, f) => t + Math.round(f.total * 100), 0) / 100) + '</b>'] },
          pie: rows => ['TOTAL', ...ps.map(p => num(sumC(rows, p))), num(rows.reduce((t, f) => t + Math.round(f.total * 100), 0) / 100)] });
        est.grid.render(filas, { agrupar: true });
        aplicarCss();
        $('cc-nota').innerHTML = 'Cada fila gris es una familia, con su total por mes. <b>Tocá una familia para abrir sus conceptos</b> (por ejemplo «Licencias pagadas»), y <b>tocá un concepto para ver las personas</b> abajo. Con los filtros de cada columna (▾) y las casillas de arriba podés mirar lo que quieras. El total suma solo las familias tildadas; «Costo por mes» da el mismo total con todas tildadas menos «Beneficios (cuenta RRHH)» y «Adelantos y descuentos»; con esas dos tildadas también, el total es el del «Costo Excel».'
          + ' <button type="button" class="btn-mini" data-abrir="1">Abrir todas</button> <button type="button" class="btn-mini" data-abrir="0">Cerrar todas</button>';
      } else if (est.vista === 'concepto') {
        const filas = CC.agrupar(est.res, 'concepto', ok).map(f => ({ ...f, defecto: f.claveConcepto.startsWith('hist|') ? null : porDefecto(f.empresa, f.nro) }))
          .sort((a, b) => est.res.familias.indexOf(a.familia) - est.res.familias.indexOf(b.familia) || (Number(a.nro) || 0) - (Number(b.nro) || 0));
        const opcion = f => '<option value="' + esc(f) + '">' + esc(f) + '</option>';
        est.cols = [
          { k: 'familia', titulo: 'Familia', cls: 'izq', min: 180, fijo: true, texto: f => f.familia, valor: f => f.familia,
            html: f => (puedeEditar && hayTablaFam && f.defecto ? '<select data-cf="' + esc(f.empresa + '|' + f.nro) + '" style="width:100%;box-sizing:border-box">' + [...new Set([...CC.FAMILIAS, ...est.res.familias])].map(x => '<option value="' + esc(x) + '"' + (x === f.familia ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '<option value="__nueva">Otra familia…</option>' + (overrides.has(f.empresa + '|' + f.nro) ? '<option value="__defecto">(volver a la de por defecto: ' + esc(f.defecto) + ')</option>' : '') + '</select>' : esc(f.familia)) },
          { k: 'nro', titulo: 'Nº', cls: 'izq', min: 56, fijo: true, sticky: true, texto: f => (f.empresa === '4H_OC' ? 'OC ' : '') + f.nro, valor: f => f.nro },
          { k: 'descripcion', titulo: 'Concepto', cls: 'izq', min: 200, texto: f => f.descripcion, valor: f => f.descripcion },
          ...mesCols(), { k: 'total', titulo: 'Total', tipo: 'n', min: 92, valor: f => f.total, texto: f => num(f.total) }];
        est.grid = Tabla.crear({ el: $('cc-tabla'), id: 'costo-concepto-concepto-v1', compacta: true, columnas: est.cols, esc,
          pie: rows => ['', '', 'TOTAL · ' + rows.length + ' conceptos', ...ps.map(p => num(sumaMes(rows, p))), num(rows.reduce((s, f) => s + Math.round(f.total * 100), 0) / 100)] });
        est.grid.render(filas);
        $('cc-nota').textContent = 'Cada fila es un concepto liquidado. Cambiá su familia con el desplegable (' + (puedeEditar && hayTablaFam ? 'se guarda y se aplica a todos los meses, también a los ya cargados' : 'solo lectura') + '). Las filas «hist» son el efectivo sin detalle y los bonos del histórico.';
      } else {
        const fams = est.res.familias.filter(f => ok.has(f));
        const filas = CC.agrupar(est.res, 'persona', ok).map(f => ({ ...f, persona: nombre.get(f.legajo) || '(sin padrón)' })).sort((a, b) => a.persona.localeCompare(b.persona, 'es') || a.legajo - b.legajo);
        est.cols = [
          { k: 'legajo', titulo: 'Legajo', tipo: 'n', cls: 'izq', sticky: true, min: 58, fijo: true, texto: f => String(f.legajo), valor: f => f.legajo },
          { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 120, fijo: true, texto: f => nombreCorto(f.persona), valor: f => f.persona, html: f => '<span title="' + esc(f.persona) + '">' + esc(nombreCorto(f.persona)) + '</span>' },
          ...fams.map(fm => ({ k: 'f' + fm, titulo: fm.replace(/ \(.*/, '').replace(/ /, '\n'), tipo: 'n', min: 84, valor: f => f.famsPesos[fm] || 0, texto: f => (f.famsPesos[fm] ? num(f.famsPesos[fm]) : '—') })),
          { k: 'total', titulo: 'Total', tipo: 'n', min: 92, valor: f => f.total, texto: f => num(f.total) }];
        est.grid = Tabla.crear({ el: $('cc-tabla'), id: 'costo-concepto-persona-v1', compacta: true, columnas: est.cols, esc,
          pie: rows => ['', 'TOTAL · ' + rows.length + ' personas', ...fams.map(fm => num(rows.reduce((s, f) => s + Math.round((f.famsPesos[fm] || 0) * 100), 0) / 100)), num(rows.reduce((s, f) => s + Math.round(f.total * 100), 0) / 100)] });
        est.grid.render(filas);
        $('cc-nota').textContent = 'Una fila por persona, con cada familia sumada en el período elegido (de ' + largo(est.desde) + ' a ' + largo(est.hasta) + '). Cambiá el período arriba o las familias que se suman.';
      }
    }
    /** Oculta los conceptos de las familias cerradas (con CSS, así sobrevive a ordenar o filtrar la tabla). */
    function aplicarCss() {
      const cerradas = est.res.familias.filter(f => !est.abiertas.has(f));
      $('cc-css').textContent = cerradas.map(f => '#cc-tabla tr[data-fam="' + String(f).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"]{display:none}').join('');
    }
    /** Personas de un concepto (o de una familia entera), mes a mes. */
    function panelPersonas(clave, titulo) {
      const filas = CC.agrupar({ datos: est.res.datos.filter(d => (clave.startsWith('fam:') ? d.familia === clave.slice(4) : d.clave + '|' + d.familia === clave)) }, 'persona', null)
        .map(f => ({ ...f, persona: nombre.get(f.legajo) || '(sin padrón)' })).sort((a, b) => b.total - a.total);
      $('cc-panel').innerHTML = '<div class="card" style="margin-top:12px"><div class="card-h"><h3>' + esc(titulo) + ' · por persona</h3><button type="button" class="btn-mini" data-cerrarpanel="1">Cerrar</button></div><div class="card-b" id="cc-panel-tabla"></div></div>';
      const ps = lista(), cols = [
        { k: 'legajo', titulo: 'Legajo', tipo: 'n', cls: 'izq', sticky: true, min: 58, fijo: true, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 120, fijo: true, texto: f => nombreCorto(f.persona), valor: f => f.persona, html: f => '<span title="' + esc(f.persona) + '">' + esc(nombreCorto(f.persona)) + '</span>' },
        ...mesCols(), { k: 'total', titulo: 'Total', tipo: 'n', min: 92, valor: f => f.total, texto: f => num(f.total) }];
      const g = Tabla.crear({ el: $('cc-panel-tabla'), id: 'costo-concepto-panel-v1', compacta: true, columnas: cols, esc,
        pie: rows => ['', 'TOTAL · ' + rows.length + ' personas', ...ps.map(p => num(sumaMes(rows, p))), num(rows.reduce((t, f) => t + Math.round(f.total * 100), 0) / 100)] });
      g.render(filas);
      $('cc-panel').scrollIntoView && $('cc-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    function porDefecto(empresa, nro) {
      const c = catalogo.find(x => x.empresa === empresa && String(x.nro_concepto) === String(nro));
      return CC.familiaDe({ empresa, nro_concepto: nro }, c, null) || CC.F.SIN;
    }

    $('cc-desde').addEventListener('change', e => { est.desde = e.target.value; if (est.desde > est.hasta) { est.hasta = est.desde; $('cc-hasta').value = est.hasta; } est.ok = null; cargar(); });
    $('cc-hasta').addEventListener('change', e => { est.hasta = e.target.value; if (est.hasta < est.desde) { est.desde = est.hasta; $('cc-desde').value = est.desde; } est.ok = null; cargar(); });
    $('cc-tabs').addEventListener('click', e => { const b = e.target.closest('button[data-v]'); if (!b) return; est.vista = b.dataset.v; pintarTabs(); pintar(); });
    $('cc-fams').addEventListener('click', e => { const b = e.target.closest('button[data-todas]'); if (!b) return; est.ok = b.dataset.todas === '1' ? new Set(est.res.familias) : new Set(); pintarFamilias(); pintar(); });
    $('cc-nota').addEventListener('click', e => { const b = e.target.closest('button[data-abrir]'); if (!b) return; est.abiertas = b.dataset.abrir === '1' ? new Set(est.res.familias) : new Set(); pintar(); });
    $('cc-panel').addEventListener('click', e => { if (e.target.closest('button[data-cerrarpanel]')) $('cc-panel').innerHTML = ''; });
    $('cc-tabla').addEventListener('click', e => {
      if (est.vista !== 'familia' || e.target.closest('select,button,input,.th-t,.th-f')) return;
      const gr = e.target.closest('tr.grupo'), g = gr && gr.querySelector('[data-gfam]'), fam = g && g.dataset.gfam;
      if (fam) { if (est.abiertas.has(fam)) est.abiertas.delete(fam); else est.abiertas.add(fam); pintar(); return; }
      const tr = e.target.closest('tr[data-k]'); if (tr) panelPersonas(tr.dataset.k, tr.dataset.t);
    });
    $('cc-fams').addEventListener('change', e => { const f = e.target.dataset && e.target.dataset.fam; if (f == null) return; if (e.target.checked) est.ok.add(f); else est.ok.delete(f); pintar(); });
    $('cc-tabla').addEventListener('change', async e => {
      const sel = e.target.closest('select[data-cf]'); if (!sel || !puedeEditar) return;
      const [empresa, nro] = sel.dataset.cf.split('|'); let v = sel.value;
      if (v === '__nueva') { v = (prompt('Nombre de la nueva familia (hasta 60 caracteres):') || '').trim(); if (!v) { recalcular(); return; } }
      setTimeout(async () => {
        const r = v === '__defecto' ? await sb.from('rrhh_concepto_familia').delete().eq('nro_concepto', nro).eq('empresa', empresa)
          : await sb.from('rrhh_concepto_familia').upsert({ nro_concepto: nro, empresa, familia: v }, { onConflict: 'nro_concepto,empresa' });
        if (r.error) { $('cc-alertas').innerHTML = '<div class="est mal">No pude guardar la familia: ' + esc(r.error.message) + '</div>'; recalcular(); return; }
        if (v === '__defecto') overrides.delete(empresa + '|' + nro); else { overrides.set(empresa + '|' + nro, v); est.ok.add(v); }
        recalcular();
      }, 0);
    });
    $('cc-export').addEventListener('click', () => {
      if (!est.grid) return; const fl = est.grid.filtradas();
      const aoa = [est.cols.map(c => String(c.titulo).replace(/\n/g, ' ')), ...fl.map(f => est.cols.map(c => { const v = c.texto ? c.texto(f) : f[c.k]; return v == null ? '' : v; }))];
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Costo por concepto'); XLSX.writeFile(wb, 'costo_por_concepto_' + est.vista + '.xlsx');
    });
    cargar();
  }
  root.RRHHVistaCostoConcepto = { montar };
})(typeof self !== 'undefined' ? self : this);
