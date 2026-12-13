/* ==========================================================================
   RRHH · pantalla «Copar operarios»: coparticipación de operarios = coeficiente de la categoría × base del mes.
   Pestañas: Cálculo del mes (base en dólares × tipo de cambio de cierre, copar por persona y control contra lo liquidado en Tango),
   Proyección de facturación (la hoja COPAR del Excel de base de cálculo; a futuro saldrá de ventas) y Coeficientes por categoría.
   Se monta con RRHHVistaCopar.montar({ sb, $main, esc, PERM, XLSX, Copar, Tabla, titulo }). Necesita sql/rrhh_18_copar_operarios.sql. Sección «costos».
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0'), dmy = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : ''), mmy = m => m.split('-').reverse().join('/');
  const ars = n => (n == null || !isFinite(n) ? '' : Math.round(n).toLocaleString('es-AR')), usd = n => (n == null || !isFinite(n) ? '' : Number(n).toLocaleString('es-AR', { maximumFractionDigits: 2 }));
  const numPlano = x => { if (x === '' || x == null) return null; const n = Number(String(x).replace(',', '.')); return isFinite(n) ? n : NaN; };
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
  const hoyIso0 = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const ultimoDia = m => { const [y, mm] = m.split('-').map(Number); return m + '-' + pad(new Date(y, mm, 0).getDate()); };
  const diaAnterior = iso => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Copar: C, Persona: PE, Tabla, titulo } = ctx;
    titulo('Copar operarios', 'Coparticipación de operarios sobre la facturación proyectada');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver la copar de operarios hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('costos'), hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { tab: 'calc', uid: null, lineasTot: new Map(), base: [], meses: new Map(), coefs: {}, emp: [], liq: new Map(), mes: mesHoy, form: null, lec: null };
    const $ = id => document.getElementById(id);
    $main.innerHTML = `<div class="barra"><button type="button" class="btn" data-ct="calc">Cálculo del mes</button> <button type="button" class="btn sec" data-ct="base">Proyección de facturación</button> <button type="button" class="btn sec" data-ct="coef">Coeficientes</button> <button type="button" class="btn sec" data-ct="imp">Imputación a proyectos</button></div>
      <div class="est" id="cp-msg" style="margin:8px 0"></div><div id="cp-form"></div><div id="cp-res"></div><div id="cp-tabla"></div>`;
    const msg = (t, c) => { const e = $('cp-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    const mesesLista = () => [...new Set([...est.base.map(f => f.mes), ...est.meses.keys(), mesHoy])].sort().reverse();

    async function cargar() {
      try {
        if (!est.uid && sb.auth && sb.auth.getUser) { const u = await sb.auth.getUser(); est.uid = u && u.data && u.data.user ? u.data.user.id : null; }
        const [base, meses, coef, emp, lineas] = await Promise.all([traerTodo(sb, 'rrhh_copar_base', '*', ['mes', 'proyecto', 'concepto']), traerTodo(sb, 'rrhh_copar_mes', '*', ['mes']), traerTodo(sb, 'rrhh_copar_coef', '*', ['categoria']), traerTodo(sb, 'rrhh_empleados', '*', ['legajo']), traerTodo(sb, 'rrhh_copar_linea', '*', ['proyecto', 'concepto']).catch(() => [])]);
        est.lineasTot = new Map(lineas.map(l => [l.proyecto + '\u0001' + l.concepto, Number(l.total_usd)]));
        est.base = base; est.meses = new Map(meses.map(m => [m.mes, m])); est.coefs = Object.fromEntries(coef.map(c => [c.categoria, Number(c.coef)])); est.emp = emp;
        est.cats = PE ? await PE.cargarCategorias(sb) : { catalogo: [], mix: [] }; est.descCat = new Map(est.cats.catalogo.map(c => [String(c.codigo).toUpperCase(), c.descripcion]));
        est.noAplica = new Map(); try { const na = await sb.from('rrhh_copar_no_aplica').select('legajo,motivo').order('legajo'); if (!na.error) est.noAplica = new Map((na.data || []).map(x => [Number(x.legajo), x.motivo || ''])); } catch (e) { /* sin sql/rrhh_68: todos avisan */ }
        est.impRows = []; est.impError = null; try { const ir = await sb.from('rrhh_copar_imputacion').select('mes,proyecto,concepto,proyecto_codigo,proyecto_nombre'); if (ir.error) est.impError = ir.error.message; else est.impRows = ir.data || []; } catch (e) { est.impError = e.message; }
        est.habil = []; try { const h = await sb.from('rrhh_proyecto_habilitado').select('codigo,nombre').order('nombre'); if (!h.error) est.habil = h.data || []; } catch (e) { /* sin proyectos habilitados */ }
        est.sinMes = new Map(); try { const sm = await sb.from('rrhh_copar_sin_mes').select('mes,legajo,motivo'); if (!sm.error) est.sinMes = new Map((sm.data || []).map(x => [x.mes + '|' + Number(x.legajo), x.motivo || ''])); } catch (e) { /* sin sql/rrhh_72 */ }
        est.liq = new Map(); try { (await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,importe', ['legajo'], { periodo: est.mes, descripcion: 'Coparticipación Ope.' })).forEach(r => est.liq.set(r.legajo, (est.liq.get(r.legajo) || 0) + Number(r.importe))); } catch (e) { /* sin liquidación importada */ }
      } catch (e) { $('cp-tabla').innerHTML = '<div class="empty">No pude cargar: ' + esc(e.message) + '<br>¿Se corrió <code>sql/rrhh_18_copar_operarios.sql</code> en Supabase?</div>'; return; }
      est.form = null; pintar();
    }
    function formDe(mes) { const m = est.meses.get(mes) || {}; return { estado: m.estado || 'liquida', tc: m.tc == null ? '' : String(m.tc).replace('.', ','), tcFuente: m.tc_fuente || '', ajuste: m.ajuste_usd == null ? '' : String(m.ajuste_usd).replace('.', ','), fecha: hoyIso0() }; }

    /* ---------------- cálculo del mes ---------------- */
    const cerrado = mes => !!(est.meses.get(mes) && est.meses.get(mes).cerrado), hoyIso = () => hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1) + '-' + pad(hoy.getDate());
    function pintarCalc() {
      if (!est.form || est.form.mes !== est.mes) est.form = { ...formDe(est.mes), mes: est.mes };
      const f = est.form, cer = cerrado(est.mes), dis = cer || !puedeEditar ? ' disabled' : '', m = est.meses.get(est.mes) || {}, opts = mesesLista().map(x => '<option value="' + x + '"' + (x === est.mes ? ' selected' : '') + '>' + mmy(x) + (cerrado(x) ? ' (cerrado)' : '') + '</option>').join('');
      $('cp-form').innerHTML = `<div class="card"><div class="card-b">${cer ? '<div class="est av" style="margin-bottom:8px">🔒 Mes cerrado el ' + dmy(m.cerrado_en) + ': no se puede modificar (ni el tipo de cambio ni la proyección de este mes).</div>' : ''}<div class="barra">
        <label>Mes<select id="cp-mes">${opts}</select></label>
        <label>Estado<select id="cp-estado"${dis}><option value="liquida"${f.estado === 'liquida' ? ' selected' : ''}>Se liquida</option><option value="impago"${f.estado === 'impago' ? ' selected' : ''}>Impago (no se liquida)</option></select></label>
        <label>Fecha de liquidación<input type="date" id="cp-fecha" value="${f.fecha}"${dis}></label>
        <label>Tipo de cambio de cierre<input id="cp-tc" size="9" inputmode="decimal" value="${esc(f.tc)}"${dis}></label>${puedeEditar && !cer ? '<button type="button" class="btn-mini" id="cp-tcp" title="Dólar blue promedio (entre comprador y vendedor) de Compras del día de la fecha de liquidación, o del último día anterior con dato. Podés ajustarlo a mano.">Proponer TC del día</button>' : ''}
        <label>Ajuste en USD<input id="cp-aj" size="9" inputmode="decimal" value="${esc(f.ajuste)}"${dis} title="Dólares que se suman a la facturación del mes, por ejemplo los de meses impagos anteriores"></label>
        ${puedeEditar && !cer ? '<button type="button" class="btn" id="cp-guardar">Guardar el mes</button> <button type="button" class="btn sec" id="cp-cerrar" title="Una vez cerrado, el mes no se puede modificar">Cerrar el mes</button>' : ''} <button type="button" class="btn sec" id="cp-xlsx">Exportar la tabla a Excel</button></div>
        <p class="nota" style="margin-bottom:0">Copar de cada persona = coeficiente de su categoría × (facturación proyectada del mes en USD + ajuste) × tipo de cambio. El redondeo a miles lo hace Tango sobre el total no remunerativo de cada persona. Neuquén no usa este cálculo (son importes fijos por legajo).</p></div></div>`;
      pintarCalcTabla();
    }
    function resultado() {
      const f = est.form, tc = numPlano(f.tc), aj = numPlano(f.ajuste), cf = new Set(Object.keys(est.coefs).map(C.clave));
      // La categoría de copar de cada persona es SIEMPRE su categoría de efectivo de la pantalla Categorías. No se usa el padrón de Tango como reemplazo:
      // a los operarios (jornaleros activos del mes) que no tengan categoría de efectivo con coeficiente se los lista para revisar (no se les calcula copar hasta que se corrija).
      const personas = [], revisar = [], excluidos = [];
      for (const e of est.emp) {
        if (e.activo === false) continue;
        if (PE && PE.grupoDe(e, est.cats) === 'operario_nqn') continue;   // Neuquén tiene su propio análisis: no se mezcla con los operarios
        const smo = est.sinMes && est.sinMes.get(est.mes + '|' + Number(e.legajo));
        if (smo !== undefined) { excluidos.push({ legajo: e.legajo, nombre: e.nombre, motivo: smo, mes: true }); continue; }   // sin copar SOLO este mes (licencia larga, etc.)
        if (est.noAplica && est.noAplica.has(Number(e.legajo))) { excluidos.push({ legajo: e.legajo, nombre: e.nombre, motivo: est.noAplica.get(Number(e.legajo)) }); continue; }   // «no aplica» manda sobre la categoría
        const cod = String(e.categoria_efectivo || '').toUpperCase(), d = cod ? (est.descCat || new Map()).get(cod) : null;
        if (d && cf.has(C.clave(d))) { personas.push({ legajo: e.legajo, categoria: d }); continue; }
        // solo se avisa de jornaleros ACTIVOS en el mes: no de mensualizados ni de quien ya se fue (egreso antes del mes) o todavía no había entrado (alta posterior)
        if (e.tipo_pago === 'mensualizado') continue;
        const ini = est.mes + '-01', fin = est.mes + '-31', alta = String(e.ultima_alta || e.alta_tango || '').slice(0, 10), egr = String(e.fecha_egreso || '').slice(0, 10);
        if ((egr && egr < ini) || (alta && alta > fin)) continue;
        if (PE && PE.grupoDe(e, est.cats) === 'operario') revisar.push({ legajo: e.legajo, nombre: e.nombre, motivo: !cod ? 'no tiene categoría de efectivo' : !d ? 'su categoría de efectivo «' + cod + '» no está en el catálogo' : 'la categoría «' + d + '» no tiene coeficiente cargado' });
      }
      est.revisar = revisar; est.excluidos = excluidos;
      return C.calcular({ filas: est.base, mes: est.mes, estado: f.estado, tc: Number.isNaN(tc) ? null : tc, ajusteUsd: Number.isNaN(aj) ? 0 : aj, coefs: est.coefs, personas });
    }
    function pintarCalcTabla() {
      const r = resultado(), nom = new Map(est.emp.map(e => [e.legajo, e.nombre])), liqTotal = [...est.liq.values()].reduce((s, x) => s + x, 0);
      $('cp-res').innerHTML = `<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7"><b>Base:</b> USD ${usd(r.baseUsd)}${r.tc ? ' × $ ' + usd(r.tc) + ' = $ ' + ars(r.baseArs) : ' · <i>falta el tipo de cambio</i>'}${est.form.estado === 'impago' ? ' · <b>mes impago: no se liquida</b>' : ''}<br>
        <b>Copar de operarios:</b> $ ${ars(r.total)} · <b>redondeado a miles:</b> $ ${ars(r.totalRedondeado)} · <b>Liquidado en Tango:</b> ${est.liq.size ? '$ ' + ars(liqTotal) + ' · <b>diferencia:</b> $ ' + ars(r.total - liqTotal) : '<i>no hay liquidación importada de este mes</i>'}
        ${!Object.keys(est.coefs).length ? '<br><span style="color:#a15c00">⚠ Cargá los coeficientes en la pestaña Coeficientes.</span>' : ''}${!r.baseUsd ? '<br><span style="color:#a15c00">⚠ No hay facturación proyectada para este mes (pestaña Proyección de facturación).</span>' : ''}</div></div>`
        + (est.revisar && est.revisar.length ? '<div class="est mal" style="margin-top:10px"><b>Revisar (' + est.revisar.length + '):</b> estos operarios no entran en el cálculo hasta que se corrija su categoría de efectivo en Categorías o se cargue el coeficiente en la pestaña Coeficientes.<br>' + est.revisar.map(x => esc(x.legajo + ' · ' + x.nombre + ': ' + x.motivo) + (puedeEditar ? ' <button type="button" class="btn-mini" data-noap="' + x.legajo + '" title="No le corresponde copar de operarios (baja, mensualizado…): deja de avisarse">No aplica</button>' : '')).join('<br>') + '</div>' : '')
        + '';
      // Toda la nómina del mes en la tabla: lo que no cobra copar queda tachado, en cero y con la casilla destildada (se vuelve a tildar para habilitarlo).
      const porLeg = new Map(r.filas.map(x => [Number(x.legajo), x])), exc = new Map((est.excluidos || []).map(x => [Number(x.legajo), x])), rev = new Map((est.revisar || []).map(x => [Number(x.legajo), x]));
      const filas = est.emp.filter(e => porLeg.has(Number(e.legajo)) || exc.has(Number(e.legajo)) || rev.has(Number(e.legajo))).map(e => {
        const lg = Number(e.legajo), x = porLeg.get(lg), ex = exc.get(lg), rv = rev.get(lg), cod = String(e.categoria_efectivo || '').toUpperCase(), liq = est.liq.has(e.legajo) ? est.liq.get(e.legajo) : null;
        const estado = x ? 'cobra' : ex ? (ex.mes ? 'sinmes' : 'noaplica') : 'revisar', motivo = ex ? ex.motivo || '' : rv ? rv.motivo : '';
        return { legajo: lg, persona: e.nombre || '(sin padrón)', categoria: x ? x.categoria : (est.descCat || new Map()).get(cod) || '—', coef: x ? x.coef : 0, importe: x ? x.importe : 0, redondeado: x ? x.redondeado : 0, liq, cobra: !!x, estado, motivo };
      }).sort((p, q) => p.legajo - q.legajo);
      const cols = [...(puedeEditar ? [{ k: 'acc', titulo: 'Cobra\ncopar', cls: 'izq', sticky: true, min: 52, texto: f => (f.cobra ? 'Sí' : 'No'), html: f => '<input type="checkbox" data-cobra="' + f.legajo + '" data-estado="' + f.estado + '"' + (f.cobra ? ' checked' : '') + (cerrado(est.mes) ? ' disabled' : '') + ' title="' + (f.cobra ? 'Cobra copar. Destildá para que no cobre este mes (licencia larga, etc.).' : f.estado === 'noaplica' ? 'Marcado «no aplica» (vale para todos los meses). Tildá para habilitarlo.' : f.estado === 'sinmes' ? 'Sin copar este mes' + (f.motivo ? ': ' + esc(f.motivo) : '') + '. Tildá para habilitarlo.' : 'No tiene copar calculado: ' + esc(f.motivo)) + '">', valor: f => (f.cobra ? 1 : 0) }] : []),
        { k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 50, texto: f => String(f.legajo), valor: f => f.legajo }, { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 116, texto: f => corto(f.persona), html: f => '<span title="' + esc(f.legajo + ' · ' + f.persona + (f.cobra ? '' : f.estado === 'noaplica' ? ' — no aplica' : f.estado === 'sinmes' ? ' — sin copar este mes' + (f.motivo ? ': ' + f.motivo : '') : ' — ' + f.motivo)) + '">' + esc(corto(f.persona)) + (f.cobra ? '' : f.estado === 'revisar' ? ' ⚠' : ' ⊘') + '</span>', valor: f => f.persona },
        { k: 'cat', titulo: 'Categoría de copar', cls: 'izq', min: 150, texto: f => f.categoria }, { k: 'coef', titulo: 'Coef.', tipo: 'n', min: 64, texto: f => (f.coef * 100).toLocaleString('es-AR', { maximumFractionDigits: 4 }) + ' %', valor: f => f.coef },
        { k: 'imp', titulo: 'Copar', tipo: 'n', min: 92, texto: f => ars(f.importe), valor: f => f.importe }, { k: 'red', titulo: 'Redondeado\na miles', tipo: 'n', min: 96, texto: f => ars(f.redondeado), valor: f => f.redondeado }, { k: 'liq', titulo: 'Liquidado\nen Tango', tipo: 'n', min: 92, texto: f => (f.liq == null ? '' : ars(f.liq)), valor: f => f.liq || 0 },
        { k: 'dif', titulo: 'Diferencia', tipo: 'n', min: 84, texto: f => (f.liq == null ? '' : ars(f.importe - f.liq)), valor: f => (f.liq == null ? 0 : f.importe - f.liq) }];
      cols.forEach(c => { c.fijo = true; });
      est.grid = Tabla.crear({ el: $('cp-tabla'), id: 'copar-calculo-v2', columnas: cols, esc, compacta: true, filaAttrs: f => (!f.cobra ? 'style="text-decoration:line-through;color:#8b8b8b"' : f.liq != null && Math.abs(f.importe - f.liq) > 1 ? 'style="background:#fbf6e6"' : ''), vacio: 'No hay operarios con categoría de copar. Revisá las categorías y los coeficientes.',
        pie: rows => ['', 'TOTAL · ' + rows.filter(f => f.cobra).length + ' pers. con copar (' + rows.length + ' en nómina)', '', '', ars(rows.reduce((s, f) => s + f.importe, 0)), ars(rows.reduce((s, f) => s + f.redondeado, 0)), ars(rows.reduce((s, f) => s + (f.liq || 0), 0)), ars(rows.reduce((s, f) => s + (f.liq == null ? 0 : f.importe - f.liq), 0))] });
      est.grid.render(filas);
    }
    async function proponerTc() {
      const fecha = $('cp-fecha').value; if (!fecha) return msg('Elegí la fecha de liquidación.', 'er'); msg('Consultando Compras…');
      const { data, error } = await sb.rpc('rrhh_tc_blue_dia', { p_fecha: fecha });
      if (error) return msg('No pude leer el tipo de cambio: ' + error.message + ' (¿se corrió sql/rrhh_19_copar_cierre_y_tc_promedio.sql?). Cargalo a mano.', 'er');
      if (!data || !data.valor) return msg('Compras no tiene dólar blue en los 10 días anteriores a ' + dmy(fecha) + '. Cargalo a mano.', 'av');
      $('cp-tc').value = String(data.valor).replace('.', ','); est.form.tc = $('cp-tc').value; est.form.tcFuente = 'blue promedio ' + dmy(data.fecha); pintarCalcTabla();
      msg('Dólar blue promedio del ' + dmy(data.fecha) + ': $ ' + data.valor + (data.compra && data.venta ? ' (comprador ' + data.compra + ', vendedor ' + data.venta + ')' : '') + '. Es una propuesta: ajustala si hace falta y guardá el mes.', 'ok');
    }
    async function guardarMes(cierra) {
      const f = est.form, tc = numPlano(f.tc), aj = numPlano(f.ajuste); if (Number.isNaN(tc) || Number.isNaN(aj) || (tc != null && tc <= 0)) return msg('Revisá el tipo de cambio y el ajuste: tienen que ser números.', 'er');
      if (cierra) {
        if (f.estado === 'liquida' && !tc) return msg('Para cerrar un mes que se liquida hace falta el tipo de cambio.', 'er');
        if (!window.confirm('Se cierra ' + mmy(est.mes) + ': después NO se puede modificar (ni el tipo de cambio, ni el ajuste, ni la proyección de ese mes). ¿Cerrar el mes?')) return;
      }
      const fila = { mes: est.mes, estado: f.estado, tc, tc_fuente: tc == null ? null : (f.tcFuente || 'manual'), ajuste_usd: aj == null ? 0 : aj, actualizado_en: new Date().toISOString() };
      if (cierra) Object.assign(fila, { cerrado: true, cerrado_en: new Date().toISOString(), cerrado_por: est.uid || null });
      const { error } = await sb.from('rrhh_copar_mes').upsert(fila, { onConflict: 'mes' });
      if (error) return msg('No pude guardar: ' + error.message + (/row-level|policy/i.test(error.message) ? ' (¿el mes ya está cerrado?)' : ''), 'er'); est.form = null; await cargar(); msg('Mes ' + mmy(est.mes) + (cierra ? ' cerrado.' : ' guardado.'), 'ok');
    }

    /* ---------------- proyección de facturación (tal cual el Excel: renglones × meses) ---------------- */
    const mesCorto = m => { const [y, mm] = m.split('-'); return ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(mm) - 1] + '/' + y.slice(2); };
    const sumaMes = (a, b) => { const [y, m] = a.split('-').map(Number), d = new Date(y, m - 1 + b, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
    const fmtArs = n => (n == null || !isFinite(n) ? '' : '$ ' + Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    const kl = (p, c) => p + '\u0001' + c, totalDe = (p, c) => est.lineasTot.get(kl(p, c)), sumaLinea = l => [...l.celdas.values()].reduce((a, b) => a + b, 0);
    const usdMes = m => C.baseUsd(est.base, m, (est.meses.get(m) || {}).ajuste_usd);
    function rangoMeses() { const ms = est.base.map(f => f.mes).concat([mesHoy]).sort(), out = []; for (let m = ms[0]; m <= ms[ms.length - 1]; m = sumaMes(m, 1)) out.push(m); return out; }
    function renglones() {
      const m = new Map(); for (const f of est.base) { const k = kl(f.proyecto, f.concepto); if (!m.has(k)) m.set(k, { proyecto: f.proyecto, concepto: f.concepto, orden: f.orden == null ? 9999 : f.orden, f_inicio: f.f_inicio || null, celdas: new Map() }); const r = m.get(k); r.celdas.set(f.mes, Number(f.usd)); if (f.f_inicio && !r.f_inicio) r.f_inicio = f.f_inicio; }
      return [...m.values()].sort((a, b) => a.orden - b.orden || a.proyecto.localeCompare(b.proyecto) || a.concepto.localeCompare(b.concepto));
    }
    const usdInput = (attrs, valor) => '<input type="text" inputmode="decimal" style="width:100%;box-sizing:border-box;text-align:right" ' + attrs + ' value="' + esc(valor == null ? '' : C.fmtUsd(valor)) + '">';
    function textoControl(l) {
      const c = C.controlLinea(totalDe(l.proyecto, l.concepto), sumaLinea(l));
      const corto = x => Math.abs(x).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return c.estado === 'ok' ? ['✓ coincide', '#587848', 'El total coincide con la suma de los meses'] : c.estado === 'sin_total' ? ['Sin total', '#94917f', 'Cargá el TOTAL del contrato para poder controlarlo'] : c.estado === 'falta' ? ['Falta ' + corto(c.dif), '#a15c00', 'Faltan ' + C.fmtUsd(c.dif) + ' para llegar al TOTAL'] : ['Pasa ' + corto(c.dif), '#b5563f', 'Los meses se pasan ' + C.fmtUsd(-c.dif) + ' del TOTAL'];
    }
    const estadoMes = m => { const r = est.meses.get(m) || {}; return r.cerrado ? '🔒 Cerrado' : r.estado === 'impago' ? 'Impago' : r.tc != null ? 'Guardado' : 'Abierto'; };
    function refrescarPie() {
      const set = (sel, txt) => document.querySelectorAll(sel).forEach(e => { e.textContent = txt; });
      rangoMeses().forEach(m => { const u = usdMes(m), tc = (est.meses.get(m) || {}).tc; set('[data-fu="' + m + '"]', C.fmtUsd(u)); set('[data-fa="' + m + '"]', tc == null ? '' : fmtArs(u * Number(tc))); set('[data-fe="' + m + '"]', estadoMes(m)); });
      set('[data-gt]', C.fmtUsd([...est.lineasTot.values()].reduce((a, b) => a + Number(b), 0)));
      (est.lineas || []).forEach((l, i) => { const [t, c, tip] = textoControl(l); document.querySelectorAll('[data-ctl="' + i + '"]').forEach(e => { e.textContent = t; e.style.color = c; e.title = tip; }); });
    }
    function pintarBase() {
      const meses = rangoMeses();
      $('cp-form').innerHTML = (puedeEditar ? `<div class="card"><div class="card-h"><h3>Cargar la proyección de facturación</h3></div><div class="card-b"><div class="barra"><label>Excel de base de cálculo (hoja COPAR)<input type="file" id="cp-file" accept=".xlsx,.xls"></label></div>
        <div class="est" id="cp-prev" style="margin:8px 0"></div><div class="barra" id="cp-acc" hidden><button type="button" class="btn" id="cp-importar">Importar (reemplaza lo de los meses abiertos)</button></div>
        <p class="nota" style="margin-bottom:0">Es la proyección de cómo se factura cada proyecto, en dólares y por mes (a futuro saldrá de ventas). <b>Los meses cerrados no se modifican</b>. En la tabla podés corregir los importes de los meses abiertos escribiendo un <b>monto</b> (230.000,00) o un <b>porcentaje del TOTAL</b> del renglón (25%). La columna «Control» compara el TOTAL de cada renglón con la suma de sus meses.</p></div></div>
        <div class="card"><div class="card-h"><h3>Agregar un renglón</h3></div><div class="card-b"><div class="barra"><label>Proyecto<input id="ba-pro" list="ba-dl" autocomplete="off" size="26" placeholder="PL… o IF…"></label><datalist id="ba-dl">${[...new Set(est.base.map(f => f.proyecto))].map(p => '<option value="' + esc(p) + '"></option>').join('')}</datalist>
          <label>Concepto<input id="ba-con" list="ba-dc" size="18" placeholder="Contrato Original"></label><datalist id="ba-dc">${[...new Set(est.base.map(f => f.concepto))].map(p => '<option value="' + esc(p) + '"></option>').join('')}</datalist>
          <label>TOTAL del contrato (USD)<input id="ba-tot" size="14" inputmode="decimal"></label><label>Mes<input type="month" id="ba-mes" value="${mesHoy}"></label><label>Importe del mes (USD o %)<input id="ba-usd" size="14" inputmode="decimal"></label><button type="button" class="btn sec" id="ba-add">Agregar</button></div></div></div>` : '<div class="est av">Tu usuario puede ver la proyección pero no cargarla.</div>');
      $('cp-res').innerHTML = ''; $('cp-tabla').innerHTML = '<div id="cp-td"></div>';
      est.lineas = renglones();
      const dos = txt => '<span style="white-space:normal;line-height:1.15;display:block;max-height:2.35em;overflow:hidden">' + esc(txt) + '</span>';   // el nombre completo en hasta dos líneas
      const cols = [{ k: 'pro', titulo: 'PROYECTO', cls: 'izq', sticky: true, min: 148, texto: f => f.proyecto, html: f => dos(f.proyecto) }, { k: 'con', titulo: 'CONCEPTO', cls: 'izq', sticky: true, min: 112, texto: f => f.concepto, html: f => dos(f.concepto) },
        { k: 'fi', titulo: 'F.\nINICIO', cls: 'izq', sticky: true, min: 74, texto: f => (f.f_inicio ? f.f_inicio.slice(8, 10) + '/' + f.f_inicio.slice(5, 7) + '/' + f.f_inicio.slice(2, 4) : ''), valor: f => f.f_inicio || '' },
        { k: 'tot', titulo: 'TOTAL\nUSD', tipo: 'n', sticky: true, min: 130, texto: f => C.fmtUsd(totalDe(f.proyecto, f.concepto)), valor: f => totalDe(f.proyecto, f.concepto) || 0, html: f => (puedeEditar ? usdInput('data-tot="' + est.lineas.indexOf(f) + '"', totalDe(f.proyecto, f.concepto), 114) : esc(C.fmtUsd(totalDe(f.proyecto, f.concepto)))) },
        { k: 'ctl', titulo: 'CONTROL', cls: 'izq', sticky: true, min: 112, texto: f => textoControl(f)[0], valor: f => textoControl(f)[0], html: f => { const [t, c, tip] = textoControl(f); return '<span data-ctl="' + est.lineas.indexOf(f) + '" title="' + esc(tip) + '" style="color:' + c + ';font-weight:600">' + esc(t) + '</span>'; } }];
      meses.forEach(m => cols.push({ k: 'm_' + m, titulo: mesCorto(m) + (cerrado(m) ? '\n🔒 cerrado' : ''), tipo: 'n', min: 136, texto: f => (f.celdas.has(m) ? C.fmtUsd(f.celdas.get(m)) : ''), valor: f => f.celdas.get(m) || 0,
        html: f => (cerrado(m) || !puedeEditar ? esc(f.celdas.has(m) ? C.fmtUsd(f.celdas.get(m)) : '') : usdInput('data-cel="' + est.lineas.indexOf(f) + '|' + m + '"', f.celdas.get(m), 120)) }));
      cols.forEach(c => { c.fijo = true; });
      const etq = txt => '<b style="white-space:normal;line-height:1.15;display:block">' + esc(txt) + '</b>';
      const pie = () => [
        [etq('SUMATORIA MENSUAL USD'), '', '', '<b data-gt></b>', '', ...meses.map(m => '<b data-fu="' + m + '">' + C.fmtUsd(usdMes(m)) + '</b>')],
        [etq('T.C.'), '', '', '', '', ...meses.map(m => { const r = est.meses.get(m) || {}; return cerrado(m) || !puedeEditar ? esc(r.tc == null ? '' : fmtArs(Number(r.tc))) : '<input type="text" inputmode="decimal" style="width:100%;box-sizing:border-box;text-align:right" data-tcm="' + m + '" value="' + esc(r.tc == null ? '' : fmtArs(Number(r.tc))) + '">'; })],
        [etq('BASE DE CÁLCULO COPAR ($)'), '', '', '', '', ...meses.map(m => { const r = est.meses.get(m) || {}; return '<b data-fa="' + m + '">' + (r.tc == null ? '' : fmtArs(usdMes(m) * Number(r.tc))) + '</b>'; })],
        [etq('ESTADO'), '', '', '', '', ...meses.map(m => '<span data-fe="' + m + '">' + estadoMes(m) + '</span>')]];
      est.gridB = Tabla.crear({ el: $('cp-td'), id: 'copar-proyeccion-v2', columnas: cols, esc, compacta: true, vacio: 'Todavía no hay proyección cargada.', pie }); est.gridB.render(est.lineas);
      refrescarPie();
    }
    const reponer = () => setTimeout(pintarBase, 0);   // se repinta fuera del evento del campo (si no, el navegador se queja al sacar el campo que tiene el foco)
    async function guardarLinea(proyecto, concepto, total) {
      if (total == null) { const { error } = await sb.from('rrhh_copar_linea').delete().eq('proyecto', proyecto).eq('concepto', concepto); if (error) return error; est.lineasTot.delete(kl(proyecto, concepto)); return null; }
      const { error } = await sb.from('rrhh_copar_linea').upsert({ proyecto, concepto, total_usd: total, actualizado_en: new Date().toISOString() }, { onConflict: 'proyecto,concepto' }); if (!error) est.lineasTot.set(kl(proyecto, concepto), total); return error;
    }
    async function editarTotal(t) {
      const l = est.lineas[Number(t.dataset.tot)], v = C.parseUsd(t.value); if (Number.isNaN(v)) { msg('Ese total no es un número.', 'er'); return reponer(); }   // un ajuste puede ser negativo
      const error = await guardarLinea(l.proyecto, l.concepto, v === 0 ? null : v); if (error) { msg('No pude guardar el total: ' + error.message + ' ¿Se corrió sql/rrhh_20_copar_total_contrato.sql?', 'er'); return reponer(); }
      t.value = v ? C.fmtUsd(v) : ''; msg(''); refrescarPie();
    }
    async function editarTc(t) {
      const mes = t.dataset.tcm; if (cerrado(mes)) { msg('Ese mes está cerrado: no se puede modificar.', 'er'); return reponer(); }
      const v = C.parseUsd(t.value); if (Number.isNaN(v) || (v != null && v <= 0)) { msg('El tipo de cambio tiene que ser un número mayor que 0.', 'er'); return reponer(); }
      const { error } = await sb.from('rrhh_copar_mes').upsert({ mes, tc: v, tc_fuente: v == null ? null : 'manual', actualizado_en: new Date().toISOString() }, { onConflict: 'mes' }); if (error) { msg('No pude guardar el tipo de cambio: ' + error.message, 'er'); return reponer(); }
      const r = est.meses.get(mes); if (r) { r.tc = v; r.tc_fuente = v == null ? null : 'manual'; } else est.meses.set(mes, { mes, estado: 'liquida', tc: v, tc_fuente: v == null ? null : 'manual', ajuste_usd: 0, cerrado: false });
      t.value = v == null ? '' : fmtArs(v); msg(''); refrescarPie();
    }
    async function editarCelda(t) {
      const [i, mes] = t.dataset.cel.split('|'), l = est.lineas[Number(i)], tot = totalDe(l.proyecto, l.concepto), esPct = /%\s*$/.test(t.value), v = C.parseUsd(t.value, tot);
      if (cerrado(mes)) { msg('Ese mes está cerrado: no se puede modificar.', 'er'); return reponer(); }
      if (Number.isNaN(v)) { msg(esPct && !tot ? 'Para cargar un porcentaje primero cargá el TOTAL del renglón.' : 'Ese importe no es un número.', 'er'); return reponer(); }
      const clave = f => f.proyecto === l.proyecto && f.concepto === l.concepto && f.mes === mes;
      if (v == null || v === 0) {
        const { error } = await sb.from('rrhh_copar_base').delete().eq('proyecto', l.proyecto).eq('concepto', l.concepto).eq('mes', mes); if (error) { msg('No pude borrar: ' + error.message, 'er'); return reponer(); }
        est.base = est.base.filter(f => !clave(f)); l.celdas.delete(mes); t.value = '';
      } else {
        const fila = { proyecto: l.proyecto, concepto: l.concepto, mes, usd: v, orden: l.orden === 9999 ? null : l.orden, f_inicio: l.f_inicio, actualizado_en: new Date().toISOString() };
        const { error } = await sb.from('rrhh_copar_base').upsert(fila, { onConflict: 'proyecto,concepto,mes' }); if (error) { msg('No pude guardar: ' + error.message, 'er'); return reponer(); }
        const e = est.base.find(clave); if (e) e.usd = fila.usd; else est.base.push({ ...fila }); l.celdas.set(mes, fila.usd); t.value = C.fmtUsd(v);
      }
      msg(esPct && v ? 'Se cargó ' + C.fmtUsd(v) + ' (el porcentaje sobre el TOTAL del renglón).' : ''); refrescarPie();
    }
    async function agregarRenglon() {
      const pro = $('ba-pro').value.trim(), con = $('ba-con').value.trim(), mes = $('ba-mes').value, tot = C.parseUsd($('ba-tot').value), v = C.parseUsd($('ba-usd').value, Number.isNaN(tot) ? null : tot);
      if (!pro || !con) return msg('Completá el proyecto y el concepto.', 'er'); if (!/^\d{4}-\d{2}$/.test(mes)) return msg('Elegí el mes.', 'er'); if (Number.isNaN(tot)) return msg('El TOTAL del contrato no es un número.', 'er');
      if (v == null || Number.isNaN(v) || v === 0) return msg('Escribí el importe del mes en USD (o en %, si cargaste el TOTAL).', 'er'); if (cerrado(mes)) return msg('Ese mes está cerrado: no se puede modificar.', 'er');
      const ord = est.base.find(f => f.proyecto === pro && f.concepto === con), orden = ord && ord.orden != null ? ord.orden : Math.max(0, ...est.base.map(f => f.orden || 0)) + 1;
      const { error } = await sb.from('rrhh_copar_base').upsert({ proyecto: pro, concepto: con, mes, usd: v, orden, f_inicio: ord ? ord.f_inicio : null, actualizado_en: new Date().toISOString() }, { onConflict: 'proyecto,concepto,mes' });
      if (error) return msg('No pude guardar: ' + error.message, 'er'); if (tot) { const e2 = await guardarLinea(pro, con, tot); if (e2) msg('El renglón se guardó pero no el TOTAL: ' + e2.message, 'av'); }
      await cargar(); est.tab = 'base'; pintar(); msg('Renglón guardado.', 'ok');
    }
    async function leerArchivo(file) {
      const $p = $('cp-prev'); est.lec = null; $('cp-acc').hidden = true; $p.className = 'est'; $p.textContent = 'Leyendo…';
      try {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', sheetRows: 80 }); let r = null;
        for (const n of [...wb.SheetNames].sort((a, b) => (/copar/i.test(b) ? 1 : 0) - (/copar/i.test(a) ? 1 : 0))) { const x = C.leerBase(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, range: 'A1:BZ80' })); if (!x.errores.length) { r = x; break; } }
        if (!r) { $p.className = 'est mal'; $p.textContent = 'No encontré la hoja COPAR con el formato esperado (PROYECTO, CONCEPTO y una columna por mes).'; return; }
        est.lec = r; const ms = [...new Set(r.filas.map(f => f.mes))].sort(), ign = r.filas.filter(f => cerrado(f.mes)).length;
        const sumas = new Map(); r.filas.forEach(f => sumas.set(kl(f.proyecto, f.concepto), (sumas.get(kl(f.proyecto, f.concepto)) || 0) + f.usd));
        const malos = r.totales.filter(t => C.controlLinea(t.total_usd, sumas.get(kl(t.proyecto, t.concepto)) || 0).estado !== 'ok'); $p.className = 'est ' + (r.avisos.length || ign || malos.length ? 'av' : 'ok');
        $p.textContent = r.filas.length + ' renglones · ' + new Set(r.filas.map(f => f.proyecto)).size + ' proyectos · ' + mmy(ms[0]) + ' a ' + mmy(ms[ms.length - 1]) + '.' + (ign ? ' ' + ign + ' son de meses cerrados y se van a ignorar.' : '') + (malos.length ? ' Control: ' + malos.length + ' renglón(es) no coinciden con su TOTAL (' + malos.slice(0, 3).map(t => t.proyecto + ' / ' + t.concepto).join('; ') + ').' : ' Control: todos los renglones coinciden con su TOTAL.') + ' ' + r.avisos.slice(0, 3).join(' '); $('cp-acc').hidden = false;
      } catch (e) { $p.className = 'est mal'; $p.textContent = 'No pude leer el Excel: ' + e.message; }
    }
    async function importarBase() {
      const r = est.lec; if (!r) return; const filas = r.filas.filter(f => !cerrado(f.mes)), cerr = [...est.meses.values()].filter(m => m.cerrado).map(m => m.mes);
      if (!window.confirm('Se reemplaza la proyección de los meses abiertos por los ' + filas.length + ' renglones del archivo (' + (r.filas.length - filas.length) + ' de meses cerrados se ignoran). ¿Seguir?')) return; $('cp-importar').disabled = true;
      try {
        const d = cerr.length ? await sb.from('rrhh_copar_base').delete().not('mes', 'in', '(' + cerr.join(',') + ')') : await sb.from('rrhh_copar_base').delete().gte('id', 0); if (d.error) throw new Error(d.error.message);
        for (let i = 0; i < filas.length; i += 200) { const { error } = await sb.from('rrhh_copar_base').insert(filas.slice(i, i + 200)); if (error) throw new Error(error.message); }
        if (r.totales.length) { const { error } = await sb.from('rrhh_copar_linea').upsert(r.totales.map(t => ({ ...t, actualizado_en: new Date().toISOString() })), { onConflict: 'proyecto,concepto' }); if (error) msg('La proyección se cargó pero no los TOTALES: ' + error.message + ' ¿Se corrió sql/rrhh_20_copar_total_contrato.sql?', 'av'); }
      } catch (e) { $('cp-importar').disabled = false; return msg('No pude guardar: ' + e.message, 'er'); }
      est.lec = null; await cargar(); msg(filas.length + ' renglones cargados.', 'ok');
    }

    /* ---------------- coeficientes ---------------- */
    function pintarCoef() {
      const cats = Object.keys(est.coefs).sort(); est.coefEd = Object.fromEntries(cats.map(c => [c, est.coefs[c]]));
      $('cp-form').innerHTML = puedeEditar ? `<div class="card"><div class="card-b"><div class="barra"><label>Categoría de Tango (como figura en el legajo)<input id="cf-cat" size="26" placeholder="p. ej. Oficiales"></label><label>Coeficiente (%)<input id="cf-val" size="8" inputmode="decimal" placeholder="p. ej. 0,03"></label><button type="button" class="btn" id="cf-add">Agregar o actualizar</button></div>
        <p class="nota" style="margin-bottom:0">El coeficiente es el porcentaje de la base que cobra cada persona de la categoría. En Tango (tabla COPOPE) el mismo valor se guarda multiplicado por 10.000 (0,075 % = 7,5).</p></div></div>` : '';
      $('cp-res').innerHTML = '';
      const cols = [{ k: 'cat', titulo: 'Categoría', cls: 'izq', sticky: true, min: 220, texto: f => f.categoria }, { k: 'coef', titulo: 'Coeficiente', tipo: 'n', min: 110, texto: f => (f.coef * 100).toLocaleString('es-AR', { maximumFractionDigits: 4 }) + ' %', valor: f => f.coef },
        { k: 'tg', titulo: 'En Tango\n(×10.000)', tipo: 'n', min: 100, texto: f => (f.coef * 10000).toLocaleString('es-AR', { maximumFractionDigits: 4 }), valor: f => f.coef }]; cols.forEach(c => { c.fijo = true; });
      $('cp-tabla').innerHTML = '<div id="cp-tc2"></div>'; Tabla.crear({ el: $('cp-tc2'), id: 'copar-coef-v1', columnas: cols, esc, compacta: true, vacio: 'Todavía no hay coeficientes cargados.' }).render(cats.map(c => ({ categoria: c, coef: est.coefs[c] })));
    }
    async function agregarCoef() {
      const cat = $('cf-cat').value.trim(), v = numPlano($('cf-val').value); if (!cat) return msg('Escribí la categoría.', 'er'); if (v == null || Number.isNaN(v) || v < 0) return msg('El coeficiente tiene que ser un número de 0 en adelante.', 'er');
      const { error } = await sb.from('rrhh_copar_coef').upsert({ categoria: cat, coef: v / 100, actualizado_en: new Date().toISOString() }, { onConflict: 'categoria' }); if (error) return msg('No pude guardar: ' + error.message, 'er');
      await cargar(); est.tab = 'coef'; pintar(); msg('Coeficiente guardado.', 'ok');
    }

    /* ---------------- imputación del copar a proyectos ---------------- */
    const noAplicaMes = mes => new Set([...(est.noAplica || new Map()).keys(), ...[...(est.sinMes || new Map()).keys()].filter(k => k.startsWith(mes + '|')).map(k => Number(k.split('|')[1]))]);
    const CI = () => root.RRHHCoparImp, PRY = () => root.RRHHProyectos, IE = () => root.RRHHImputacionExtras;
    const destinosMes = mes => { const m = new Map(); for (const r of est.impRows || []) if (r.mes === mes) m.set(CI().key(r.proyecto, r.concepto), { codigo: r.proyecto_codigo, nombre: r.proyecto_nombre || r.proyecto_codigo }); return m; };
    const mesAnterior = mes => { const [y, m] = mes.split('-').map(Number), d = new Date(y, m - 2, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
    function datosImp(mes) {
      const m = est.meses.get(mes) || {}, ci = CI();
      const cop = ci.coparDelMes({ mes, base: est.base, estado: m.estado || 'liquida', tc: m.tc == null ? null : Number(m.tc), ajusteUsd: Number(m.ajuste_usd) || 0, coefs: est.coefs, emp: est.emp, descCat: est.descCat, noAplica: noAplicaMes(mes), esNqn: e => !!PE && PE.grupoDe(e, est.cats) === 'operario_nqn' });
      const lineas = ci.lineasMes(est.base, mes, Number(m.ajuste_usd) || 0), manual = destinosMes(mes), lista = IE().listaHabilitada(est.habil);
      return { m, cop, lineas, manual, imp: ci.imputar({ lineas, destinos: ci.destinos(lineas, lista, manual), copar: cop.total }) };
    }
    function pintarImp() {
      const ci = CI(), IEx = IE(), PRx = PRY(); if (!ci || !IEx) { $('cp-tabla').innerHTML = '<div class="empty">Falta cargar js/rrhh-copar-imputacion.js.</div>'; return; }
      const cer = cerrado(est.mes), dis = cer || !puedeEditar, lista = IEx.listaHabilitada(est.habil), d = datosImp(est.mes), r = d.imp;
      const opts = mesesLista().map(x => '<option value="' + x + '"' + (x === est.mes ? ' selected' : '') + '>' + mmy(x) + '</option>').join('');
      $('cp-form').innerHTML = '<div class="card"><div class="card-b">' + (cer ? '<div class="est av" style="margin-bottom:8px">🔒 Mes de copar cerrado: la imputación no se puede modificar.</div>' : '')
        + (est.impError ? '<div class="est mal" style="margin-bottom:8px">No pude leer las imputaciones (' + esc(est.impError) + '): ¿corriste <b>sql/rrhh_70_copar_imputacion.sql</b>?</div>' : '')
        + '<div class="barra" style="gap:8px;flex-wrap:wrap"><label>Mes<select id="cp-mes">' + opts + '</select></label>' + ''
        + '<button type="button" class="btn sec" id="ci-xlsx">Exportar a Excel</button></div>'
        + (PRx ? PRx.datalist('ci-dl', lista) : '') + '</div></div>';
      const fmt = n => '$ ' + Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), pc = x => (x * 100).toLocaleString('es-AR', { maximumFractionDigits: 2 }) + ' %';
      $('cp-res').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7"><b>' + mmy(est.mes) + '</b> · <b>Copar de operarios a imputar: ' + fmt(d.cop.total) + '</b> · base del mes USD ' + usd(r.total.usd) + ' · ' + d.lineas.length + ' renglón(es)'
        + (!d.m.tc ? '<br><span style="color:#a15c00">⚠ El mes no está guardado con tipo de cambio (solapa Cálculo del mes): el copar a imputar figura en $ 0.</span>' : '')
        + (d.m.estado === 'impago' ? '<br><span style="color:#a15c00">⚠ El mes está marcado como impago: no se liquida copar.</span>' : '')
        + (r.sin.n ? '<br><span style="color:#8a6a00">⚠ ' + r.sin.n + ' renglón(es) sin proyecto (' + pc(r.sin.pct) + ' del mes · ' + fmt(r.sin.copar) + '): su proyecto no figura en «Proyectos habilitados» (hay que habilitarlo ahí) o es el ajuste del mes (elegí el proyecto a mano).</span>' : (d.lineas.length ? '<br><span style="color:#3d5a1f">✓ Todo asignado.</span>' : ''))
        + '<br><span style="color:#6b6b6b">Cada renglón se imputa al proyecto de facturación con ese mismo nombre (se puede cambiar a mano); el copar se reparte en proporción a los USD de cada renglón. Usa el mes guardado en «Cálculo del mes» (los cambios sin guardar no se tienen en cuenta).</span></div></div>';
      const cdest = [{ k: 'p', titulo: 'Proyecto de destino', cls: 'izq', sticky: true, min: 240, texto: f => (f.clave ? f.clave + ' · ' + f.nombre : 'Sin clasificar'), valor: f => f.clave || '~' },
        { k: 'n', titulo: 'Renglones', tipo: 'n', min: 74, texto: f => String(f.n), valor: f => f.n }, { k: 'u', titulo: 'USD', tipo: 'n', min: 100, texto: f => usd(f.usd), valor: f => f.usd },
        { k: 'pc', titulo: '% del mes', tipo: 'n', min: 84, texto: f => pc(f.pct), valor: f => f.pct }, { k: 'c', titulo: 'Copar a imputar', tipo: 'n', min: 120, texto: f => fmt(f.copar), valor: f => f.copar }];
      const nombreDest = l => (l.destino ? l.destino.codigo + ' · ' + (l.destino.nombre || '') : '');
      const clin = [{ k: 'pro', titulo: 'Proyecto (facturación)', cls: 'izq', sticky: true, min: 190, texto: l => l.proyecto, html: l => '<span title="' + esc(l.proyecto) + '">' + esc(l.proyecto) + '</span>' },
        { k: 'con', titulo: 'Concepto', cls: 'izq', min: 130, texto: l => l.concepto }, { k: 'u', titulo: 'USD', tipo: 'n', min: 100, texto: l => usd(l.usd), valor: l => l.usd },
        { k: 'pc', titulo: '% del mes', tipo: 'n', min: 84, texto: l => pc(l.pct), valor: l => l.pct }, { k: 'c', titulo: 'Copar', tipo: 'n', min: 110, texto: l => fmt(l.copar), valor: l => l.copar },
        { k: 'dest', titulo: 'Proyecto al que se imputa', cls: 'izq', min: 280, texto: l => nombreDest(l) || 'Sin clasificar', valor: l => nombreDest(l) || '~',
          html: l => dis ? (l.destino ? esc(nombreDest(l)) : '<span style="color:#8a6a00">Sin clasificar</span>') : '<input list="ci-dl" data-imp="' + esc(l.key) + '" value="' + esc(l.destino ? (l.destino.nombre || l.destino.codigo) : '') + '" placeholder="' + (l.ajuste ? 'elegí el proyecto' : 'no está en Proyectos habilitados') + '" autocomplete="off" style="width:100%;box-sizing:border-box" title="' + esc((nombreDest(l) || 'Sin clasificar') + (d.manual.has(l.key) ? ' · elegido a mano' : l.destino ? ' · automático (es el mismo proyecto)' : '')) + '">' }];
      cdest.forEach(c => { c.fijo = true; }); clin.forEach(c => { c.fijo = true; });
      $('cp-tabla').innerHTML = '<h3 style="margin:10px 0 6px;font-size:14px">Por proyecto de destino</h3><div id="ci-a" class="es-centro lq-compu"></div><h3 style="margin:16px 0 6px;font-size:14px">Renglones de la proyección del mes</h3><div id="ci-b" class="es-centro lq-compu"></div>';
      est.gridCiA = Tabla.crear({ el: $('ci-a'), id: 'copar-imp-dest-v1', columnas: cdest, esc, compacta: true, vacio: 'No hay renglones en la proyección de este mes.', pie: x => cdest.map(c => (c.k === 'p' ? 'TOTAL' : c.k === 'n' ? String(x.reduce((t, f) => t + f.n, 0)) : c.k === 'u' ? usd(x.reduce((t, f) => t + f.usd, 0)) : c.k === 'pc' ? pc(x.reduce((t, f) => t + f.pct, 0)) : c.k === 'c' ? fmt(x.reduce((t, f) => t + f.copar, 0)) : '')) });
      est.gridCiA.render(r.filas);
      est.impLineas = r.lineas;
      est.gridCiB = Tabla.crear({ el: $('ci-b'), id: 'copar-imp-lineas-v1', columnas: clin, esc, compacta: true, vacio: 'No hay renglones en la proyección de este mes.', pie: x => clin.map(c => (c.k === 'pro' ? 'TOTAL · ' + x.length : c.k === 'u' ? usd(x.reduce((t, f) => t + f.usd, 0)) : c.k === 'pc' ? pc(x.reduce((t, f) => t + f.pct, 0)) : c.k === 'c' ? fmt(x.reduce((t, f) => t + f.copar, 0)) : '')) });
      est.gridCiB.render(r.lineas);
    }
    async function guardarImp(lin, dest) {
      const fila = { mes: est.mes, proyecto: lin.proyecto, concepto: lin.concepto };
      const res = dest ? await sb.from('rrhh_copar_imputacion').upsert({ ...fila, proyecto_codigo: dest.codigo, proyecto_nombre: dest.nombre }, { onConflict: 'mes,proyecto,concepto' }) : await sb.from('rrhh_copar_imputacion').delete().eq('mes', fila.mes).eq('proyecto', fila.proyecto).eq('concepto', fila.concepto);
      if (res.error) throw new Error(res.error.message);
      est.impRows = (est.impRows || []).filter(x => !(x.mes === fila.mes && x.proyecto === fila.proyecto && x.concepto === fila.concepto)); if (dest) est.impRows.push({ ...fila, proyecto_codigo: dest.codigo, proyecto_nombre: dest.nombre });
    }
    async function elegirImp(t) {
      const lin = (est.impLineas || []).find(l => l.key === t.dataset.imp); if (!lin) return;
      const txt = t.value.trim(), lista = IE().listaHabilitada(est.habil), dest = txt ? PRY().valido(txt, lista) : null;
      if (txt && !dest) { msg('«' + txt + '» no es un proyecto habilitado: elegilo de la lista (solapa «Proyectos habilitados» para sumar uno).', 'er'); return pintarImp(); }
      try { await guardarImp(lin, dest); msg(dest ? 'Guardado: ' + lin.proyecto + ' → ' + dest.nombre : 'Se quitó lo elegido a mano: el renglón vuelve a su proyecto automático (si lo tiene).', 'ok'); } catch (e) { msg('No se pudo guardar: ' + e.message, 'er'); }
      pintarImp();
    }
    function exportarImp() {
      const d = datosImp(est.mes), aoa = [['Proyecto (facturación)', 'Concepto', 'USD', '% del mes', 'Copar', 'Código destino', 'Proyecto destino']].concat(d.imp.lineas.map(l => [l.proyecto, l.concepto, l.usd, Math.round(l.pct * 1e6) / 1e6, l.copar, l.destino ? l.destino.codigo : '', l.destino ? l.destino.nombre || '' : '']));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Imputación copar'); XLSX.writeFile(wb, 'imputacion_copar_' + est.mes + '.xlsx');
    }

    function pintar() { document.querySelectorAll('[data-ct]').forEach(b => { b.className = 'btn' + (b.dataset.ct === est.tab ? '' : ' sec'); }); if (est.tab === 'calc') pintarCalc(); else if (est.tab === 'base') pintarBase(); else if (est.tab === 'imp') pintarImp(); else pintarCoef(); }
    $main.addEventListener('change', async ev => {
      const t = ev.target; if (!t.dataset || !t.dataset.cobra || !puedeEditar) return;
      const leg = Number(t.dataset.cobra), estado = t.dataset.estado, k = est.mes + '|' + leg; let r;
      if (!t.checked) {
        const mot = prompt('¿Por qué el legajo ' + leg + ' no cobra copar en ' + mmy(est.mes) + '? (se anota; vale solo para este mes)', 'Licencia larga'); if (mot === null) return pintarCalcTabla();
        const motivo = mot.trim().slice(0, 100); r = await sb.from('rrhh_copar_sin_mes').upsert({ mes: est.mes, legajo: leg, motivo: motivo || null }, { onConflict: 'mes,legajo' }); if (!r.error) est.sinMes.set(k, motivo);
      } else if (estado === 'noaplica') {
        if (!confirm('El legajo ' + leg + ' está marcado «no aplica» para TODOS los meses. ¿Habilitarlo de nuevo?')) return pintarCalcTabla();
        r = await sb.from('rrhh_copar_no_aplica').delete().eq('legajo', leg); if (!r.error) est.noAplica.delete(leg);
      } else { r = await sb.from('rrhh_copar_sin_mes').delete().eq('mes', est.mes).eq('legajo', leg); if (!r.error) est.sinMes.delete(k); }
      if (r.error) { msg('No se pudo guardar: ' + r.error.message + ' (¿corriste sql/rrhh_68 y 72? Un mes de copar cerrado no se modifica).', 'er'); return pintarCalcTabla(); }
      msg(t.checked ? 'Listo: el legajo ' + leg + ' vuelve a cobrar copar en ' + mmy(est.mes) + '.' : 'Listo: el legajo ' + leg + ' no cobra copar en ' + mmy(est.mes) + '. El mes siguiente vuelve a cobrar.', 'ok');
      pintarCalcTabla();
    });
    $main.onclick = async ev => {
      const t = ev.target.closest('[data-ct],button'); if (!t || !$main.contains(t)) return;
      if (t.dataset.ct) { est.tab = t.dataset.ct; msg(''); return pintar(); }
      if ((t.dataset.sinmes || t.dataset.vuelvemes) && puedeEditar) {
        const leg = Number(t.dataset.sinmes || t.dataset.vuelvemes), k = est.mes + '|' + leg; let r;
        if (t.dataset.sinmes) {
          const mot = prompt('¿Por qué el legajo ' + leg + ' no cobra copar en ' + mmy(est.mes) + '? (se anota; vale solo para este mes)', 'Licencia larga'); if (mot === null) return;
          const motivo = mot.trim().slice(0, 100); r = await sb.from('rrhh_copar_sin_mes').upsert({ mes: est.mes, legajo: leg, motivo: motivo || null }, { onConflict: 'mes,legajo' }); if (!r.error) est.sinMes.set(k, motivo);
        } else { r = await sb.from('rrhh_copar_sin_mes').delete().eq('mes', est.mes).eq('legajo', leg); if (!r.error) est.sinMes.delete(k); }
        if (r.error) { msg('No se pudo guardar: ' + r.error.message + ' (¿corriste sql/rrhh_72_copar_sin_mes.sql? Un mes de copar cerrado no se modifica).', 'er'); return; }
        msg(t.dataset.sinmes ? 'Listo: el legajo ' + leg + ' no cobra copar en ' + mmy(est.mes) + '. El mes siguiente vuelve a cobrar.' : 'Listo: el legajo ' + leg + ' vuelve a cobrar copar en ' + mmy(est.mes) + '.', 'ok');
        return pintarCalcTabla();
      }
      if ((t.dataset.noap || t.dataset.vuelve) && puedeEditar) {
        const leg = Number(t.dataset.noap || t.dataset.vuelve), r = t.dataset.noap ? await sb.from('rrhh_copar_no_aplica').upsert({ legajo: leg, motivo: 'no corresponde' }, { onConflict: 'legajo' }) : await sb.from('rrhh_copar_no_aplica').delete().eq('legajo', leg);
        if (r.error) { msg('No se pudo guardar: ' + r.error.message + ' (¿corriste sql/rrhh_68_copar_no_aplica.sql?)', 'er'); return; }
        if (t.dataset.noap) est.noAplica.set(leg, 'no corresponde'); else est.noAplica.delete(leg);
        return pintarCalcTabla();
      }
      if (t.id === 'ci-xlsx') return exportarImp();
      if (t.id === 'cp-xlsx') { const f = est.grid ? est.grid.filtradas() : [], aoa = [['Legajo', 'Persona', 'Categoría de copar', 'Coeficiente', 'Copar', 'Redondeado a miles', 'Liquidado en Tango', 'Diferencia']].concat(f.map(x => [x.legajo, x.persona, x.categoria, x.coef, Math.round(x.importe * 100) / 100, x.redondeado, x.liq == null ? '' : x.liq, x.liq == null ? '' : Math.round((x.importe - x.liq) * 100) / 100])); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Copar operarios'); XLSX.writeFile(wb, 'copar_operarios_' + est.mes + '.xlsx'); return; }
      if (t.id === 'cp-tcp') return proponerTc(); if (t.id === 'cp-guardar') return guardarMes(false); if (t.id === 'cp-cerrar') return guardarMes(true); if (t.id === 'cp-importar') return importarBase(); if (t.id === 'cf-add') return agregarCoef(); if (t.id === 'ba-add') return agregarRenglon();
    };
    $main.onchange = async ev => {
      const t = ev.target;
      if (t.id === 'cp-mes') { est.mes = t.value; est.form = null; await cargar(); return; }
      if (t.id === 'cp-file' && t.files[0]) return leerArchivo(t.files[0]);
      if (t.dataset && t.dataset.imp) return elegirImp(t);
      if (t.dataset && t.dataset.cel) return editarCelda(t);
      if (t.dataset && t.dataset.tot) return editarTotal(t);
      if (t.dataset && t.dataset.tcm) return editarTc(t);
      if (est.form && ['cp-estado', 'cp-fecha', 'cp-tc', 'cp-aj'].includes(t.id)) { const k = { 'cp-estado': 'estado', 'cp-fecha': 'fecha', 'cp-tc': 'tc', 'cp-aj': 'ajuste' }[t.id]; est.form[k] = t.value; if (k === 'tc') est.form.tcFuente = 'manual'; pintarCalcTabla(); }
    };
    await cargar();
  }
  root.RRHHVistaCopar = { montar };
})(typeof self !== 'undefined' ? self : this);
