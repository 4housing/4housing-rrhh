/* ==========================================================================
   RRHH · pantalla «Costo por empleado» — Vista 1: Mes (el detalle del Excel de control, mes por mes).
   Se monta con RRHHVistaCostos.montar({ sb, $main, esc, PERM, XLSX, Informe, titulo }).
   Solo lee. Los importes de sueldos se muestran únicamente a quien tiene Ver en «costos» y en «liquidación»;
   igual la base lo hace cumplir con RLS. Nada de esto se guarda ni se envía a ningún lado: «Exportar a Excel»
   arma el archivo en el navegador.
   ========================================================================== */
(function (root) {
  'use strict';

  const N0 = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
  const N2 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const P1 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const bad = n => n == null || Number.isNaN(n);
  const num = (n, dec) => (bad(n) ? '—' : (dec ? N2 : N0).format(n));
  const pct = n => (bad(n) ? '—' : P1.format(n * 100) + '%');
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const nombreMes = p => { const m = /^(\d{4})-(\d{2})$/.exec(p || ''); return m ? MESES[+m[2] - 1] + ' ' + m[1] : (p || ''); };

  const TRATA = { costo: 'Costo', excluir: 'Excluido (adelanto)', directo_proyecto: 'Bono de proyecto', cuenta_rrhh: 'Cuenta RRHH', retencion: 'Retención' };
  const TIPOS = { trabajada: 'Trabajadas', extra50: 'Extras 50%', vacaciones: 'Vacaciones', feriado: 'Feriado', enfermedad: 'Enfermedad',
                  art: 'ART', justificada: 'Justificadas', otra: 'Otras' };

  // Columnas de la tabla: [clave, título, grupo, formato]
  const COLS = [
    ['legajo', 'Leg.', '', 'txt'], ['nombre', 'Persona', '', 'txt'], ['departamento', 'Depto.', '', 'txt'],
    ['neto4H', 'Neto', '4H · recibo', 'n'], ['cargas', 'Cargas', '4H · recibo', 'n'], ['costo4H', 'Costo\n4H', '4H · recibo', 'n'],
    ['oc', 'OC\n(costo)', '4H OC', 'n'],
    ['aguinaldo', 'Agui-\nnaldo', 'Líneas propias', 'n'], ['bajas', 'Bajas', 'Líneas propias', 'n'],
    ['bono', 'Bono\nproy.', 'Bono', 'n'],
    ['cuestaSinBono', 'Cuesta\nsin bono', 'Cuánto cuesta', 'n'], ['cuestaTotal', 'Cuesta\ntotal', 'Cuánto cuesta', 'n'],
    ['cobra', 'Cobra\nbolsillo', 'Cuánto cobra', 'n'],
    ['costoExcel', 'Costo\nExcel', 'Como el Excel', 'n'],
    ['pctCcssCosto', '% CCSS', 'Cargas', 'p'], ['pctCcssNeto', '% s/\nneto', 'Cargas', 'p'], ['pctCcssCobrado', '% s/\ncobrado', 'Cargas', 'p'],
    ['horasPagas', 'Hs\npagas', 'Horas', 'h'], ['valorHoraTrabajada', '$/hora\ntrab.', 'Horas', 'n'],
  ];
  const TIT_EXCEL = { legajo: 'Legajo', nombre: 'Empleado', departamento: 'Departamento' };           // en el Excel van los títulos completos
  const tituloExcel = c => TIT_EXCEL[c[0]] || String(c[1]).replace(/-\n/g, '').replace(/\n/g, ' ');
  // «Apellido, Car.» (apellido + 3 letras del nombre); el nombre completo queda en el cursor
  const corto = n => { const s = String(n || ''), i = s.indexOf(','); if (i < 0) return s; const nom = s.slice(i + 1).trim(); return s.slice(0, i) + ', ' + nom.slice(0, 3) + (nom.length > 3 ? '.' : ''); };
  // «GERENCIA COMPRAS Y LOGISTICA» → «Compras y logist.»; el nombre completo queda en el cursor
  const deptoCorto = d => { let t = String(d || '').replace(/^GERENCIA\s+/i, '').trim().toLowerCase(); if (!t) return ''; t = t.charAt(0).toUpperCase() + t.slice(1); return t.length > 15 ? t.slice(0, 14).trim() + '.' : t; };

  // Orden estable para paginar: no todas las tablas tienen columna «id» (rrhh_conceptos usa nro_concepto+empresa, rrhh_empleados usa legajo)
  const ORDEN = { rrhh_conceptos: ['nro_concepto', 'empresa'], rrhh_empleados: ['legajo'], rrhh_bonos: ['num_bono'], rrhh_bonos_persona: ['num_bono', 'legajo'], rrhh_bonos_mes: ['num_bono', 'mes'], rrhh_efectivo_hist: ['periodo', 'legajo', 'grupo'] };
  const ordenar = (q, tabla) => (ORDEN[tabla] || ['id']).reduce((x, c) => x.order(c), q);

  async function traerTodo(sb, tabla, columnas, periodo) {
    const out = [];
    for (let desde = 0; ; desde += 1000) {                       // la base entrega máx. 1000 filas por pedido
      let q = sb.from(tabla).select(columnas);
      if (periodo) q = q.eq('periodo', periodo);
      const { data, error } = await ordenar(q, tabla).range(desde, desde + 999);
      if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  }

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Informe, Tabla, titulo } = ctx;
    titulo('Costo por empleado', 'Cuánto cuesta cada persona a la empresa y cuánto cobra en el bolsillo, mes por mes');
    if (!PERM.ver.has('costos') || !PERM.ver.has('liquidacion')) {
      $main.innerHTML = '<div class="empty">Para ver el costo por empleado hace falta permiso de <b>Ver</b> en «Costos» y en «Liquidación». Pedíselo a dirección en el portal.</div>';
      return;
    }
    $main.innerHTML = '<div class="empty">Cargando…</div>';
    let periodos, catalogo, empleados, histMes = new Map(), efMes = new Map();   // bonos del histórico y efectivo histórico por mes (se suman cuando la liquidación de ese mes no los trae)
    try {
      const rp = await sb.from('rrhh_periodos').select('periodo,estado,oc_completo,novedades_completas').order('periodo', { ascending: false });
      if (rp.error) throw new Error('períodos: ' + rp.error.message);
      periodos = rp.data || [];
      catalogo = await traerTodo(sb, 'rrhh_conceptos', '*');
      empleados = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,departamento');
      try { const [b, pb, bm] = await Promise.all([traerTodo(sb, 'rrhh_bonos', 'num_bono,tipo,periodo_desde,periodo_hasta'), traerTodo(sb, 'rrhh_bonos_persona', 'num_bono,legajo,importe'), traerTodo(sb, 'rrhh_bonos_mes', 'num_bono,mes,monto').catch(() => [])]); if (root.RRHHIngresos) histMes = root.RRHHIngresos.bonosPorMesYTipo(b, pb, bm); } catch (e) { /* sin histórico de bonos */ }
      try { if (root.RRHHIngresos) efMes = root.RRHHIngresos.efectivoPorMes(await traerTodo(sb, 'rrhh_efectivo_hist', 'periodo,legajo,grupo,importe')); } catch (e) { /* sin rrhh_22 */ }
    } catch (e) { $main.innerHTML = '<div class="empty">No pude cargar los datos: ' + esc(e.message) + '</div>'; return; }
    if (!periodos.length) { $main.innerHTML = '<div class="empty">Todavía no hay meses importados. Importá los informes del mes en «Importar de Tango».</div>'; return; }

    const cache = {};
    const est = { periodo: periodos[0].periodo, depto: '', texto: '', informe: null, filas: null };

    $main.innerHTML = `
      <div class="barra">
        <label>Mes<select id="cs-periodo">${periodos.map(p => '<option value="' + esc(p.periodo) + '">' + esc(nombreMes(p.periodo)) + '</option>').join('')}</select></label>
        <label>Departamento<select id="cs-depto"><option value="">Todos</option></select></label>
        <label>Buscar<input type="search" id="cs-buscar" placeholder="Legajo o nombre" autocomplete="off"></label>
        <span class="sp"></span>
        ${PERM.editar.has('liquidacion') && root.RRHHCostoMensual ? '<button class="btn" id="cs-guardar" type="button" title="Recalcula el costo de cada legajo de este mes y lo guarda (hora estándar M.O.D. para el Master de costos)">Guardar costo del mes</button>' : ''}
        <button class="btn" id="cs-export" type="button">Exportar a Excel</button>
      </div>
      <div id="cs-alertas"></div>
      <div id="cs-tabla"><div class="empty">Cargando…</div></div>
      <div class="card" id="cs-puente-card" style="margin-top:10px"><div class="card-h"><h3>Del Cuesta total al Costo Excel</h3></div><div class="card-b" id="cs-puente"></div></div>
      <p class="nota">Los importes se muestran sin centavos; en el detalle de cada persona y en el Excel exportado van completos. «Cobra en el bolsillo» = neto del recibo + todo lo liquidado por OC (incluye bono y descuentos, p. ej. Combo Hogar). «Cuesta» no incluye el Combo Hogar (va a la cuenta de RRHH) y sí incluye Aguinaldo y Bajas, que se muestran aparte y no entran al valor hora. Podés ordenar con un clic en el título, filtrar con ▾ (varios valores a la vez) y ajustar el ancho arrastrando el borde de la columna.</p>
      <div id="cs-modal"></div>`;
    const $ = id => document.getElementById(id);
    $('cs-periodo').value = est.periodo;

    async function cargarPeriodo() {
      $('cs-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      if (!cache[est.periodo]) {
        try {
          let filas = (await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,empresa,tipo_liquidacion,nro_concepto,importe,cantidad', est.periodo));
          if (root.RRHHEfectivoApp && root.RRHHEfectivoApp.desdeApp(est.periodo)) filas = root.RRHHEfectivoApp.aplicar(filas, await root.RRHHEfectivoApp.traer(sb, est.periodo), est.periodo);   // desde diciembre 2026 el efectivo lo emite la app
          const Ing = root.RRHHIngresos, inf0 = Informe.construir({ filas, catalogo, empleados });
          const e0 = Ing ? Ing.conEfectivoHistorico(inf0, efMes.get(est.periodo)) : { informe: inf0, agregado: 0 };
          const b0 = Ing ? Ing.conBonosHistoricos(e0.informe, histMes.get(est.periodo)) : { informe: e0.informe, agregado: 0 };
          cache[est.periodo] = { filas, informe: b0.informe, ef: e0.agregado ? e0 : null, bo: b0.agregado ? b0 : null };
        } catch (e) { $('cs-tabla').innerHTML = '<div class="empty">No pude cargar el mes: ' + esc(e.message) + '</div>'; return; }
      }
      est.informe = cache[est.periodo].informe; est.filas = cache[est.periodo].filas; est.ef = cache[est.periodo].ef; est.bo = cache[est.periodo].bo;
      const dep = $('cs-depto');
      dep.innerHTML = '<option value="">Todos</option>' + est.informe.departamentos.map(d => '<option value="' + esc(d) + '">' + esc(d) + '</option>').join('');
      est.depto = ''; pintarAlertas(); pintarTabla();
    }

    function pintarAlertas() {
      const a = est.informe.alertas, p = periodos.find(x => x.periodo === est.periodo), msgs = [];
      if (a.sinCatalogar.length) msgs.push(['mal', 'Conceptos sin catalogar (frenan el cierre): ' + a.sinCatalogar.map(x => x.empresa + ':' + x.nro_concepto).join(', ') + '. Sus importes no están en el costo.']);
      if (a.sinTrata.length) msgs.push(['mal', 'Conceptos sin tratamiento definido (frenan el cierre): ' + a.sinTrata.map(x => x.empresa + ':' + x.nro_concepto).join(', ') + '. Sus importes no están en el costo.']);
      if (a.legajosSinPadron.length) msgs.push(['av', 'Legajos liquidados que no están en el padrón: ' + a.legajosSinPadron.join(', ') + '.']);
      if (est.ef) msgs.push(['av', 'Este mes no tiene liquidación OC en Tango: se sumó el efectivo de las hojas Admin, Ope y Gcia (' + num(est.ef.agregado) + ' a ' + est.ef.personas + ' personas' + ').' + (est.ef.sinFila ? ' ' + est.ef.sinFila + ' sin fila este mes quedan afuera.' : '') + ' En el detalle de cada persona no se ve ese efectivo.']);
      if (est.bo) msgs.push(['av', 'La liquidación de este mes no trae bonos de proyecto: se sumaron los del histórico, por el mes contable (' + num(est.bo.agregado) + ' a ' + est.bo.personas + ' personas' + (est.bo.sinFila ? '; ' + est.bo.sinFila + ' sin fila este mes quedan afuera' : '') + '). En el detalle de cada persona no se ven.']);
      if (p && p.oc_completo === false && !est.ef) msgs.push(['av', 'Este mes está marcado con la liquidación OC INCOMPLETA: el costo puede estar subestimado y no es comparable con meses completos.']);
      $('cs-alertas').innerHTML = msgs.length ? '<div class="alertas">' + msgs.map(([k, t]) => '<div class="est ' + k + '">' + esc(t) + '</div>').join('') + '</div>' : '';
    }

    function filtradas() {
      const t = est.texto.trim().toLowerCase();
      return est.informe.filas.filter(f => (!est.depto || f.departamento === est.depto)
        && (!t || String(f.legajo).includes(t) || (f.nombre || '').toLowerCase().includes(t)));
    }

    // Tabla estándar (ordenar, filtrar con selección múltiple, ajustar anchos): ver rrhh-tabla.js
    const columnas = COLS.map(([k, tit, grupo, tipo]) => {
      const c = { k, titulo: tit, grupo, tipo };
      c.fijo = true; c.min = 70;
      if (k === 'legajo') { c.sticky = true; c.cls = 'izq'; c.min = 46; }
      else if (k === 'nombre') { c.sticky = true; c.cls = 'izq'; c.min = 118; c.texto = f => (f.nombre == null ? '(sin padrón)' : corto(f.nombre)); c.html = f => '<span title="' + esc(f.nombre == null ? 'sin padrón' : f.nombre) + '">' + esc(f.nombre == null ? '(sin padrón)' : corto(f.nombre)) + '</span>'; c.valor = f => (f.nombre == null ? '(sin padrón)' : f.nombre); }
      else if (k === 'departamento') { c.cls = 'izq'; c.min = 96; c.texto = f => deptoCorto(f.departamento); c.html = f => '<span title="' + esc(f.departamento || '') + '">' + esc(deptoCorto(f.departamento)) + '</span>'; c.valor = f => f.departamento || ''; }
      else if (tipo === 'txt') c.cls = 'izq';
      else if (tipo === 'p') c.min = 58;
      else if (k === 'horasPagas') c.min = 56;
      if (tipo === 'p') c.texto = f => pct(f[k]);
      else if (tipo === 'n' || tipo === 'h') c.texto = f => num(f[k], false);
      return c;
    });
    const grid = Tabla.crear({
      el: $('cs-tabla'), id: 'costos-v2', compacta: true, columnas, esc, filaAttrs: f => 'data-legajo="' + f.legajo + '"',
      pie: rows => { const tot = Informe.totalizar(rows); return COLS.map(c => {
        if (c[0] === 'legajo') return '';
        if (c[0] === 'nombre') return 'TOTAL · ' + tot.personas + ' persona' + (tot.personas === 1 ? '' : 's');
        if (c[3] === 'txt') return '';
        const v = c[0] === 'valorHoraTrabajada' ? null : tot[c[0]];
        return c[3] === 'p' ? pct(v) : num(v, false); }); },
    });
    let puente = null;
    function pintarPuente(lista) {           // panel con casillas: de dónde viene la diferencia entre Cuesta total y Costo Excel (sobre lo filtrado)
      if (!root.RRHHPuenteCosto || !$('cs-puente')) return;
      if (puente) puente.actualizar(lista); else puente = root.RRHHPuenteCosto.pintar($('cs-puente'), { Tabla, esc, ars: n => num(n, false), id: 'costos-puente-v1', filas: lista });
    }
    function pintarTabla() { const l = filtradas(); grid.render(l); pintarPuente(l); }

    function abrirDetalle(legajo) {
      const f = est.informe.filas.find(x => x.legajo === legajo); if (!f) return;
      const d = Informe.detalle({ filas: est.filas, catalogo, legajo });
      const filaConc = l => '<tr><td class="izq">' + esc(l.nro) + '</td><td class="izq">' + esc(l.descripcion) + '</td><td class="izq">' + esc(l.grupo || '') + '</td>'
        + '<td class="izq">' + esc((l.trata ? (TRATA[l.trata] || l.trata) : 'PENDIENTE') + (l.linea ? ' · ' + (l.linea === 'bajas' ? 'Bajas' : 'Aguinaldo') : '')) + '</td><td class="' + (l.importe < 0 ? 'neg' : '') + '">' + num(l.importe, true) + '</td><td>' + (l.cantidad ? num(l.cantidad, true) : '') + '</td></tr>';
      const tabla = emp => { const ls = d.lineas.filter(l => l.empresa === emp); return ls.length
        ? '<h4>' + (emp === '4H' ? '4H · recibo' : '4H OC · fuera del recibo') + '</h4><div class="tblwrap chico"><table class="tbl"><thead><tr><th class="izq">N°</th><th class="izq">Concepto</th><th class="izq">Grupo</th><th class="izq">Tratamiento</th><th>Importe</th><th>Cantidad</th></tr></thead><tbody>' + ls.map(filaConc).join('') + '</tbody></table></div>' : ''; };
      const h = d.horas, tipos = h ? Object.keys(h.costo) : [];
      const horasHtml = tipos.length
        ? '<h4>Costo por tipo de hora</h4><div class="tblwrap chico"><table class="tbl"><thead><tr><th class="izq">Tipo</th><th>Horas</th><th>Costo</th><th>$/hora</th></tr></thead><tbody>'
          + tipos.map(t => '<tr><td class="izq">' + esc(TIPOS[t] || t) + '</td><td>' + num(h.horas[t], true) + '</td><td>' + num(h.costo[t], true) + '</td><td>' + (h.valorHora[t] == null ? '—' : num(h.valorHora[t], true)) + '</td></tr>').join('')
          + '</tbody></table></div>'
          + (h.sinHoras ? '<p class="nota">Sin horas donde repartir (sin valor hora): $ ' + num(h.sinHoras, true) + '</p>' : '')
          + (h.directoFinDeSemana ? '<p class="nota">Sábados y extras de fin de semana (se imputan por lo liquidado, no entran al valor hora): $ ' + num(h.directoFinDeSemana, true) + '</p>' : '')
        : '<p class="nota">Sin horas por tipo en este mes: todo el costo queda sin valor hora.</p>';
      $('cs-modal').innerHTML = '<div class="modal" id="cs-overlay"><div class="modal-card" role="dialog" aria-modal="true" aria-label="Detalle de ' + esc(f.nombre || 'legajo ' + f.legajo) + '">'
        + '<button class="cerrar" id="cs-cerrar" type="button" aria-label="Cerrar">×</button>'
        + '<h3>' + esc(f.nombre || '(sin padrón)') + ' <span class="sub">· legajo ' + esc(f.legajo) + (f.departamento ? ' · ' + esc(f.departamento) : '') + ' · ' + esc(nombreMes(est.periodo)) + '</span></h3>'
        + '<div class="kpis">'
        + '<div><span>Cuesta total</span><b>$ ' + num(f.cuestaTotal, true) + '</b></div><div><span>Cobra en el bolsillo</span><b>$ ' + num(f.cobra, true) + '</b></div>'
        + '<div><span>4H · recibo</span><b>$ ' + num(f.costo4H, true) + '</b></div><div><span>4H OC</span><b>$ ' + num(f.oc, true) + '</b></div><div><span>Bono proyecto</span><b>$ ' + num(f.bono, true) + '</b></div>'
        + (f.aguinaldo ? '<div><span>Aguinaldo (línea propia)</span><b>$ ' + num(f.aguinaldo, true) + '</b></div>' : '')
        + (f.bajas ? '<div><span>Bajas (línea propia)</span><b>$ ' + num(f.bajas, true) + '</b></div>' : '')
        + '</div>' + tabla('4H') + tabla('4H_OC') + horasHtml + '</div></div>';
      const cerrar = () => { $('cs-modal').innerHTML = ''; document.removeEventListener('keydown', esc_); };
      const esc_ = ev => { if (ev.key === 'Escape') cerrar(); };
      document.addEventListener('keydown', esc_);
      $('cs-cerrar').addEventListener('click', cerrar);
      $('cs-overlay').addEventListener('click', ev => { if (ev.target.id === 'cs-overlay') cerrar(); });
      $('cs-cerrar').focus();
    }

    function exportar() {
      const rows = grid.filtradas(), tot = Informe.totalizar(rows);      // respeta los filtros y el orden de la tabla
      const aoa = [COLS.map(c => (c[2] ? c[2] + ' · ' : '') + tituloExcel(c))];
      rows.forEach(f => aoa.push(COLS.map(c => (f[c[0]] == null ? '' : f[c[0]]))));
      aoa.push(COLS.map((c, i) => (i === 1 ? 'TOTAL' : c[3] === 'txt' || c[0] === 'valorHoraTrabajada' ? '' : (tot[c[0]] == null ? '' : tot[c[0]]))));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Costo por empleado');
      XLSX.writeFile(wb, 'costo_por_empleado_' + est.periodo + '.xlsx');
    }

    $('cs-periodo').addEventListener('change', ev => { est.periodo = ev.target.value; cargarPeriodo(); });
    $('cs-depto').addEventListener('change', ev => { est.depto = ev.target.value; pintarTabla(); });
    $('cs-buscar').addEventListener('input', ev => { est.texto = ev.target.value; pintarTabla(); });
    $('cs-export').addEventListener('click', exportar);
    if ($('cs-guardar')) $('cs-guardar').addEventListener('click', async () => {
      const b = $('cs-guardar'); b.disabled = true;
      const aviso = (k, t) => $('cs-alertas').insertAdjacentHTML('afterbegin', '<div class="alertas"><div class="est ' + k + '">' + esc(t) + '</div></div>');
      try { const g = await root.RRHHCostoMensual.guardar(sb, est.periodo, catalogo); aviso('ok', 'Costo de ' + nombreMes(est.periodo) + ' guardado: ' + g.legajos + ' legajos.'); }
      catch (e) { aviso('mal', 'No se guardó el costo de ' + nombreMes(est.periodo) + ': ' + e.message); }
      b.disabled = false;
    });
    $('cs-tabla').addEventListener('click', ev => { const tr = ev.target.closest('tr[data-legajo]'); if (tr) abrirDetalle(Number(tr.dataset.legajo)); });
    await cargarPeriodo();
  }

  root.RRHHVistaCostos = { montar };
})(typeof window !== 'undefined' ? window : this);
