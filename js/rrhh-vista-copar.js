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
  const ultimoDia = m => { const [y, mm] = m.split('-').map(Number); return m + '-' + pad(new Date(y, mm, 0).getDate()); };
  const diaAnterior = iso => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() - 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Copar: C, Tabla, titulo } = ctx;
    titulo('Copar operarios', 'Coparticipación de operarios sobre la facturación proyectada');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver la copar de operarios hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('costos'), hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { tab: 'calc', base: [], meses: new Map(), coefs: {}, emp: [], liq: new Map(), mes: mesHoy, form: null, lec: null };
    const $ = id => document.getElementById(id);
    $main.innerHTML = `<div class="barra"><button type="button" class="btn" data-ct="calc">Cálculo del mes</button> <button type="button" class="btn sec" data-ct="base">Proyección de facturación</button> <button type="button" class="btn sec" data-ct="coef">Coeficientes</button></div>
      <div class="est" id="cp-msg" style="margin:8px 0"></div><div id="cp-form"></div><div id="cp-res"></div><div id="cp-tabla"></div>`;
    const msg = (t, c) => { const e = $('cp-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    const mesesLista = () => [...new Set([...est.base.map(f => f.mes), ...est.meses.keys(), mesHoy])].sort().reverse();

    async function cargar() {
      try {
        const [base, meses, coef, emp] = await Promise.all([traerTodo(sb, 'rrhh_copar_base', '*', ['mes', 'proyecto', 'concepto']), traerTodo(sb, 'rrhh_copar_mes', '*', ['mes']), traerTodo(sb, 'rrhh_copar_coef', '*', ['categoria']), traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,categoria,activo', ['legajo'])]);
        est.base = base; est.meses = new Map(meses.map(m => [m.mes, m])); est.coefs = Object.fromEntries(coef.map(c => [c.categoria, Number(c.coef)])); est.emp = emp;
        est.liq = new Map(); try { (await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,importe', ['legajo'], { periodo: est.mes, descripcion: 'Coparticipación Ope.' })).forEach(r => est.liq.set(r.legajo, (est.liq.get(r.legajo) || 0) + Number(r.importe))); } catch (e) { /* sin liquidación importada */ }
      } catch (e) { $('cp-tabla').innerHTML = '<div class="empty">No pude cargar: ' + esc(e.message) + '<br>¿Se corrió <code>sql/rrhh_18_copar_operarios.sql</code> en Supabase?</div>'; return; }
      est.form = null; pintar();
    }
    function formDe(mes) { const m = est.meses.get(mes) || {}; return { estado: m.estado || 'liquida', tc: m.tc == null ? '' : String(m.tc).replace('.', ','), tcFuente: m.tc_fuente || '', ajuste: m.ajuste_usd == null ? '' : String(m.ajuste_usd).replace('.', ','), fecha: ultimoDia(mes) }; }

    /* ---------------- cálculo del mes ---------------- */
    function pintarCalc() {
      if (!est.form || est.form.mes !== est.mes) est.form = { ...formDe(est.mes), mes: est.mes };
      const f = est.form, opts = mesesLista().map(m => '<option value="' + m + '"' + (m === est.mes ? ' selected' : '') + '>' + mmy(m) + '</option>').join('');
      $('cp-form').innerHTML = `<div class="card"><div class="card-b"><div class="barra">
        <label>Mes<select id="cp-mes">${opts}</select></label>
        <label>Estado<select id="cp-estado"><option value="liquida"${f.estado === 'liquida' ? ' selected' : ''}>Se liquida</option><option value="impago"${f.estado === 'impago' ? ' selected' : ''}>Impago (no se liquida)</option></select></label>
        <label>Fecha de liquidación<input type="date" id="cp-fecha" value="${f.fecha}"></label>
        <label>Tipo de cambio de cierre<input id="cp-tc" size="9" inputmode="decimal" value="${esc(f.tc)}"></label>${puedeEditar ? '<button type="button" class="btn-mini" id="cp-tcp" title="Dólar blue vendedor de Compras del día anterior a la fecha de liquidación (o el último día anterior con dato). Podés ajustarlo a mano.">Proponer TC</button>' : ''}
        <label>Ajuste en USD<input id="cp-aj" size="9" inputmode="decimal" value="${esc(f.ajuste)}" title="Dólares que se suman a la facturación del mes, por ejemplo los de meses impagos anteriores"></label>
        ${puedeEditar ? '<button type="button" class="btn" id="cp-guardar">Guardar el mes</button>' : ''} <button type="button" class="btn sec" id="cp-xlsx">Exportar la tabla a Excel</button></div>
        <p class="nota" style="margin-bottom:0">Copar de cada persona = coeficiente de su categoría × (facturación proyectada del mes en USD + ajuste) × tipo de cambio. El redondeo a miles lo hace Tango sobre el total no remunerativo de cada persona. Neuquén no usa este cálculo (son importes fijos por legajo).</p></div></div>`;
      pintarCalcTabla();
    }
    function resultado() {
      const f = est.form, tc = numPlano(f.tc), aj = numPlano(f.ajuste), cf = new Set(Object.keys(est.coefs).map(C.clave));
      const personas = est.emp.filter(e => e.activo !== false && e.categoria && cf.has(C.clave(e.categoria))).map(e => ({ legajo: e.legajo, categoria: e.categoria }));
      return C.calcular({ filas: est.base, mes: est.mes, estado: f.estado, tc: Number.isNaN(tc) ? null : tc, ajusteUsd: Number.isNaN(aj) ? 0 : aj, coefs: est.coefs, personas });
    }
    function pintarCalcTabla() {
      const r = resultado(), nom = new Map(est.emp.map(e => [e.legajo, e.nombre])), liqTotal = [...est.liq.values()].reduce((s, x) => s + x, 0);
      $('cp-res').innerHTML = `<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7"><b>Base:</b> USD ${usd(r.baseUsd)}${r.tc ? ' × $ ' + usd(r.tc) + ' = $ ' + ars(r.baseArs) : ' · <i>falta el tipo de cambio</i>'}${est.form.estado === 'impago' ? ' · <b>mes impago: no se liquida</b>' : ''}<br>
        <b>Copar de operarios:</b> $ ${ars(r.total)} · <b>Liquidado en Tango:</b> ${est.liq.size ? '$ ' + ars(liqTotal) + ' · <b>diferencia:</b> $ ' + ars(r.total - liqTotal) : '<i>no hay liquidación importada de este mes</i>'}
        ${!Object.keys(est.coefs).length ? '<br><span style="color:#a15c00">⚠ Cargá los coeficientes en la pestaña Coeficientes.</span>' : ''}${!r.baseUsd ? '<br><span style="color:#a15c00">⚠ No hay facturación proyectada para este mes (pestaña Proyección de facturación).</span>' : ''}</div></div>`;
      const filas = r.filas.map(x => ({ ...x, persona: nom.get(x.legajo) || '(sin padrón)', liq: est.liq.has(x.legajo) ? est.liq.get(x.legajo) : null }));
      const cols = [{ k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 116, texto: f => corto(f.persona), html: f => '<span title="' + esc(f.legajo + ' · ' + f.persona) + '">' + esc(corto(f.persona)) + '</span>', valor: f => f.persona },
        { k: 'cat', titulo: 'Categoría de copar', cls: 'izq', min: 150, texto: f => f.categoria }, { k: 'coef', titulo: 'Coef.', tipo: 'n', min: 64, texto: f => (f.coef * 100).toLocaleString('es-AR', { maximumFractionDigits: 4 }) + ' %', valor: f => f.coef },
        { k: 'imp', titulo: 'Copar', tipo: 'n', min: 92, texto: f => ars(f.importe), valor: f => f.importe }, { k: 'liq', titulo: 'Liquidado\nen Tango', tipo: 'n', min: 92, texto: f => (f.liq == null ? '' : ars(f.liq)), valor: f => f.liq || 0 },
        { k: 'dif', titulo: 'Diferencia', tipo: 'n', min: 84, texto: f => (f.liq == null ? '' : ars(f.importe - f.liq)), valor: f => (f.liq == null ? 0 : f.importe - f.liq) }];
      cols.forEach(c => { c.fijo = true; });
      est.grid = Tabla.crear({ el: $('cp-tabla'), id: 'copar-calculo-v1', columnas: cols, esc, compacta: true, filaAttrs: f => (f.liq != null && Math.abs(f.importe - f.liq) > 1 ? 'style="background:#fbf6e6"' : ''), vacio: 'No hay operarios con categoría de copar. Revisá las categorías y los coeficientes.',
        pie: rows => ['TOTAL · ' + rows.length + ' pers.', '', '', ars(rows.reduce((s, f) => s + f.importe, 0)), ars(rows.reduce((s, f) => s + (f.liq || 0), 0)), ars(rows.reduce((s, f) => s + (f.liq == null ? 0 : f.importe - f.liq), 0))] });
      est.grid.render(filas);
    }
    async function proponerTc() {
      const fecha = $('cp-fecha').value; if (!fecha) return msg('Elegí la fecha de liquidación.', 'er'); msg('Consultando Compras…');
      const { data, error } = await sb.rpc('rrhh_tc_blue_dia', { p_fecha: diaAnterior(fecha) });
      if (error) return msg('No pude leer el tipo de cambio: ' + error.message + ' (¿se corrió sql/rrhh_18_copar_operarios.sql?). Cargalo a mano.', 'er');
      if (!data || !data.valor) return msg('Compras no tiene dólar blue en los 10 días anteriores a ' + dmy(diaAnterior(fecha)) + '. Cargalo a mano.', 'av');
      $('cp-tc').value = String(data.valor).replace('.', ','); est.form.tc = $('cp-tc').value; est.form.tcFuente = 'blue vendedor ' + dmy(data.fecha); pintarCalcTabla();
      msg('Dólar blue del ' + dmy(data.fecha) + ': $ ' + data.valor + '. Es una propuesta (blue vendedor del día anterior): ajustalo si hace falta y guardá el mes.', 'ok');
    }
    async function guardarMes() {
      const f = est.form, tc = numPlano(f.tc), aj = numPlano(f.ajuste); if (Number.isNaN(tc) || Number.isNaN(aj) || (tc != null && tc <= 0)) return msg('Revisá el tipo de cambio y el ajuste: tienen que ser números.', 'er');
      const { error } = await sb.from('rrhh_copar_mes').upsert({ mes: est.mes, estado: f.estado, tc, tc_fuente: tc == null ? null : (f.tcFuente || 'manual'), ajuste_usd: aj == null ? 0 : aj, actualizado_en: new Date().toISOString() }, { onConflict: 'mes' });
      if (error) return msg('No pude guardar: ' + error.message, 'er'); est.form = null; await cargar(); msg('Mes ' + mmy(est.mes) + ' guardado.', 'ok');
    }

    /* ---------------- proyección de facturación ---------------- */
    function pintarBase() {
      $('cp-form').innerHTML = puedeEditar ? `<div class="card"><div class="card-h"><h3>Cargar la proyección de facturación</h3></div><div class="card-b"><div class="barra"><label>Excel de base de cálculo (hoja COPAR)<input type="file" id="cp-file" accept=".xlsx,.xls"></label></div>
        <div class="est" id="cp-prev" style="margin:8px 0"></div><div class="barra" id="cp-acc" hidden><button type="button" class="btn" id="cp-importar">Importar (reemplaza toda la proyección)</button></div>
        <p class="nota" style="margin-bottom:0">Es la proyección de cómo se factura cada proyecto, en dólares y por mes. A futuro saldrá de las ventas. Los meses que ya pasaron quedan como están en el archivo.</p></div></div>` : '<div class="est av">Tu usuario puede ver la proyección pero no cargarla.</div>';
      $('cp-res').innerHTML = '';
      const porMes = [...est.base.reduce((m, f) => m.set(f.mes, (m.get(f.mes) || 0) + Number(f.usd)), new Map())].map(([mes, u]) => ({ mes, usd: u }));
      $('cp-tabla').innerHTML = '<h3 style="margin:6px 0">Total por mes</h3><div id="cp-tm"></div><div style="height:14px"></div><h3 style="margin:6px 0">Detalle</h3><div id="cp-td"></div>';
      const cm = [{ k: 'mes', titulo: 'Mes', cls: 'izq', min: 80, texto: f => mmy(f.mes), valor: f => f.mes }, { k: 'usd', titulo: 'Facturación\nUSD', tipo: 'n', min: 120, texto: f => usd(f.usd), valor: f => f.usd }]; cm.forEach(c => { c.fijo = true; });
      Tabla.crear({ el: $('cp-tm'), id: 'copar-base-meses-v1', columnas: cm, esc, compacta: true, vacio: 'Todavía no hay proyección cargada.', pie: rows => ['TOTAL', usd(rows.reduce((s, f) => s + f.usd, 0))] }).render(porMes);
      const cd = [{ k: 'pro', titulo: 'Proyecto', cls: 'izq', sticky: true, min: 190, texto: f => f.proyecto }, { k: 'con', titulo: 'Concepto', cls: 'izq', min: 150, texto: f => f.concepto }, { k: 'mes', titulo: 'Mes', cls: 'izq', min: 70, texto: f => mmy(f.mes), valor: f => f.mes }, { k: 'usd', titulo: 'USD', tipo: 'n', min: 100, texto: f => usd(f.usd), valor: f => Number(f.usd) }]; cd.forEach(c => { c.fijo = true; });
      Tabla.crear({ el: $('cp-td'), id: 'copar-base-detalle-v1', columnas: cd, esc, compacta: true, vacio: 'Todavía no hay proyección cargada.', pie: rows => ['TOTAL · ' + rows.length + ' renglones', '', '', usd(rows.reduce((s, f) => s + Number(f.usd), 0))] }).render(est.base);
    }
    async function leerArchivo(file) {
      const $p = $('cp-prev'); est.lec = null; $('cp-acc').hidden = true; $p.className = 'est'; $p.textContent = 'Leyendo…';
      try {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', sheetRows: 80 }); let r = null;
        for (const n of [...wb.SheetNames].sort((a, b) => (/copar/i.test(b) ? 1 : 0) - (/copar/i.test(a) ? 1 : 0))) { const x = C.leerBase(XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: null, range: 'A1:BZ80' })); if (!x.errores.length) { r = x; break; } }
        if (!r) { $p.className = 'est mal'; $p.textContent = 'No encontré la hoja COPAR con el formato esperado (PROYECTO, CONCEPTO y una columna por mes).'; return; }
        est.lec = r; const ms = [...new Set(r.filas.map(f => f.mes))].sort(); $p.className = 'est ' + (r.avisos.length ? 'av' : 'ok');
        $p.textContent = r.filas.length + ' renglones · ' + new Set(r.filas.map(f => f.proyecto)).size + ' proyectos · ' + mmy(ms[0]) + ' a ' + mmy(ms[ms.length - 1]) + '. ' + r.avisos.slice(0, 3).join(' '); $('cp-acc').hidden = false;
      } catch (e) { $p.className = 'est mal'; $p.textContent = 'No pude leer el Excel: ' + e.message; }
    }
    async function importarBase() {
      const r = est.lec; if (!r) return; if (!window.confirm('Se reemplaza TODA la proyección actual por los ' + r.filas.length + ' renglones del archivo. ¿Seguir?')) return; $('cp-importar').disabled = true;
      try {
        const d = await sb.from('rrhh_copar_base').delete().gte('id', 0); if (d.error) throw new Error(d.error.message);
        for (let i = 0; i < r.filas.length; i += 200) { const { error } = await sb.from('rrhh_copar_base').insert(r.filas.slice(i, i + 200)); if (error) throw new Error(error.message); }
      } catch (e) { $('cp-importar').disabled = false; return msg('No pude guardar: ' + e.message, 'er'); }
      est.lec = null; await cargar(); msg(r.filas.length + ' renglones cargados.', 'ok');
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

    function pintar() { document.querySelectorAll('[data-ct]').forEach(b => { b.className = 'btn' + (b.dataset.ct === est.tab ? '' : ' sec'); }); if (est.tab === 'calc') pintarCalc(); else if (est.tab === 'base') pintarBase(); else pintarCoef(); }
    $main.onclick = async ev => {
      const t = ev.target.closest('[data-ct],button'); if (!t || !$main.contains(t)) return;
      if (t.dataset.ct) { est.tab = t.dataset.ct; msg(''); return pintar(); }
      if (t.id === 'cp-xlsx') { const f = est.grid ? est.grid.filtradas() : [], aoa = [['Legajo', 'Persona', 'Categoría de copar', 'Coeficiente', 'Copar', 'Liquidado en Tango', 'Diferencia']].concat(f.map(x => [x.legajo, x.persona, x.categoria, x.coef, Math.round(x.importe * 100) / 100, x.liq == null ? '' : x.liq, x.liq == null ? '' : Math.round((x.importe - x.liq) * 100) / 100])); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Copar operarios'); XLSX.writeFile(wb, 'copar_operarios_' + est.mes + '.xlsx'); return; }
      if (t.id === 'cp-tcp') return proponerTc(); if (t.id === 'cp-guardar') return guardarMes(); if (t.id === 'cp-importar') return importarBase(); if (t.id === 'cf-add') return agregarCoef();
    };
    $main.onchange = async ev => {
      const t = ev.target;
      if (t.id === 'cp-mes') { est.mes = t.value; est.form = null; await cargar(); return; }
      if (t.id === 'cp-file' && t.files[0]) return leerArchivo(t.files[0]);
      if (est.form && ['cp-estado', 'cp-fecha', 'cp-tc', 'cp-aj'].includes(t.id)) { const k = { 'cp-estado': 'estado', 'cp-fecha': 'fecha', 'cp-tc': 'tc', 'cp-aj': 'ajuste' }[t.id]; est.form[k] = t.value; if (k === 'tc') est.form.tcFuente = 'manual'; pintarCalcTabla(); }
    };
    await cargar();
  }
  root.RRHHVistaCopar = { montar };
})(typeof self !== 'undefined' ? self : this);
