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
    const { sb, $main, esc, PERM, XLSX, Tabla } = ctx, E = ctx.Efm || root.RRHHEfectivoMens, PR = ctx.Proyectos || root.RRHHProyectos, I = root.RRHHImputacionExtras, GG = I.GG, PE = ctx.Persona || root.RRHHPersona, CI = root.RRHHCoparImp, OP = root.RRHHImputacionOpe, EFO = root.RRHHEfectivoOpe;
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver los bonos de producción hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const puede = PERM.editar.has('autorizar') || PERM.editar.has('costos'), $ = id => document.getElementById(id), hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { filas: [], mes: mesHoy, val: null, proy: { lista: [], error: null }, sel: new Set(), gImp: null, gCla: null, soloSin: false };
    $main.innerHTML = '<div class="barra" style="gap:8px"><label>Mes <select id="bp-mes"></select></label><span id="bp-linea" style="align-self:center;font-size:12.5px"></span><span class="sp"></span><button type="button" class="btn sec" id="bp-xlsx-det" title="Solo el detalle de novedades, con los filtros y el orden que tenés en la tabla">Exportar el detalle (lo que se ve)</button> <button type="button" class="btn sec" id="bp-xlsx">Exportar a Excel</button></div>'
      + '<div class="est" id="bp-msg" style="margin:8px 0"></div><div id="bp-res"></div>'
      + '<h3 style="margin:10px 0 6px;font-size:14px">Imputación por proyecto</h3><div id="bp-imp" class="es-centro lq-compu"></div>'
      + '<h3 style="margin:16px 0 6px;font-size:14px">Detalle de novedades y clasificación</h3><div id="bp-pend"></div>'
      + (puede ? '<div class="card"><div class="card-b"><div class="barra" style="gap:8px;flex-wrap:wrap"><label>Proyecto <input id="bp-proy" list="bp-dl" placeholder="elegí el proyecto" autocomplete="off" style="min-width:230px"></label><span id="bp-dlw"></span>'
        + '<button type="button" class="btn" id="bp-asig-sel">Asignar a las tildadas</button><button type="button" class="btn sec" id="bp-asig-vis">Asignar a las que se ven</button><button type="button" class="btn sec" id="bp-quitar">Quitar proyecto a las tildadas</button></div>'
        + '<div class="barra" style="gap:8px;margin-top:6px"><label style="font-weight:400"><input type="checkbox" id="bp-solosin"> Mostrar solo las sin clasificar</label><button type="button" class="btn sec" id="bp-tild-vis">Tildar las que se ven</button><button type="button" class="btn sec" id="bp-tild-nada">Destildar</button><span id="bp-nsel" class="nota" style="margin:0"></span></div></div></div>' : '')
      + '<div id="bp-cla" class="es-centro lq-compu" style="margin-top:8px"></div>'
      + '<p class="nota" style="margin-top:8px">Las extras de los mensualizados se imputan al proyecto en el que se trabajó; si no corresponde a un proyecto, elegí «Gasto general (sin proyecto)». Solo se ofrecen los proyectos habilitados en la solapa «Proyectos habilitados». Solo cuentan las novedades <b>autorizadas</b> (las pendientes se avisan aparte). '
      + 'Los importes son los de la solapa Extras (base × factor × cantidad) y se ven con permiso «Costos». <b>Copar operarios</b>: el copar del mes de los operarios, repartido entre los proyectos según la solapa Copar operarios › Imputación a proyectos (proporcional a los USD de cada renglón). <b>Jornalizados</b>: sábados, domingos/feriados y horas extra de los operarios, un renglón por día y por persona, con el importe de «Efectivo operarios» (valor hora × factor × cantidad). Salen de las novedades importadas de Tango (4H OC) o, si el mes no tiene, de lo aprobado en Fichadas; se clasifican igual que las de mensualizados.</p>';
    const msg = (t, c) => { const e = $('bp-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    const lista = () => I.listaHabilitada(est.proy.lista);
    const selProy = f => { const L = lista(), hay = f.proyecto && L.some(x => x.codigo === f.proyecto); return '<select data-proy="' + esc(f.id) + '" style="max-width:230px;font-size:12px;' + (f.proyecto ? '' : 'color:#8a6a00;') + '"><option value=""' + (f.proyecto ? '' : ' selected') + '>Sin clasificar — elegir…</option>' + (f.proyecto && !hay ? '<option value="' + esc(f.proyecto) + '" selected>' + esc(f.proyecto + ' · ' + (f.proyecto_nombre || '')) + '</option>' : '') + L.map(x => '<option value="' + esc(x.codigo) + '"' + (x.codigo === f.proyecto ? ' selected' : '') + '>' + esc(x.codigo === x.nombre ? x.nombre : x.codigo + ' · ' + x.nombre) + '</option>').join('') + '</select>'; };
    const pintarDl = () => { const w = $('bp-dlw'); if (w && PR) w.innerHTML = PR.datalist('bp-dl', lista()); };

    /** Copar de operarios del mes imputado a proyectos (Copar operarios › Imputación a proyectos). Si falta algo, la columna queda en cero y se avisa. */
    async function cargarCopar() {
      est.cop = null; est.copError = null;
      if (!CI) return;
      try {
        const [base, meses, coef, emp] = await Promise.all([pg(sb, 'rrhh_copar_base', '*', ['mes', 'proyecto', 'concepto']), pg(sb, 'rrhh_copar_mes', '*', ['mes']), pg(sb, 'rrhh_copar_coef', '*', ['categoria']), pg(sb, 'rrhh_empleados', '*', ['legajo'])]);
        let na = new Set(); try { const r = await sb.from('rrhh_copar_no_aplica').select('legajo'); if (!r.error) na = new Set((r.data || []).map(x => Number(x.legajo))); } catch (e) { /* sin sql 68 */ }
        let imp = []; try { const r = await sb.from('rrhh_copar_imputacion').select('mes,proyecto,concepto,proyecto_codigo,proyecto_nombre'); if (r.error) est.copError = r.error.message; else imp = r.data || []; } catch (e) { est.copError = e.message; }
        let sinMes = []; try { const r = await sb.from('rrhh_copar_sin_mes').select('mes,legajo'); if (!r.error) sinMes = r.data || []; } catch (e) { /* sin sql 72 */ }
        const cats = PE ? await PE.cargarCategorias(sb) : { catalogo: [], mix: [] };
        est.cop = { sinMes, base, meses: new Map(meses.map(m => [m.mes, m])), coefs: Object.fromEntries(coef.map(c => [c.categoria, Number(c.coef)])), emp, na, imp, cats, descCat: new Map(cats.catalogo.map(c => [String(c.codigo).toUpperCase(), c.descripcion])) };
      } catch (e) { est.cop = null; est.copError = e.message; }
    }
    function coparMes() {
      const c = est.cop; if (!c || !CI) return null;
      const m = c.meses.get(est.mes) || {}, cop = CI.coparDelMes({ mes: est.mes, base: c.base, estado: m.estado || 'liquida', tc: m.tc == null ? null : Number(m.tc), ajusteUsd: Number(m.ajuste_usd) || 0, coefs: c.coefs, emp: c.emp, descCat: c.descCat, noAplica: new Set([...c.na, ...c.sinMes.filter(x => x.mes === est.mes).map(x => Number(x.legajo))]), esNqn: e => !!PE && PE.grupoDe(e, c.cats) === 'operario_nqn' });
      const lineas = CI.lineasMes(c.base, est.mes, Number(m.ajuste_usd) || 0), manual = new Map(c.imp.filter(x => x.mes === est.mes).map(x => [CI.key(x.proyecto, x.concepto), { codigo: x.proyecto_codigo, nombre: x.proyecto_nombre || x.proyecto_codigo }]));
      return { cop, imp: CI.imputar({ lineas, destinos: CI.destinos(lineas, lista(), manual), copar: cop.total }) };
    }
    /** Filas por proyecto: extras de mensualizados (r), de jornalizados (rj) y copar imputado (cm). Un proyecto con solo copar o solo jornalizados también aparece. */
    function filasImp(r, rj, cm) {
      const m = new Map(), vacio = (clave, nombre) => ({ clave, proyecto: clave, nombre: clave ? nombre : 'Sin clasificar', n: 0, cant: { extra50oc: 0, sabado: 0, feriado: 0, vacaciones: 0 }, importe: 0, importeJ: 0, copar: 0 });
      const o = (clave, nombre) => { if (!m.has(clave)) m.set(clave, vacio(clave, nombre)); return m.get(clave); };
      for (const f of r.filas) { const x = o(f.clave, f.nombre); x.n += f.n; x.importe += f.importe; for (const k of Object.keys(x.cant)) x.cant[k] += f.cant[k] || 0; }
      for (const f of (rj ? rj.filas : [])) { const x = o(f.clave, f.nombre); x.n += f.n; x.importeJ += f.importe; for (const k of Object.keys(x.cant)) x.cant[k] += f.cant[k] || 0; }
      if (cm) for (const f of cm.imp.filas) o(f.clave, f.nombre).copar = f.copar;
      const filas = [...m.values()].filter(x => x.clave).sort((a, b) => a.clave.localeCompare(b.clave)); if (m.has('')) filas.push(m.get(''));
      return filas;
    }
    /** Sábados, feriados y horas extra de los jornaleros (los que no tienen escala administrativa: esos van con los mensualizados). Se leen del mes elegido. */
    async function cargarOpeMes() {
      est.opeError = null; est.ope = [];
      if (!OP || !EFO) return;
      try {
        if (!est.opeBase) {
          const [emp, esc] = await Promise.all([pg(sb, 'rrhh_empleados', '*', ['legajo']), pg(sb, 'rrhh_escala_categoria', 'grupo,categoria,periodo,valor_hora', ['grupo', 'categoria', 'periodo'], { grupo: 'operario' })]);
          const cats = PE ? await PE.cargarCategorias(sb) : { catalogo: [], mix: [] };
          est.opeBase = { emp, esc, cats };
        }
        const mes = est.mes, [y, mm] = mes.split('-').map(Number), d = mes + '-01', h = mes + '-' + pad(new Date(y, mm, 0).getDate());
        const nov = await pg(sb, 'rrhh_novedades', 'legajo,fecha,cod_novedad,cantidad', ['fecha', 'legajo'], { periodo: mes, empresa: '4H_OC' }).catch(() => []);
        const partes = (await pg(sb, 'rrhh_partes_dia', 'legajo,fecha,estado,extra50_aprobada_min,extra100_aprobada_min', ['fecha', 'legajo']).catch(() => [])).filter(x => x.fecha >= d && x.fecha <= h);
        const feriados = new Set((await pg(sb, 'rrhh_feriados', 'fecha', ['fecha']).catch(() => [])).map(x => x.fecha));
        const carga = (await pg(sb, 'rrhh_novedades_carga', 'legajo,fecha,codigo,cantidad,empresa', ['fecha', 'legajo']).catch(() => [])).filter(x => x.fecha >= d && x.fecha <= h);
        let sel = []; const rr = await sb.from('rrhh_extra_ope_proyecto').select('fecha,legajo,tipo,proyecto_codigo,proyecto_nombre'); if (rr.error) est.opeError = rr.error.message; else sel = rr.data || [];
        const B = est.opeBase, ini = d, fin = h, esNqn = e => !!PE && PE.grupoDe(e, B.cats) === 'operario_nqn';
        const set = new Set(B.emp.filter(e => e.tipo_pago === 'jornalizado' && !baseDe(e.legajo, mes) && !esNqn(e) && !((e.fecha_egreso && String(e.fecha_egreso).slice(0, 10) < ini) || ((e.ultima_alta || e.alta_tango) && String(e.ultima_alta || e.alta_tango).slice(0, 10) > fin))).map(e => Number(e.legajo)));
        const nombre = new Map(B.emp.map(e => [Number(e.legajo), e.nombre])), medio = new Set(B.emp.filter(e => e.medio_jornal).map(e => Number(e.legajo)));
        const catDe = new Map(B.emp.map(e => { const hay = c => c && B.esc.some(f => String(f.categoria).trim() === c), rec = String(e.categoria_recibo || '').trim(), ef = String(e.categoria_efectivo || '').trim(); return [Number(e.legajo), hay(rec) ? rec : hay(ef) ? ef : (e.categoria_escala || e.categoria_recibo || '')]; }));
        const en = OP.entradas({ mes, set, nov, partes, feriados, carga });
        let plani = new Map(), textos = new Map(); est.planiMsg = '';
        try {
          const rp = await sb.rpc('rrhh_planificacion_mes', { p_periodo: mes });
          if (rp.error) est.planiMsg = 'No pude leer la planificación (' + rp.error.message + '): los proyectos no se sugieren solos.';
          else { const det = (rp.data && rp.data.detalle) || []; plani = OP.desdePlani({ entradas: en.entradas, detalle: det, lista: (est.proy && est.proy.lista) || [] }); textos = OP.textoPlani({ entradas: en.entradas, detalle: det }); est.planiMsg = det.length ? '' : 'La planificación no tiene días cargados en este mes.'; }
        } catch (e) { est.planiMsg = 'No pude leer la planificación: ' + e.message; }
        const dest = new Map(sel.filter(x => String(x.fecha).slice(0, 7) === mes).map(x => [OP.key(x.fecha, x.legajo, x.tipo), { codigo: x.proyecto_codigo, nombre: x.proyecto_nombre || x.proyecto_codigo }]));
        for (const [k, d] of plani) if (!dest.has(k)) dest.set(k, d); // lo elegido a mano manda; si no, el proyecto de la planificación
        est.ope = OP.filas({ textos, entradas: en.entradas, valorHora: l => { const v = EFO.vigente(B.esc, catDe.get(Number(l)), mes); return v ? Number(v.valor_hora) : null; }, medio, nombre: l => nombre.get(Number(l)) || '', destinos: dest });
        est.opeOrigen = en;
      } catch (e) { est.ope = []; est.opeError = e.message; }
    }
    async function cargar() {
      msg('Cargando…');
      try {
        const r = await sb.rpc('rrhh_extra_listar', { p_dias: 400 }); if (r.error) throw new Error(r.error.message + ' (hace falta permiso Ver en «Autorizar solicitudes» o «Liquidación», y haber corrido sql/rrhh_54, 62 y 64)');
        est.filas = (r.data || []).filter(f => I.TIPOS.includes(f.tipo) && f.tipo !== 'vacaciones' && f.estado !== 'anulada'); // las vacaciones trabajadas no se imputan a proyectos
        let emp; try { emp = await pg(sb, 'rrhh_empleados', 'legajo,categoria_escala,categoria_recibo,tipo_pago', ['legajo']); } catch (e) { emp = await pg(sb, 'rrhh_empleados', 'legajo,categoria_escala,categoria_recibo', ['legajo']); }
        const esc2 = await pg(sb, 'rrhh_escala_categoria', 'grupo,categoria,periodo,sueldo_recibo,copar', ['grupo', 'categoria', 'periodo'], { grupo: 'administrativo' });
        est.val = { cat: new Map(emp.map(e => [Number(e.legajo), e.categoria_escala || e.categoria_recibo || ''])), esc: esc2, jorn: new Set(emp.filter(e => e.tipo_pago === 'jornalizado').map(e => Number(e.legajo))) };
        { const h = await sb.from('rrhh_proyecto_habilitado').select('codigo,nombre').order('nombre'); est.proy = h.error ? { lista: [], error: h.error.message } : { lista: h.data || [], error: null }; pintarDl(); if (h.error) msg('No pude leer los proyectos habilitados (' + h.error.message + '): ¿corriste sql/rrhh_65_proyectos_habilitados.sql?', 'warn'); }
      } catch (e) { msg('No pude cargar: ' + e.message, 'mal'); return; }
      const ult = Array.from({ length: 12 }, (_, k) => { const d = new Date(hoy.getFullYear(), hoy.getMonth() - k, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); });
      const meses = [...new Set([...est.filas.map(f => String(f.fecha).slice(0, 7)), ...ult])].sort().reverse(); if (!meses.includes(est.mes)) est.mes = meses[0];
      $('bp-mes').innerHTML = meses.map(m => '<option value="' + m + '"' + (m === est.mes ? ' selected' : '') + '>' + mmy(m) + '</option>').join('');
      await cargarCopar(); await cargarOpeMes(); msg(''); pintar();
    }
    const baseDe = (l, per) => { const e = E.vigente(est.val.esc, est.val.cat.get(Number(l)), per); if (!e) return null; const bruto = Math.round(Number(e.sueldo_recibo || 0) / E.NETO * 100) / 100; return { bruto, base: Math.round((bruto + Number(e.copar || 0)) * 100) / 100 }; };
    const importe = f => { const b = baseDe(f.legajo, String(f.fecha).slice(0, 7)); return b ? E.importeExtra(f.tipo, b.base, f.cantidad, b.bruto) : null; };
    // los jornalizados sin escala administrativa no van acá (se liquidan con jornales)
    const delMes = () => est.filas.filter(f => String(f.fecha).slice(0, 7) === est.mes && !(est.val.jorn.has(Number(f.legajo)) && !baseDe(f.legajo, est.mes))).sort((a, b) => a.legajo - b.legajo || String(a.fecha).localeCompare(String(b.fecha)));

    function pintar() {
      const rows = delMes(), r = I.porProyecto(rows, importe), rj = I.porProyecto(est.ope || [], f => f.importe), cm = coparMes(), filas = filasImp(r, rj, cm), copTot = cm ? cm.cop.total : 0;
      const nTot = r.total.n + rj.total.n, sinN = r.sin.n + rj.sin.n, sinImp = r.sin.importe + rj.sin.importe;
      $('bp-res').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7"><b>' + mmy(est.mes) + '</b> · ' + nTot + ' novedad(es) autorizada(s) · <b>Extras mensualizados: ' + mon(r.total.importe) + '</b> · <b>Jornalizados: ' + mon(rj.total.importe) + '</b>' + (cm ? ' · <b>Copar operarios: ' + mon(copTot) + '</b>' : '')
        + (cm && cm.imp.sin.n ? '<br><span style="color:#8a6a00">⚠ Copar sin proyecto: ' + cm.imp.sin.n + ' renglón(es) por ' + mon(cm.imp.sin.copar) + ' (se asignan en Copar operarios › Imputación a proyectos).</span>' : '')
        + (est.copError ? '<br><span style="color:#a15c00">Copar operarios no disponible (' + esc(est.copError) + '): ¿corriste sql/rrhh_70_copar_imputacion.sql?</span>' : '')
        + (est.opeError ? '<br><span style="color:#a15c00">Jornalizados no disponible (' + esc(est.opeError) + '): ¿corriste sql/rrhh_71_extras_operarios_proyecto.sql?</span>' : '')
        + (sinN ? '<br><span style="color:#8a6a00">⚠ ' + sinN + ' sin proyecto (' + mon(sinImp) + '): clasificalas más abajo.</span>' : '')
        + (est.planiMsg ? '<br><span style="color:#8a6a00">' + esc(est.planiMsg) + '</span>' : '') + (rj.total.n && est.opeOrigen ? '<br><span style="color:#6b6b6b">Jornalizados: días ' + esc(est.opeOrigen.origenDias) + ' · horas extra: ' + esc(est.opeOrigen.origenHoras) + '.</span>' : '')
        + (r.pendientes ? '<br><span style="color:#8a6a00">' + r.pendientes + ' pendiente(s) de autorización: no se imputan hasta que se autoricen.</span>' : '') + '</div></div>';
      $('bp-linea').innerHTML = '<b>' + nTot + '</b> novedad(es) · <b>' + mon(r.total.importe + rj.total.importe) + '</b>' + (sinN ? ' · <span style="color:#8a6a00">⚠ ' + sinN + ' sin clasificar (' + mon(sinImp) + ')</span>' : ' · <span style="color:#3d5a1f">✓ todo clasificado</span>') + (r.pendientes ? ' · <span style="color:#8a6a00">' + r.pendientes + ' pend. de autorizar</span>' : '');
      $('bp-pend').innerHTML = '<p class="nota" style="margin:0 0 6px">' + (sinN ? '<span style="color:#8a6a00">⚠ Pendiente de clasificar: <b>' + sinN + '</b> novedad(es) por ' + mon(sinImp) + ' (filtrá la columna «Proyecto» por «Sin clasificar» o tildá «solo las sin clasificar»).</span>' : '<span style="color:#3d5a1f">✓ Todo clasificado. Abajo se ve el detalle de cada novedad.</span>') + '</p>';
      const num = (k, tit, f, min) => ({ k, titulo: tit, tipo: 'n', min: min || 100, texto: x => mon(f(x)), valor: f });
      const cc = (k, tit, t) => ({ k, titulo: tit, tipo: 'n', min: 74, texto: x => cnt(x.cant[t]), valor: x => x.cant[t] });
      const ci = [{ k: 'proy', titulo: 'Proyecto', cls: 'izq', sticky: true, min: 240, texto: f => (f.clave ? f.clave + ' · ' + f.nombre : 'Sin clasificar'), valor: f => f.clave || '~' },
        { k: 'n', titulo: 'Novedades', tipo: 'n', min: 84, texto: f => String(f.n), valor: f => f.n }, cc('h', 'Hrs Extra', 'extra50oc'), cc('s', 'Sáb.', 'sabado'), cc('fe', 'Fer.', 'feriado'), num('impm', 'Mensualizados', f => f.importe, 112), num('impj', 'Jornalizados', f => f.importeJ, 104), num('impc', 'Copar operarios', f => f.copar, 112), num('imp', 'Total', f => f.importe + f.importeJ + f.copar, 112)];
      anchoTitulos(ci); ci.forEach(c => { c.fijo = true; });
      const m2 = { h: 'extra50oc', s: 'sabado', fe: 'feriado', v: 'vacaciones' };
      est.gImp = Tabla.crear({ el: $('bp-imp'), id: 'bono-prod-imp-v5', columnas: ci, esc, compacta: true, vacio: 'No hay novedades autorizadas ni copar imputado en ' + mmy(est.mes) + '.',
        pie: x => ci.map(c => (c.k === 'proy' ? 'TOTAL' : c.k === 'n' ? String(x.reduce((s, f) => s + f.n, 0)) : m2[c.k] ? cnt(x.reduce((s, f) => s + f.cant[m2[c.k]], 0)) : c.k === 'impm' ? mon(x.reduce((s, f) => s + f.importe, 0)) : c.k === 'imp' ? mon(x.reduce((s, f) => s + f.importe + f.importeJ + f.copar, 0)) : c.k === 'impc' ? mon(x.reduce((s, f) => s + f.copar, 0)) : c.k === 'impj' ? mon(x.reduce((s, f) => s + f.importeJ, 0)) : '')) });
      est.gImp.render(filas);
      pintarCla();
    }
    function pintarCla() {
      let rows = delMes().concat(est.ope || []); if (est.soloSin) rows = rows.filter(f => !f.proyecto);
      const impDe = f => (f.jornal ? f.importe : importe(f));
      const cols = [];
      if (puede) cols.push({ k: 'sel', titulo: '', fijo: true, min: 40, anchoMin: 40, texto: f => (est.sel.has(f.id) ? 'Sí' : 'No'), html: f => '<input type="checkbox" data-sel="' + esc(f.id) + '"' + (est.sel.has(f.id) ? ' checked' : '') + '>' });
      cols.push({ k: 'fecha', titulo: 'Fecha', cls: 'izq', min: 76, texto: f => diaC(f.fecha), valor: f => String(f.fecha) },
        { k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', min: 44, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', min: 130, texto: f => corto(f.persona) || '(sin padrón)', html: f => '<span title="' + esc(f.persona || '') + '">' + esc(corto(f.persona) || '(sin padrón)') + '</span>' },
        { k: 'pers', titulo: 'Personal', cls: 'izq', min: 92, texto: f => (f.jornal ? 'Jornalizado' : 'Mensualizado') },
        { k: 'tipo', titulo: 'Tipo', cls: 'izq', min: 140, texto: f => ETQ[f.tipo] },
        { k: 'cant', titulo: 'Cant.', tipo: 'n', min: 62, texto: f => cnt(Number(f.cantidad)) + (f.tipo === 'extra50oc' ? ' h' : ' d'), valor: f => Number(f.cantidad) },
        { k: 'imp', titulo: 'Importe', tipo: 'n', min: 112, texto: f => mon(impDe(f)), valor: f => impDe(f) || 0 },
        { k: 'estado', titulo: 'Estado', cls: 'izq', min: 92, texto: f => (f.estado === 'pendiente' ? 'Pendiente' : 'Autorizada') },
        { k: 'proyecto', titulo: 'Proyecto', cls: 'izq', min: 240, texto: f => (f.proyecto ? f.proyecto + ' · ' + (f.proyecto_nombre || '') : 'Sin clasificar'), html: f => (puede ? selProy(f) + (f.origen ? ' <span title="Sugerido por la planificación (proyecto en el que figura esa persona ese día)' + (f.varios ? '; ese día figura en más de un proyecto: se tomó el de más horas' : '') + '. Elegí otro en la lista para cambiarlo." style="cursor:help">' + (f.varios ? '⚠' : '🗓') + '</span>' : '') : f.proyecto ? esc(f.proyecto + ' · ' + (f.proyecto_nombre || '')) + (f.origen ? ' <span title="Sugerido por la planificación (proyecto en el que figura esa persona ese día)' + (f.varios ? '; ese día figura en más de un proyecto: se tomó el de más horas' : '') + '. Se puede cambiar clasificándolo a mano." style="cursor:help">' + (f.varios ? '⚠' : '🗓') + '</span>' : '') : '<span style="color:#8a6a00">Sin clasificar</span>') },
        { k: 'plani', titulo: 'En la plani', cls: 'izq', min: 150, texto: f => (f.jornal ? f.plani || '' : ''), html: f => (f.jornal && f.plani ? '<span title="' + esc(f.plani) + '" style="cursor:help">' + esc(f.plani.length > 40 ? f.plani.slice(0, 38) + '…' : f.plani) + '</span>' : '') });
      anchoTitulos(cols); cols.forEach(c => { c.fijo = true; });
      est.gCla = Tabla.crear({ el: $('bp-cla'), id: 'bono-prod-cla-v5', columnas: cols, esc, compacta: true, vacio: est.soloSin ? 'No quedan novedades sin clasificar en ' + mmy(est.mes) + '.' : 'No hay novedades en ' + mmy(est.mes) + '.',
        pie: x => cols.map(c => (c.k === 'persona' ? 'TOTAL · ' + x.length : c.k === 'imp' ? mon(x.reduce((s, f) => s + (impDe(f) || 0), 0)) : '')) });
      est.gCla.render(rows); nsel();
    }
    const nsel = () => { const n = $('bp-nsel'); if (n) n.textContent = est.sel.size + ' tildada(s)'; };
    async function asignar(ids, proyecto) {
      if (!ids.length) { msg('No hay novedades para asignar.', 'warn'); return; }
      const idsOpe = ids.filter(x => String(x).startsWith('ope|')), idsMens = ids.filter(x => !String(x).startsWith('ope|')); let n = 0;
      if (idsMens.length) {
        const r = await sb.rpc('rrhh_extra_proyecto', { p_ids: idsMens, p_proyecto: proyecto ? proyecto.codigo : '', p_nombre: proyecto ? proyecto.nombre : null });
        if (r.error) { msg('No se pudo asignar: ' + r.error.message + ' (¿corriste sql/rrhh_64_extras_proyecto.sql?)', 'mal'); return; }
        n += Number(r.data) || 0;
      }
      if (idsOpe.length) {
        const filas = idsOpe.map(id => (est.ope || []).find(f => f.id === id)).filter(Boolean);
        try {
          if (proyecto) { const r = await sb.from('rrhh_extra_ope_proyecto').upsert(filas.map(f => ({ fecha: f.fecha, legajo: f.legajo, tipo: f.tipo, proyecto_codigo: proyecto.codigo, proyecto_nombre: proyecto.nombre })), { onConflict: 'fecha,legajo,tipo' }); if (r.error) throw new Error(r.error.message); }
          else for (const f of filas) { const r = await sb.from('rrhh_extra_ope_proyecto').delete().eq('fecha', f.fecha).eq('legajo', f.legajo).eq('tipo', f.tipo); if (r.error) throw new Error(r.error.message); }
          n += filas.length;
        } catch (e) { msg('No se pudo asignar a los jornalizados: ' + e.message + ' (¿corriste sql/rrhh_71_extras_operarios_proyecto.sql? Si el mes está cerrado, dirección tiene que reabrirlo).', 'mal'); await cargarOpeMes(); pintar(); return; }
      }
      est.sel.clear(); if (idsMens.length) await cargar(); else { await cargarOpeMes(); pintar(); }
      msg((proyecto ? 'Asignadas a ' + proyecto.nombre : 'Proyecto quitado') + ': ' + n + ' novedad(es).', 'ok');
    }
    $main.addEventListener('change', async ev => {
      const t = ev.target;
      if (t.id === 'bp-mes') { est.mes = t.value; est.sel.clear(); msg('Cargando…'); await cargarOpeMes(); msg(''); pintar(); }
      else if (t.id === 'bp-solosin') { est.soloSin = t.checked; pintarCla(); }
      else if (t.dataset && t.dataset.proy) { const p = t.value ? lista().find(x => x.codigo === t.value) : null; if (t.value && !p) return; await asignar([t.dataset.proy], p); }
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
    $('bp-xlsx-det').addEventListener('click', () => {
      if (typeof XLSX === 'undefined' || !est.gCla) { msg('No se pudo armar el Excel.', 'mal'); return; }
      const rows = est.gCla.filtradas();
      const a = [['Fecha', 'Legajo', 'Persona', 'Personal', 'Concepto', 'Cantidad', 'Importe', 'Estado', 'Proyecto', 'Nombre del proyecto', 'Origen del proyecto', 'En la plani']].concat(rows.map(f => [String(f.fecha).slice(0, 10), f.legajo, f.persona, f.jornal ? 'Jornalizado' : 'Mensualizado', ETQ[f.tipo], Number(f.cantidad), f.jornal ? f.importe : importe(f), f.estado === 'pendiente' ? 'Pendiente' : 'Autorizada', f.proyecto || '', f.proyecto_nombre || '', f.origen ? 'Sugerido por la planificación' : (f.proyecto ? 'A mano' : ''), f.plani || '']));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a), 'Detalle'); XLSX.writeFile(wb, 'detalle_novedades_' + est.mes + '.xlsx');
    });
    $('bp-xlsx').addEventListener('click', () => {
      const rows = delMes(), r = I.porProyecto(rows, importe), rj = I.porProyecto(est.ope || [], f => f.importe);
      const a1 = [['Proyecto', 'Nombre', 'Novedades', 'Hrs Extra', 'Sáb.', 'Fer.', 'Mensualizados', 'Jornalizados', 'Copar operarios', 'Total']].concat(filasImp(r, rj, coparMes()).map(f => [f.clave, f.nombre, f.n, f.cant.extra50oc, f.cant.sabado, f.cant.feriado, f.importe, f.importeJ, f.copar, f.importe + f.importeJ + f.copar]));
      const a2 = [['Fecha', 'Legajo', 'Persona', 'Personal', 'Concepto', 'Cantidad', 'Importe', 'Estado', 'Proyecto', 'Nombre del proyecto', 'Origen del proyecto', 'En la plani']].concat(rows.concat(est.ope || []).map(f => [String(f.fecha).slice(0, 10), f.legajo, f.persona, f.jornal ? 'Jornalizado' : 'Mensualizado', ETQ[f.tipo], Number(f.cantidad), f.jornal ? f.importe : importe(f), f.estado === 'pendiente' ? 'Pendiente' : 'Autorizada', f.proyecto || '', f.proyecto_nombre || '', f.origen ? 'Sugerido por la planificación' : (f.proyecto ? 'A mano' : ''), f.plani || '']));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a1), 'Por proyecto'); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a2), 'Novedades'); XLSX.writeFile(wb, 'extras_por_proyecto_' + est.mes + '.xlsx');
    });
    pintarDl(); await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaBonoProduccion = api;
})(typeof self !== 'undefined' ? self : this);
