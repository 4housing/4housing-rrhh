/* ==========================================================================
   RRHH · pantalla «Controles» — F.931 del mes contra la liquidación (handoff §7.5 y §7.6).
   Se monta con RRHHVistaControles.montar({ sb, $main, esc, PERM, Calc, F931Pdf, cargarPdfJs, titulo }).

   Se sube el PDF del F.931 apenas se recibe: se lee EN EL NAVEGADOR (no se sube a ningún lado), se muestran los valores
   leídos para confirmarlos o corregirlos y se guardan solo esos números (tabla rrhh_f931). El control compara contra lo
   liquidado en el recibo 4H; la diferencia de contribuciones S.S. se muestra también sin ANSSAL para hablarlo con el contador.
   ========================================================================== */
(function (root) {
  'use strict';

  const N2 = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmt = n => (n == null || Number.isNaN(n) ? '—' : N2.format(n));
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const nombreMes = p => { const m = /^(\d{4})-(\d{2})$/.exec(p || ''); return m ? MESES[+m[2] - 1] + ' ' + m[1] : (p || ''); };

  const CAMPOS = [
    ['rem1', 'Suma de Rem. 1'], ['rem2', 'Suma de Rem. 2'], ['contrib_ss', 'Contribuciones S.S.'], ['contrib_os', 'Contribuciones O.S.'], ['lrt', 'L.R.T. total'],
    ['scvo', 'Seguro colectivo de vida (SCVO)'], ['aportes_ss', 'Aportes S.S.'], ['aportes_os', 'Aportes O.S.'], ['empleados', 'Empleados en nómina'],
  ];

  // Orden estable para paginar: no todas las tablas tienen columna «id» (rrhh_conceptos usa nro_concepto+empresa, rrhh_empleados usa legajo)
  const ORDEN = { rrhh_conceptos: ['nro_concepto', 'empresa'], rrhh_empleados: ['legajo'] };
  const ordenar = (q, tabla) => (ORDEN[tabla] || ['id']).reduce((x, c) => x.order(c), q);

  async function traerTodo(sb, tabla, columnas, filtros) {
    const out = [];
    for (let desde = 0; ; desde += 1000) {                           // la base entrega máx. 1000 filas por pedido
      let q = sb.from(tabla).select(columnas);
      for (const [k, v] of Object.entries(filtros || {})) q = q.eq(k, v);
      const { data, error } = await ordenar(q, tabla).range(desde, desde + 999);
      if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  }

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla, Control, Calc, F931Pdf, cargarPdfJs, titulo } = ctx;
    titulo('Controles', 'Novedades de la app contra lo registrado en Tango, y F.931 contra lo liquidado');
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver los controles hace falta permiso de <b>Ver</b> en «Liquidación».</div>'; return; }
    const puedeEditar = PERM.editar.has('liquidacion');
    $main.innerHTML = '<div class="empty">Cargando…</div>';
    let periodos, catalogo;
    try {
      const rp = await sb.from('rrhh_periodos').select('periodo,estado').order('periodo', { ascending: false });
      if (rp.error) throw new Error('períodos: ' + rp.error.message);
      periodos = rp.data || [];
      catalogo = await traerTodo(sb, 'rrhh_conceptos', '*');
    } catch (e) { $main.innerHTML = '<div class="empty">No pude cargar los datos: ' + esc(e.message) + '</div>'; return; }
    if (!periodos.length) { $main.innerHTML = '<div class="empty">Todavía no hay meses importados. Importá los informes del mes en «Importar de Tango».</div>'; return; }

    const est = { periodo: periodos[0].periodo, filas: [], guardado: null, pdf: null, valores: {} };
    $main.innerHTML = `
      <div class="barra">
        <label>Mes<select id="ct-periodo">${periodos.map(p => '<option value="' + esc(p.periodo) + '">' + esc(nombreMes(p.periodo)) + '</option>').join('')}</select></label>
        <label>Tolerancia ($)<input type="text" id="ct-tol" value="1,00" inputmode="decimal" style="width:90px"></label>
      </div>
      <div class="card"><div class="card-h"><h3>F.931 del mes</h3><span id="ct-estado" class="est"></span></div>
        <div class="card-b">
          <p class="nota">Subí el PDF del F.931 apenas lo recibas. Se lee en tu navegador y <b>no se guarda el archivo</b>: solo los valores que confirmes acá.</p>
          <div class="fila"><label for="ct-pdf">PDF del F.931</label><div><input type="file" id="ct-pdf" accept="application/pdf,.pdf"><div class="est" id="ct-pdf-est"></div></div></div>
          <div id="ct-form"></div>
        </div></div>
      <div class="card"><div class="card-h"><h3>Control contra la liquidación (recibo 4H)</h3><span id="ct-veredicto" class="est"></span></div>
        <div class="card-b" id="ct-tabla"></div></div>`;
    const $ = id => document.getElementById(id);
    $('ct-periodo').value = est.periodo;
    const tolerancia = () => { const n = F931Pdf.numeroAR($('ct-tol').value.trim()); return n == null ? 1 : n; };

    function valoresDe(fila) {
      const v = {};
      for (const [k] of CAMPOS) v[k] = fila && fila[k] != null ? Number(fila[k]) : null;
      return v;
    }

    function pintarForm() {
      $('ct-form').innerHTML = '<div class="f931-campos">' + CAMPOS.map(([k, t]) =>
        '<label>' + esc(t) + '<input type="text" data-k="' + k + '" inputmode="decimal" value="' + (est.valores[k] == null ? '' : esc(k === 'empleados' ? String(est.valores[k]) : N2.format(est.valores[k]))) + '"' + (puedeEditar ? '' : ' disabled') + '></label>').join('') + '</div>'
        + (puedeEditar ? '<div style="margin-top:10px"><button class="btn" id="ct-guardar" type="button">Guardar F.931</button> <span class="est" id="ct-guardado"></span></div>'
                       : '<p class="nota">Para guardar el F.931 hace falta permiso de <b>Editar</b> en «Liquidación».</p>');
      $('ct-form').querySelectorAll('input[data-k]').forEach(i => i.addEventListener('input', () => {
        const k = i.dataset.k, n = F931Pdf.numeroAR(i.value.trim());
        est.valores[k] = i.value.trim() === '' ? null : n;
        i.style.borderColor = i.value.trim() !== '' && n == null ? 'var(--mal)' : '';
        pintarControl();
      }));
      const g = $('ct-guardar'); if (g) g.addEventListener('click', guardar);
    }

    function pintarEstado() {
      $('ct-estado').className = 'est ' + (est.guardado ? 'ok' : 'av');
      $('ct-estado').textContent = est.guardado ? 'Guardado' : 'Todavía no cargado';
    }

    function f931ParaControl() {
      const v = est.valores;
      return { remuneracion_1: v.rem1 == null ? NaN : v.rem1, remuneracion_2: v.rem2 == null ? NaN : v.rem2, contrib_ss: v.contrib_ss == null ? NaN : v.contrib_ss, contrib_os: v.contrib_os == null ? NaN : v.contrib_os,
               lrt: v.lrt == null ? NaN : v.lrt, scvo: v.scvo == null ? NaN : v.scvo, aportes_ss: v.aportes_ss == null ? NaN : v.aportes_ss,
               aportes_os: v.aportes_os == null ? NaN : v.aportes_os, empleados: v.empleados };
    }

    function pintarControl() {
      const faltan = CAMPOS.filter(([k]) => est.valores[k] == null).map(([, t]) => t);
      const r = Calc.controlF931(est.filas, catalogo, f931ParaControl(), { tolerancia: tolerancia() });
      const J = root.RRHHJustificaciones, just = est.just || new Map();
      const jCtl = l => J.clave('f931', l.etiqueta), difiere = l => Number.isFinite(l.f931) && !l.ok && !l.informativo;
      const e = r.empleados, num = x => (Number.isFinite(x) ? x : null);
      const estado = (hay, ok, inf) => (!hay ? '—' : ok ? '✓ coincide' : inf ? 'diferencia' : '✗ difiere');
      const filas = r.lineas.map(l => ({ etiqueta: l.etiqueta + (l.contra ? ' (contra ' + l.contra + ')' : '') + (l.informativo ? ' · informativa' : ''), liq: num(l.liquidacion), f931: num(l.f931), dif: Number.isFinite(l.f931) ? l.diferencia : null,
        estado: estado(Number.isFinite(l.f931), l.ok, l.informativo), control: jCtl(l), puede: difiere(l), mal: difiere(l) }))
        .concat([{ etiqueta: 'Empleados (legajos liquidados en el recibo)', liq: e.liquidados, f931: e.f931, dif: e.f931 == null ? null : e.liquidados - e.f931, estado: estado(e.f931 != null, e.ok, false), control: J.clave('f931', 'Empleados'), puede: e.f931 != null && !e.ok, mal: e.f931 != null && !e.ok, entero: true }]);
      const colN = (k, titulo, min) => ({ k, titulo, tipo: 'n', min, fijo: true, valor: f => f[k], texto: f => (f[k] == null ? '—' : f.entero ? String(f[k]) : fmt(f[k])) });
      $('ct-tabla').innerHTML = '<div id="ct-grid"></div>'
        + (r.sinCatalogar.length ? '<div class="est mal">Hay conceptos sin catalogar (' + esc(r.sinCatalogar.join(', ')) + '): las sumas de la liquidación pueden estar incompletas.</div>' : '')
        + '<p class="nota">Diferencia = liquidación − F.931. Las líneas informativas no bloquean el control. «Aportes» son las retenciones al empleado, no costo de la empresa. «Remuneraciones topeadas» es una estimación: resta a los haberes lo que cada legajo supera el tope de jubilación (retención de jubilación ÷ 11 %); explica la diferencia de Remuneraciones si el F.931 trae la remuneración ya topeada.</p>';
      est.grid = Tabla.crear({ el: $('ct-grid'), id: 'controles-f931-v1', esc, compacta: true, vacio: 'Sin datos.', columnas: [
        { k: 'etiqueta', titulo: 'Concepto', tipo: 'txt', cls: 'izq', min: 230, fijo: true, texto: f => f.etiqueta }, colN('liq', 'Liquidación', 110), colN('f931', 'F.931', 110), colN('dif', 'Diferencia', 100),
        { k: 'estado', titulo: 'Estado', tipo: 'txt', cls: 'izq', min: 96, fijo: true, texto: f => f.estado, html: f => (f.estado === '—' ? '—' : f.estado === '✓ coincide' ? '<span class="est ok">✓ coincide</span>' : f.estado === 'diferencia' ? '<span class="est">diferencia</span>' : '<span class="est mal">✗ difiere</span>') },
        { k: 'just', titulo: 'Justificación', tipo: 'txt', cls: 'izq', min: 150, fijo: true, texto: f => (just.has(f.control) ? just.get(f.control).nota : ''),
          html: f => (!f.puede ? '' : (just.has(f.control) ? '<span class="est ok" title="' + esc(just.get(f.control).nota) + '">✓ justificada</span> <span style="font-size:12px">' + esc(just.get(f.control).nota) + '</span> ' : '') + (puedeEditar ? '<button type="button" class="btn sec" data-just="' + esc(f.control) + '">' + (just.has(f.control) ? 'Editar' : 'Justificar') + '</button>' : '')) }] });
      est.grid.render(filas);
      const v = $('ct-veredicto');
      if (faltan.length) { v.className = 'est av'; v.textContent = 'Falta cargar: ' + faltan.join(', '); }
      else if (r.ok) { v.className = 'est ok'; v.textContent = 'Sin diferencias (tolerancia $ ' + fmt(tolerancia()) + ')'; }
      else {
        const rs = J.resumen(r.lineas.filter(difiere).map(l => ({ control: jCtl(l), difiere: true })).concat(e.f931 != null && !e.ok ? [{ control: J.clave('f931', 'Empleados'), difiere: true }] : []), just);
        if (rs.difieren && !rs.pendientes.length) { v.className = 'est ok'; v.textContent = 'Diferencias justificadas (' + rs.justificadas + '): revisadas con nota'; }
        else { v.className = 'est mal'; v.textContent = 'Hay diferencias para revisar con el contador' + (rs.justificadas ? ' · ' + rs.justificadas + ' ya justificada(s)' : ''); }
      }
    }

    async function cargarPeriodo() {
      $('ct-tabla').innerHTML = '<div class="empty">Cargando…</div>'; $('ct-pdf-est').textContent = ''; est.pdf = null;
      try {
        est.filas = await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,empresa,tipo_liquidacion,nro_concepto,importe,cantidad', { periodo: est.periodo, empresa: '4H' });
        const r = await sb.from('rrhh_f931').select('*').eq('periodo', est.periodo);
        if (r.error) throw new Error('F.931: ' + r.error.message);
        est.guardado = (r.data || [])[0] || null;
      } catch (e) { $('ct-tabla').innerHTML = '<div class="empty">No pude cargar el mes: ' + esc(e.message) + '</div>'; return; }
      est.valores = valoresDe(est.guardado); est.just = await root.RRHHJustificaciones.traer(sb, est.periodo);
      pintarEstado(); pintarForm(); pintarControl();
    }

    $('ct-tabla').addEventListener('click', async ev => {
      const b = ev.target.closest && ev.target.closest('[data-just]'); if (!b || !puedeEditar) return;
      const control = b.dataset.just, ant = (est.just.get(control) || {}).nota || '';
      const nota = window.prompt('Nota de la justificación (dejá vacío para quitarla):', ant); if (nota === null) return;
      const er = await root.RRHHJustificaciones.guardar(sb, est.periodo, control, nota);
      if (er) { window.alert('No pude guardar la justificación: ' + er + '. ¿Corriste sql/rrhh_84_control_justificacion.sql?'); return; }
      est.just = await root.RRHHJustificaciones.traer(sb, est.periodo); pintarControl();
    });

    async function alElegirPdf(ev) {
      const file = ev.target.files[0]; const $e = $('ct-pdf-est'); if (!file) return;
      $e.className = 'est'; $e.textContent = 'Leyendo el PDF…';
      try {
        const pdfjs = await cargarPdfJs();
        const r = await F931Pdf.leerPdf(file, pdfjs);
        est.pdf = r;
        const msgs = [];
        if (r.periodo && r.periodo !== est.periodo) {
          $e.className = 'est mal';
          $e.textContent = 'Este PDF es del período ' + nombreMes(r.periodo) + ', no de ' + nombreMes(est.periodo) + '. Elegí el mes correcto arriba o el archivo correcto. No se cargó nada.';
          ev.target.value = ''; return;
        }
        for (const [k] of CAMPOS) if (r[k] != null) est.valores[k] = r[k];
        pintarForm(); pintarControl();
        if (r.faltan.length) { $e.className = 'est av'; $e.textContent = 'Leí el PDF pero no encontré: ' + r.faltan.join(', ') + '. Completalos a mano.'; }
        else { $e.className = 'est ok'; $e.textContent = 'PDF leído (' + nombreMes(r.periodo) + '). Revisá los valores y guardalos.'; }
      } catch (e) {
        $e.className = 'est mal';
        $e.textContent = 'No pude leer el PDF (' + (e && e.message ? e.message : e) + '). Podés cargar los valores a mano.';
      }
    }

    async function guardar() {
      const $g = $('ct-guardado'); $g.className = 'est'; $g.textContent = 'Guardando…';
      const v = est.valores;
      const falta = CAMPOS.filter(([k]) => k !== 'rem2' && v[k] == null).map(([, t]) => t);      // Rem. 2 es opcional (meses anteriores no la tienen)
      if (falta.length) { $g.className = 'est mal'; $g.textContent = 'Faltan valores: ' + falta.join(', ') + '.'; return; }
      if (est.pdf && est.pdf.periodo && est.pdf.periodo !== est.periodo) { $g.className = 'est mal'; $g.textContent = 'El PDF leído es de otro período.'; return; }
      const fila = { periodo: est.periodo }; for (const [k] of CAMPOS) fila[k] = v[k];
      let { error } = await sb.from('rrhh_f931').upsert(fila, { onConflict: 'periodo' });
      if (error && /rem2/i.test(error.message || '')) {          // falta correr el SQL 77: se guarda sin Rem. 2 y se avisa
        const sin = Object.assign({}, fila); delete sin.rem2;
        ({ error } = await sb.from('rrhh_f931').upsert(sin, { onConflict: 'periodo' }));
        if (!error) { est.guardado = fila; pintarEstado(); $g.className = 'est av'; $g.textContent = 'F.931 guardado SIN Rem. 2: falta correr el SQL 77 (rrhh_77_f931_rem2.sql).'; return; }
      }
      if (error) { $g.className = 'est mal'; $g.textContent = 'No se guardó: ' + error.message; return; }
      est.guardado = fila; pintarEstado(); $g.className = 'est ok'; $g.textContent = '✓ F.931 guardado.';
    }

    $('ct-periodo').addEventListener('change', ev => { est.periodo = ev.target.value; $('ct-pdf').value = ''; cargarPeriodo(); cargarNov(); });
    $('ct-tol').addEventListener('input', () => pintarControl());
    $('ct-pdf').addEventListener('change', alElegirPdf);
    await cargarPeriodo();

    /* ---------------- novedades: lo que exportó la app vs lo que registró Tango ---------------- */
    if (Control && Tabla) {
      $main.insertAdjacentHTML('beforeend', '<div class="card" id="ct-nov-card"><div class="card-h"><h3>Novedades: app vs Tango</h3></div><div class="card-b"><div class="barra"><label>Empresa<select id="ct-nov-emp"><option value="4H">4H</option><option value="4H_OC">4H OC</option></select></label><label>Mostrar<select id="ct-nov-ver"><option value="dif">Solo diferencias</option><option value="todo">Todo</option></select></label><span class="sp"></span><button type="button" class="btn sec" id="ct-nov-xlsx">Exportar a Excel</button></div><div class="est" id="ct-nov-est" style="margin:8px 0"></div><div id="ct-nov-tabla"></div><p class="nota" style="margin-bottom:0">Compara las novedades que la app <b>exportó</b> para Delta con las «Novedades registradas» importadas de Tango, por empresa, legajo, día y código. <b>«Solo en Tango» no es un error</b>: Delta calcula las horas extra por su cuenta y pueden existir novedades cargadas a mano allá. Todavía no compara las horas extra aprobadas contra lo liquidado (falta definir qué conceptos corresponden).</p></div></div>');
    }
    const nv = { filas: [], grid: null };
    const nombresNv = new Map();
    async function cargarNov() {
      if (!Control || !Tabla) return; const emp = $('ct-nov-emp').value, [y, m] = est.periodo.split('-').map(Number), d = est.periodo + '-01', h = est.periodo + '-' + String(new Date(y, m, 0).getDate()).padStart(2, '0');
      $('ct-nov-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      try {
        const sel = (t, c) => async () => { const out = []; for (let a = 0; ; a += 1000) { const { data, error } = await sb.from(t).select(c).eq('empresa', emp).gte('fecha', d).lte('fecha', h).range(a, a + 999); if (error) throw new Error(t + ': ' + error.message); out.push(...(data || [])); if (!data || data.length < 1000) break; } return out; };
        const [app, tango] = await Promise.all([sel('rrhh_novedades_carga', 'empresa,legajo,fecha,codigo,cantidad,valor,exportado_en')().then(x => x.filter(r => r.exportado_en)), sel('rrhh_novedades', 'empresa,legajo,fecha,cod_novedad,cantidad,valor')()]);
        if (!nombresNv.size) (await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre')).forEach(e => nombresNv.set(e.legajo, e.nombre));
        const r = Control.comparar(app, tango); nv.filas = r.filas; nv.resumen = r.resumen; nv.nApp = app.length; nv.nTango = tango.length; pintarNov();
      } catch (e) { $('ct-nov-tabla').innerHTML = '<div class="empty">No pude cargar: ' + esc(e.message) + '</div>'; }
    }
    function pintarNov() {
      const r = nv.resumen, ver = $('ct-nov-ver').value, filas = nv.filas.filter(f => ver === 'todo' || f.estado === 'falta' || f.estado === 'cantidad');
      $('ct-nov-est').className = 'est ' + (!nv.nApp ? 'av' : r.falta || r.cantidad ? 'av' : 'ok');
      $('ct-nov-est').innerHTML = !nv.nApp ? 'La app no exportó novedades de este mes y empresa (se marcan al exportar en Novedades). En Tango hay ' + nv.nTango + ' renglones registrados.'
        : '<b>' + r.ok + '</b> coinciden · <b>' + r.cantidad + '</b> con distinta cantidad o valor · <b>' + r.falta + '</b> faltan en Tango · <b>' + r.solo_tango + '</b> solo en Tango (' + nv.nApp + ' renglones exportados, ' + nv.nTango + ' registrados).';
      const dmy = iso => iso.split('-').reverse().join('/'), num = x => (x == null ? '' : String(x).replace('.', ','));
      const cols = [{ k: 'fecha', titulo: 'Fecha', cls: 'izq', sticky: true, min: 80, fijo: true, texto: f => dmy(f.fecha).slice(0, 5), valor: f => f.fecha },
        { k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', fijo: true, min: 50, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', min: 120, fijo: true, texto: f => { const n = nombresNv.get(f.legajo) || '(sin padrón)', i = n.indexOf(','); return i < 0 ? n : n.slice(0, i) + ', ' + n.slice(i + 1).trim().slice(0, 3) + '.'; }, html: f => '<span title="' + esc(f.legajo + ' · ' + (nombresNv.get(f.legajo) || '')) + '">' + esc((() => { const n = nombresNv.get(f.legajo) || '(sin padrón)', i = n.indexOf(','); return i < 0 ? n : n.slice(0, i) + ', ' + n.slice(i + 1).trim().slice(0, 3) + '.'; })()) + '</span>', valor: f => nombresNv.get(f.legajo) || '' },
        { k: 'codigo', titulo: 'Código', cls: 'izq', min: 96, fijo: true }, { k: 'estado', titulo: 'Estado', cls: 'izq', min: 150, fijo: true, texto: f => Control.ESTADOS[f.estado] },
        { k: 'ac', titulo: 'Cant.\napp', tipo: 'n', min: 56, fijo: true, texto: f => num(f.appCantidad), valor: f => f.appCantidad || 0 }, { k: 'tc', titulo: 'Cant.\nTango', tipo: 'n', min: 62, fijo: true, texto: f => num(f.tangoCantidad), valor: f => f.tangoCantidad || 0 },
        { k: 'av', titulo: 'Valor\napp', tipo: 'n', min: 66, fijo: true, texto: f => num(f.appValor), valor: f => f.appValor || 0 }, { k: 'tv', titulo: 'Valor\nTango', tipo: 'n', min: 70, fijo: true, texto: f => num(f.tangoValor), valor: f => f.tangoValor || 0 }];
      nv.grid = Tabla.crear({ el: $('ct-nov-tabla'), id: 'control-novedades-v1', columnas: cols, esc, compacta: true, filaAttrs: f => (f.estado === 'falta' || f.estado === 'cantidad' ? 'style="background:#fbf6e6"' : ''), vacio: 'No hay renglones para mostrar con este filtro.' });
      nv.grid.render(filas);
    }
    if (Control && Tabla) {
      $('ct-nov-emp').addEventListener('change', cargarNov); $('ct-nov-ver').addEventListener('change', () => { if (nv.resumen) pintarNov(); });
      $('ct-nov-xlsx').addEventListener('click', () => {
        const f = nv.grid ? nv.grid.filtradas() : nv.filas, aoa = [['Empresa', 'Fecha', 'Legajo', 'Persona', 'Código', 'Estado', 'Cantidad app', 'Cantidad Tango', 'Valor app', 'Valor Tango']].concat(f.map(x => [x.empresa, x.fecha.split('-').reverse().join('/'), x.legajo, nombresNv.get(x.legajo) || '', x.codigo, Control.ESTADOS[x.estado], x.appCantidad, x.tangoCantidad, x.appValor, x.tangoValor]));
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'App vs Tango'); XLSX.writeFile(wb, 'control_novedades_' + est.periodo + '_' + $('ct-nov-emp').value + '.xlsx');
      });
      cargarNov();
    }
  }

  root.RRHHVistaControles = { montar };
})(typeof window !== 'undefined' ? window : this);
