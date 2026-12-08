/* ==========================================================================
   RRHH · «Bonos de Producción» (solapa de «Bonos de proyecto»): a qué PROYECTO se imputan las horas extra, sábados, feriados y vacaciones trabajadas
   que se pagan en efectivo a los mensualizados. Lee las novedades de Extras (las autorizadas cuentan; las pendientes se avisan aparte).
   · «Imputación por proyecto»: por mes, cantidades e importe por proyecto de Compras (o «Gasto general»; lo que falta clasificar queda como «Sin clasificar»).
   · «Clasificar novedades»: tildar novedades (o las que se ven con los filtros) y asignarles un proyecto; sirve para lo ya cargado.
   Se monta con RRHHVistaBonoProduccion.montar({ sb, $main, esc, PERM, XLSX, Tabla, Proyectos, Efm }). Sección «costos»; necesita sql/rrhh_54, 62 y 64 (y rrhh_16 para la lista de proyectos).
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0'), mmy = m => String(m).split('-').reverse().join('/');
  const ars = n => (n == null || !isFinite(n) ? '' : n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const mon = n => (n == null || !isFinite(n) ? '' : '$ ' + ars(n));
  const cnt = x => String(Math.round(x * 100) / 100).replace('.', ',');
  const corto = n => { const s = String(n || ''), i = s.indexOf(','); if (i < 0) return s; const nom = s.slice(i + 1).trim(); return s.slice(0, i) + ', ' + nom.slice(0, 3) + (nom.length > 3 ? '.' : ''); };
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const diaC = iso => { const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number), f = new Date(y, m - 1, d); return DIAS[f.getDay()] + ' ' + pad(d) + '/' + pad(m); };
  const ETQ = { extra50oc: 'Hora extra 50%', sabado: 'Sábado', feriado: 'Feriado', vacaciones: 'Vacaciones trabajadas' };
  // ancho mínimo para que el título entre en UNA línea (texto en negrita a 11 px + flecha de orden) y los valores numéricos van centrados
  function anchoTitulos(cols) {
    const cv = document.createElement('canvas').getContext('2d'); cv.font = '700 11px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif');
    for (const c of cols) { if (!c.titulo) continue; c.min = Math.max(c.min || 0, Math.ceil(cv.measureText(String(c.titulo).replace(/\n/g, ' ')).width) + 34); if (c.tipo === 'n') c.cls = ((c.cls || '') + ' cen').trim(); }
  }
  async function pg(sb, tabla, cols, ord, fil) { const out = []; for (let d = 0; ; d += 1000) { let q = sb.from(tabla).select(cols); for (const [k, v] of Object.entries(fil || {})) q = q.eq(k, v); const { data, error } = await ord.reduce((x, c) => x.order(c), q).range(d, d + 999); if (error) throw new Error(error.message); out.push(...(data || [])); if (!data || data.length < 1000) break; } return out; }

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla } = ctx, E = ctx.Efm || root.RRHHEfectivoMens, PR = ctx.Proyectos || root.RRHHProyectos, I = root.RRHHImputacionExtras, GG = I.GG, PE = ctx.Persona || root.RRHHPersona, CI = root.RRHHCoparImp;
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver los bonos de producción hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const puede = PERM.editar.has('autorizar') || PERM.editar.has('costos'), $ = id => document.getElementById(id), hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { filas: [], mes: mesHoy, val: null, proy: { lista: [], error: null }, sel: new Set(), gImp: null, gCla: null, soloSin: false };
    $main.innerHTML = '<div class="barra" style="gap:8px"><label>Mes <select id="bp-mes"></select></label><span id="bp-linea" style="align-self:center;font-size:12.5px"></span><span class="sp"></span><button type="button" class="btn sec" id="bp-xlsx">Exportar a Excel</button></div>'
      + '<div class="est" id="bp-msg" style="margin:8px 0"></div><div id="bp-res"></div>'
      + '<h3 style="margin:10px 0 6px;font-size:14px">Imputación por proyecto</h3><div id="bp-imp" class="es-centro lq-compu"></div>'
      + '<h3 style="margin:16px 0 6px;font-size:14px">Detalle de novedades y clasificación</h3><div id="bp-pend"></div>'
      + (puede ? '<div class="card"><div class="card-b"><div class="barra" style="gap:8px;flex-wrap:wrap"><label>Proyecto <input id="bp-proy" list="bp-dl" placeholder="elegí el proyecto" autocomplete="off" style="min-width:230px"></label><span id="bp-dlw"></span>'
        + '<button type="button" class="btn" id="bp-asig-sel">Asignar a las tildadas</button><button type="button" class="btn sec" id="bp-asig-vis">Asignar a las que se ven</button><button type="button" class="btn sec" id="bp-quitar">Quitar proyecto a las tildadas</button></div>'
        + '<div class="barra" style="gap:8px;margin-top:6px"><label style="font-weight:400"><input type="checkbox" id="bp-solosin"> Mostrar solo las sin clasificar</label><button type="button" class="btn sec" id="bp-tild-vis">Tildar las que se ven</button><button type="button" class="btn sec" id="bp-tild-nada">Destildar</button><span id="bp-nsel" class="nota" style="margin:0"></span></div></div></div>' : '')
      + '<div id="bp-cla" class="es-centro lq-compu" style="margin-top:8px"></div>'
      + '<p class="nota" style="margin-top:8px">Las extras de los mensualizados se imputan al proyecto en el que se trabajó; si no corresponde a un proyecto, elegí «Gasto general (sin proyecto)». Solo se ofrecen los proyectos habilitados en la solapa «Proyectos habilitados». Solo cuentan las novedades <b>autorizadas</b> (las pendientes se avisan aparte). '
      + 'Los importes son los de la solapa Extras (base × factor × cantidad) y se ven con permiso «Costos». <b>Copar operarios</b>: el copar del mes de los operarios, repartido entre los proyectos según la solapa Copar operarios › Imputación a proyectos (proporcional a los USD de cada renglón). <b>Jornalizados</b>: la columna está preparada pero hoy queda en cero, porque todavía no se imputan sus extras (se liquidan con jornales); cuando se sumen se van a ver al lado de los mensualizados.</p>';
    const msg = (t, c) => { const e = $('bp-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    const lista = () => I.listaHabilitada(est.proy.lista);
    const pintarDl = () => { const w = $('bp-dlw'); if (w && PR) w.innerHTML = PR.datalist('bp-dl', lista()); };

    /** Copar de operarios del mes imputado a proyectos (Copar operarios › Imputación a proyectos). Si falta algo, la columna queda en cero y se avisa. */
    async function cargarCopar() {
      est.cop = null; est.copError = null;
      if (!CI) return;
      try {
        const [base, meses, coef, emp] = await Promise.all([pg(sb, 'rrhh_copar_base', '*', ['mes', 'proyecto', 'concepto']), pg(sb, 'rrhh_copar_mes', '*', ['mes']), pg(sb, 'rrhh_copar_coef', '*', ['categoria']), pg(sb, 'rrhh_empleados', '*', ['legajo'])]);
        let na = new Set(); try { const r = await sb.from('rrhh_copar_no_aplica').select('legajo'); if (!r.error) na = new Set((r.data || []).map(x => Number(x.legajo))); } catch (e) { /* sin sql 68 */ }
        let imp = []; try { const r = await sb.from('rrhh_copar_imputacion').select('mes,proyecto,concepto,proyecto_codigo,proyecto_nombre'); if (r.error) est.copError = r.error.message; else imp = r.data || []; } catch (e) { est.copError = e.message; }
        const cats = PE ? await PE.cargarCategorias(sb) : { catalogo: [], mix: [] };
        est.cop = { base, meses: new Map(meses.map(m => [m.mes, m])), coefs: Object.fromEntries(coef.map(c => [c.categoria, Number(c.coef)])), emp, na, imp, cats, descCat: new Map(cats.catalogo.map(c => [String(c.codigo).toUpperCase(), c.descripcion])) };
      } catch (e) { est.cop = null; est.copError = e.message; }
    }
    function coparMes() {
      const c = est.cop; if (!c || !CI) return null;
      const m = c.meses.get(est.mes) || {}, cop = CI.coparDelMes({ mes: est.mes, base: c.base, estado: m.estado || 'liquida', tc: m.tc == null ? null : Number(m.tc), ajusteUsd: Number(m.ajuste_usd) || 0, coefs: c.coefs, emp: c.emp, descCat: c.descCat, noAplica: c.na, esNqn: e => !!PE && PE.grupoDe(e, c.cats) === 'operario_nqn' });
      const lineas = CI.lineasMes(c.base, est.mes, Number(m.ajuste_usd) || 0), manual = new Map(c.imp.filter(x => x.mes === est.mes).map(x => [CI.key(x.proyecto, x.concepto), { codigo: x.proyecto_codigo, nombre: x.proyecto_nombre || x.proyecto_codigo }]));
      return { cop, imp: CI.imputar({ lineas, destinos: CI.destinos(lineas, lista(), manual), copar: cop.total }) };
    }
    /** Filas por proyecto: las extras de r (I.porProyecto) más el copar imputado; un proyecto con solo copar también aparece. */
    function filasImp(r, cm) {
      const m = new Map(r.filas.map(f => [f.clave, { ...f, copar: 0 }]));
      if (cm) for (const f of cm.imp.filas) { const o = m.get(f.clave) || { clave: f.clave, proyecto: f.clave, nombre: f.clave ? f.nombre : 'Sin clasificar', n: 0, cant: { extra50oc: 0, sabado: 0, feriado: 0, vacaciones: 0 }, importe: 0, copar: 0 }; o.copar = f.copar; m.set(f.clave, o); }
      const filas = [...m.values()].filter(o => o.clave).sort((a, b) => a.clave.localeCompare(b.clave)); if (m.has('')) filas.push(m.get(''));
      return filas;
    }
    async function cargar() {
      msg('Cargando…');
      try {
        const r = await sb.rpc('rrhh_extra_listar', { p_dias: 400 }); if (r.error) throw new Error(r.error.message + ' (hace falta permiso Ver en «Autorizar solicitudes» o «Liquidación», y haber corrido sql/rrhh_54, 62 y 64)');
        est.filas = (r.data || []).filter(f => I.TIPOS.includes(f.tipo) && f.estado !== 'anulada');
        let emp; try { emp = await pg(sb, 'rrhh_empleados', 'legajo,categoria_escala,categoria_recibo,tipo_pago', ['legajo']); } catch (e) { emp = await pg(sb, 'rrhh_empleados', 'legajo,categoria_escala,categoria_recibo', ['legajo']); }
        const esc2 = await pg(sb, 'rrhh_escala_categoria', 'grupo,categoria,periodo,sueldo_recibo,copar', ['grupo', 'categoria', 'periodo'], { grupo: 'administrativo' });
        est.val = { cat: new Map(emp.map(e => [Number(e.legajo), e.categoria_escala || e.categoria_recibo || ''])), esc: esc2, jorn: new Set(emp.filter(e => e.tipo_pago === 'jornalizado').map(e => Number(e.legajo))) };
        { const h = await sb.from('rrhh_proyecto_habilitado').select('codigo,nombre').order('nombre'); est.proy = h.error ? { lista: [], error: h.error.message } : { lista: h.data || [], error: null }; pintarDl(); if (h.error) msg('No pude leer los proyectos habilitados (' + h.error.message + '): ¿corriste sql/rrhh_65_proyectos_habilitados.sql?', 'warn'); }
      } catch (e) { msg('No pude cargar: ' + e.message, 'mal'); return; }
      const ult = Array.from({ length: 12 }, (_, k) => { const d = new Date(hoy.getFullYear(), hoy.getMonth() - k, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); });
      const meses = [...new Set([...est.filas.map(f => String(f.fecha).slice(0, 7)), ...ult])].sort().reverse(); if (!meses.includes(est.mes)) est.mes = meses[0];
      $('bp-mes').innerHTML = meses.map(m => '<option value="' + m + '"' + (m === est.mes ? ' selected' : '') + '>' + mmy(m) + '</option>').join('');
      await cargarCopar(); msg(''); pintar();
    }
    const baseDe = (l, per) => { const e = E.vigente(est.val.esc, est.val.cat.get(Number(l)), per); if (!e) return null; const bruto = Math.round(Number(e.sueldo_recibo || 0) / E.NETO * 100) / 100; return { bruto, base: Math.round((bruto + Number(e.copar || 0)) * 100) / 100 }; };
    const importe = f => { const b = baseDe(f.legajo, String(f.fecha).slice(0, 7)); return b ? E.importeExtra(f.tipo, b.base, f.cantidad, b.bruto) : null; };
    // los jornalizados sin escala administrativa no van acá (se liquidan con jornales)
    const delMes = () => est.filas.filter(f => String(f.fecha).slice(0, 7) === est.mes && !(est.val.jorn.has(Number(f.legajo)) && !baseDe(f.legajo, est.mes))).sort((a, b) => a.legajo - b.legajo || String(a.fecha).localeCompare(String(b.fecha)));

    function pintar() {
      const rows = delMes(), r = I.porProyecto(rows, importe), cm = coparMes(), filas = filasImp(r, cm), copTot = cm ? cm.cop.total : 0;
      $('bp-res').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7"><b>' + mmy(est.mes) + '</b> · ' + r.total.n + ' novedad(es) autorizada(s) · <b>Total extras: ' + mon(r.total.importe) + '</b>' + (cm ? ' · <b>Copar operarios: ' + mon(copTot) + '</b>' : '')
        + (cm && cm.imp.sin.n ? '<br><span style="color:#8a6a00">⚠ Copar sin proyecto: ' + cm.imp.sin.n + ' renglón(es) por ' + mon(cm.imp.sin.copar) + ' (se asignan en Copar operarios › Imputación a proyectos).</span>' : '')
        + (est.copError ? '<br><span style="color:#a15c00">Copar operarios no disponible (' + esc(est.copError) + '): ¿corriste sql/rrhh_70_copar_imputacion.sql?</span>' : '')
        + (r.sin.n ? '<br><span style="color:#8a6a00">⚠ ' + r.sin.n + ' sin proyecto (' + mon(r.sin.importe) + '): clasificalas más abajo.</span>' : '')
        + (r.pendientes ? '<br><span style="color:#8a6a00">' + r.pendientes + ' pendiente(s) de autorización: no se imputan hasta que se autoricen.</span>' : '') + '</div></div>';
      $('bp-linea').innerHTML = '<b>' + r.total.n + '</b> novedad(es) · <b>' + mon(r.total.importe) + '</b>' + (r.sin.n ? ' · <span style="color:#8a6a00">⚠ ' + r.sin.n + ' sin clasificar (' + mon(r.sin.importe) + ')</span>' : ' · <span style="color:#3d5a1f">✓ todo clasificado</span>') + (r.pendientes ? ' · <span style="color:#8a6a00">' + r.pendientes + ' pend. de autorizar</span>' : '');
      $('bp-pend').innerHTML = '<p class="nota" style="margin:0 0 6px">' + (r.sin.n ? '<span style="color:#8a6a00">⚠ Pendiente de clasificar: <b>' + r.sin.n + '</b> novedad(es) por ' + mon(r.sin.importe) + ' (filtrá la columna «Proyecto» por «Sin clasificar» o tildá «solo las sin clasificar»).</span>' : '<span style="color:#3d5a1f">✓ Todo clasificado. Abajo se ve el detalle de cada novedad.</span>') + '</p>';
      const num = (k, tit, f, min) => ({ k, titulo: tit, tipo: 'n', min: min || 100, texto: x => mon(f(x)), valor: f });
      const cc = (k, tit, t) => ({ k, titulo: tit, tipo: 'n', min: 74, texto: x => cnt(x.cant[t]), valor: x => x.cant[t] });
      const ci = [{ k: 'proy', titulo: 'Proyecto', cls: 'izq', sticky: true, min: 240, texto: f => (f.clave ? f.clave + ' · ' + f.nombre : 'Sin clasificar'), valor: f => f.clave || '~' },
        { k: 'n', titulo: 'Novedades', tipo: 'n', min: 84, texto: f => String(f.n), valor: f => f.n }, cc('h', 'Hrs Extra', 'extra50oc'), cc('s', 'Sáb.', 'sabado'), cc('fe', 'Fer.', 'feriado'), cc('v', 'Vacaciones', 'vacaciones'), num('impm', 'Mensualizados', f => f.importe, 112), num('impj', 'Jornalizados', () => 0, 104), num('impc', 'Copar operarios', f => f.copar, 112), num('imp', 'Total', f => f.importe + f.copar, 112)];
      anchoTitulos(ci); ci.forEach(c => { c.fijo = true; });
      const m2 = { h: 'extra50oc', s: 'sabado', fe: 'feriado', v: 'vacaciones' };
      est.gImp = Tabla.crear({ el: $('bp-imp'), id: 'bono-prod-imp-v3', columnas: ci, esc, compacta: true, vacio: 'No hay novedades autorizadas ni copar imputado en ' + mmy(est.mes) + '.',
        pie: x => ci.map(c => (c.k === 'proy' ? 'TOTAL' : c.k === 'n' ? String(x.reduce((s, f) => s + f.n, 0)) : m2[c.k] ? cnt(x.reduce((s, f) => s + f.cant[m2[c.k]], 0)) : c.k === 'impm' ? mon(x.reduce((s, f) => s + f.importe, 0)) : c.k === 'imp' ? mon(x.reduce((s, f) => s + f.importe + f.copar, 0)) : c.k === 'impc' ? mon(x.reduce((s, f) => s + f.copar, 0)) : c.k === 'impj' ? mon(0) : '')) });
      est.gImp.render(filas);
      pintarCla();
    }
    function pintarCla() {
      let rows = delMes(); if (est.soloSin) rows = rows.filter(f => !f.proyecto);
      const cols = [];
      if (puede) cols.push({ k: 'sel', titulo: '', fijo: true, min: 40, anchoMin: 40, texto: f => (est.sel.has(f.id) ? 'Sí' : 'No'), html: f => '<input type="checkbox" data-sel="' + esc(f.id) + '"' + (est.sel.has(f.id) ? ' checked' : '') + '>' });
      cols.push({ k: 'fecha', titulo: 'Fecha', cls: 'izq', min: 76, texto: f => diaC(f.fecha), valor: f => String(f.fecha) },
        { k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', min: 44, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', min: 130, texto: f => corto(f.persona) || '(sin padrón)', html: f => '<span title="' + esc(f.persona || '') + '">' + esc(corto(f.persona) || '(sin padrón)') + '</span>' },
        { k: 'pers', titulo: 'Personal', cls: 'izq', min: 92, texto: () => 'Mensualizado' },
        { k: 'tipo', titulo: 'Tipo', cls: 'izq', min: 140, texto: f => ETQ[f.tipo] },
        { k: 'cant', titulo: 'Cant.', tipo: 'n', min: 62, texto: f => cnt(Number(f.cantidad)) + (f.tipo === 'extra50oc' ? ' h' : ' d'), valor: f => Number(f.cantidad) },
        { k: 'imp', titulo: 'Importe', tipo: 'n', min: 112, texto: f => mon(importe(f)), valor: f => importe(f) || 0 },
        { k: 'estado', titulo: 'Estado', cls: 'izq', min: 92, texto: f => (f.estado === 'pendiente' ? 'Pendiente' : 'Autorizada') },
        { k: 'proyecto', titulo: 'Proyecto', cls: 'izq', min: 240, texto: f => (f.proyecto ? f.proyecto + ' · ' + (f.proyecto_nombre || '') : 'Sin clasificar'), html: f => (f.proyecto ? esc(f.proyecto + ' · ' + (f.proyecto_nombre || '')) : '<span style="color:#8a6a00">Sin clasificar</span>') });
      anchoTitulos(cols); cols.forEach(c => { c.fijo = true; });
      est.gCla = Tabla.crear({ el: $('bp-cla'), id: 'bono-prod-cla-v2', columnas: cols, esc, compacta: true, vacio: est.soloSin ? 'No quedan novedades sin clasificar en ' + mmy(est.mes) + '.' : 'No hay novedades en ' + mmy(est.mes) + '.',
        pie: x => cols.map(c => (c.k === 'persona' ? 'TOTAL · ' + x.length : c.k === 'imp' ? mon(x.reduce((s, f) => s + (importe(f) || 0), 0)) : '')) });
      est.gCla.render(rows); nsel();
    }
    const nsel = () => { const n = $('bp-nsel'); if (n) n.textContent = est.sel.size + ' tildada(s)'; };
    async function asignar(ids, proyecto) {
      if (!ids.length) { msg('No hay novedades para asignar.', 'warn'); return; }
      const r = await sb.rpc('rrhh_extra_proyecto', { p_ids: ids, p_proyecto: proyecto ? proyecto.codigo : '', p_nombre: proyecto ? proyecto.nombre : null });
      if (r.error) { msg('No se pudo asignar: ' + r.error.message + ' (¿corriste sql/rrhh_64_extras_proyecto.sql?)', 'mal'); return; }
      est.sel.clear(); await cargar(); msg((proyecto ? 'Asignadas a ' + proyecto.nombre : 'Proyecto quitado') + ': ' + r.data + ' novedad(es).', 'ok');
    }
    $main.addEventListener('change', ev => {
      const t = ev.target;
      if (t.id === 'bp-mes') { est.mes = t.value; est.sel.clear(); pintar(); }
      else if (t.id === 'bp-solosin') { est.soloSin = t.checked; pintarCla(); }
      else if (t.dataset && t.dataset.sel) { if (t.checked) est.sel.add(t.dataset.sel); else est.sel.delete(t.dataset.sel); nsel(); }
    });
    $main.addEventListener('click', ev => {
      if (!puede) return; const id = (ev.target.closest('button') || {}).id;
      const elegido = () => { const p = PR ? PR.valido($('bp-proy').value, lista()) : null; if (!p) msg('Elegí el proyecto de la lista (o «Gasto general»). Los proyectos se habilitan en Bonos de proyecto › Proyectos habilitados.', 'warn'); return p; };
      if (id === 'bp-asig-sel') { const p = elegido(); if (p) asignar([...est.sel], p); }
      else if (id === 'bp-asig-vis') { const p = elegido(); if (!p) return; const ids = est.gCla.filtradas().map(f => f.id); if (ids.length > 1 && !confirm('¿Asignar «' + p.nombre + '» a las ' + ids.length + ' novedades que se ven?')) return; asignar(ids, p); }
      else if (id === 'bp-quitar') asignar([...est.sel], null);
      else if (id === 'bp-tild-vis') { est.gCla.filtradas().forEach(f => est.sel.add(f.id)); pintarCla(); }
      else if (id === 'bp-tild-nada') { est.sel.clear(); pintarCla(); }
    });
    $('bp-xlsx').addEventListener('click', () => {
      const rows = delMes(), r = I.porProyecto(rows, importe);
      const a1 = [['Proyecto', 'Nombre', 'Novedades', 'Hrs Extra', 'Sáb.', 'Fer.', 'Vacaciones', 'Mensualizados', 'Jornalizados', 'Copar operarios', 'Total']].concat(filasImp(r, coparMes()).map(f => [f.clave, f.nombre, f.n, f.cant.extra50oc, f.cant.sabado, f.cant.feriado, f.cant.vacaciones, f.importe, 0, f.copar, f.importe + f.copar]));
      const a2 = [['Fecha', 'Legajo', 'Persona', 'Concepto', 'Cantidad', 'Importe', 'Estado', 'Proyecto', 'Nombre del proyecto']].concat(rows.map(f => [String(f.fecha).slice(0, 10), f.legajo, f.persona, ETQ[f.tipo], Number(f.cantidad), importe(f), f.estado === 'pendiente' ? 'Pendiente' : 'Autorizada', f.proyecto || '', f.proyecto_nombre || '']));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a1), 'Por proyecto'); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a2), 'Novedades'); XLSX.writeFile(wb, 'extras_por_proyecto_' + est.mes + '.xlsx');
    });
    pintarDl(); await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaBonoProduccion = api;
})(typeof self !== 'undefined' ? self : this);
