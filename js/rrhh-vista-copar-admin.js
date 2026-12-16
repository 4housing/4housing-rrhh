/* ==========================================================================
   RRHH · pantalla «$ Copar Admin»: la coparticipación (efectivo) de los administrativos que sale de la ESCALA SALARIAL, contra lo que se pagó ese mes.
   Se monta con RRHHVistaCoparAdmin.montar({ sb, $main, esc, PERM, XLSX, Copar: RRHHCoparAdmin, Tabla, titulo }). Sección «costos». No necesita SQL nuevo ni guarda nada:
   lee rrhh_empleados, rrhh_escala_categoria (grupo administrativo), rrhh_lotes, rrhh_liquidacion_filas (4H OC, concepto 55000) y, en los meses sin liquidación OC, rrhh_efectivo_hist (grupo adm).
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0'), mmy = m => String(m).split('-').reverse().join('/');
  const ars = n => (n == null || !isFinite(n) ? '' : n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));   // dos decimales
  const mon = n => (n == null || !isFinite(n) ? '' : '$ ' + ars(n));                                                                    // moneda: $ 1.234,56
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
  const ESTADO_COLOR = { ok: ['#d9f0de', '#1e6b32'], prorrata: ['#d9f0de', '#1e6b32'], dif: ['#fff1c2', '#8a6a00'], sinpago: ['#f8d7d4', '#a5271f'], sinescala: ['#f8d7d4', '#a5271f'], asiento: ['#d9f0de', '#1e6b32'], sinfuente: ['#eceff1', '#5f6368'] };

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Copar: C, Tabla, titulo } = ctx;
    titulo('$ Copar Admin', 'Coparticipación de administrativos según la escala salarial, contra lo pagado en efectivo');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver la copar de administrativos hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const $ = id => document.getElementById(id), hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { emp: [], escCat: [], lotes: [], mes: mesHoy, res: null, grid: null };
    $main.innerHTML = '<div class="barra"><label>Mes <select id="ca-mes"></select></label><span class="sp"></span><button type="button" class="btn sec" id="ca-xlsx">Exportar a Excel</button></div>'
      + '<div class="est" id="ca-msg" style="margin:8px 0"></div><div id="ca-res"></div><div id="ca-tabla" class="es-centro lq-compu"></div>'
      + '<p class="nota">Calculado = la columna «copar» de la escala salarial (grupo administrativo) para la categoría de cada persona: el valor del mes o, si todavía no hay, el del último mes anterior. '
      + 'Pagado = concepto 55000 «Coparticipación Adm.» de la liquidación de 4H OC en Tango; en los meses en que el efectivo no se llevaba en Tango, el efectivo histórico de Administración. '
      + 'Una diferencia de hasta $ 1 se considera redondeo. La categoría sale de la pestaña Categorías / Legajos (categoría de escala).</p>';
    const msg = (t, c) => { const e = $('ca-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };

    function meses() { return [...new Set([...est.escCat.map(f => f.periodo), ...est.lotes.map(l => l.periodo), mesHoy])].sort().reverse(); }
    async function cargar() {
      msg('Cargando…');
      try {
        let emp; try { emp = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo,categoria_escala,categoria_recibo,fecha_egreso,ultima_alta,alta_tango', ['legajo']); } catch (e0) { try { emp = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo,categoria_escala,categoria_recibo,fecha_egreso', ['legajo']); } catch (e00) { emp = null; } if (!emp) { try { emp = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo,categoria_escala,categoria_recibo', ['legajo']); } catch (e) { emp = await traerTodo(sb, 'rrhh_empleados', 'legajo,nombre,activo,categoria_escala', ['legajo']); } } }
        est.emp = emp.map(e => ({ legajo: e.legajo, nombre: e.nombre, activo: e.activo, fechaEgreso: e.fecha_egreso || null, fechaAlta: e.ultima_alta || e.alta_tango || null, categoria: e.categoria_escala || e.categoria_recibo || '' }));
        est.escCat = await traerTodo(sb, 'rrhh_escala_categoria', 'grupo,categoria,periodo,sueldo_recibo,copar', ['grupo', 'categoria', 'periodo'], { grupo: 'administrativo' });
        est.catMes = new Map(); try { (await traerTodo(sb, 'rrhh_legajo_categoria_mes', 'legajo,desde,categoria', ['legajo', 'desde'])).forEach(r => { const l = Number(r.legajo); if (!est.catMes.has(l)) est.catMes.set(l, []); est.catMes.get(l).push({ desde: r.desde, categoria: r.categoria }); }); } catch (e) { /* sin sql/rrhh_94: categoría actual */ }
        est.lotes = await traerTodo(sb, 'rrhh_lotes', 'periodo,empresa,tipo', ['periodo', 'empresa', 'tipo']).catch(() => []);
      } catch (e) { msg('No pude cargar: ' + e.message, 'mal'); return; }
      const conOC = est.lotes.filter(l => l.empresa === '4H_OC' && (l.tipo === 'liquidacion' || l.tipo === 'resumen')).map(l => l.periodo).sort();
      est.mes = conOC.length ? conOC[conOC.length - 1] : (meses().find(m => m <= mesHoy) || mesHoy);
      $('ca-mes').innerHTML = meses().map(m => '<option value="' + m + '"' + (m === est.mes ? ' selected' : '') + '>' + mmy(m) + '</option>').join('');
      await cargarMes();
    }
    async function cargarMes() {
      msg('Cargando ' + mmy(est.mes) + '…');
      try {
        const hayOC = est.lotes.some(l => l.periodo === est.mes && l.empresa === '4H_OC' && (l.tipo === 'liquidacion' || l.tipo === 'resumen'));
        let pagadoOC = null, pagadoHist = null;
        if (hayOC) pagadoOC = C.pagadoDeLiquidacion(await traerTodo(sb, 'rrhh_liquidacion_filas', 'legajo,nro_concepto,importe', ['id'], { periodo: est.mes, empresa: '4H_OC', nro_concepto: C.CONCEPTO_COPAR_ADM }));
        else { try { const h = await traerTodo(sb, 'rrhh_efectivo_hist', 'legajo,grupo,importe', ['legajo'], { periodo: est.mes, grupo: 'adm' }); if (h.length) pagadoHist = C.pagadoDeHistorico(h); } catch (e) { /* sin rrhh_22: no hay histórico */ } }
        const EM = root.RRHHEfectivoMens, empMes = EM ? est.emp.map(e => Object.assign({}, e, { categoria: EM.categoriaEn(e.categoria, est.catMes && est.catMes.get(Number(e.legajo)), est.mes) })) : est.emp;   // categoría que tenía en el mes
        est.res = C.calcular({ periodo: est.mes, emp: empMes, escCat: est.escCat, pagadoOC, pagadoHist });
      } catch (e) { msg('No pude cargar ' + mmy(est.mes) + ': ' + e.message, 'mal'); return; }
      pintar();
    }
    function pintar() {
      const r = est.res, fuenteTxt = r.fuente === 'tango' ? 'liquidación de 4H OC en Tango' : r.fuente === 'historico' ? 'efectivo histórico de Administración' : 'sin pago para comparar';
      const cuenta = e => r.filas.filter(f => f.estado === e).length;
      msg('', '');
      $('ca-res').innerHTML = '<div class="card"><div class="card-b" style="font-size:13px;line-height:1.7"><b>' + mmy(est.mes) + '</b> · fuente del pagado: <b>' + esc(fuenteTxt) + '</b><br>'
        + '<b>Calculado (escala):</b> ' + mon(r.totales.copar) + (r.fuente ? ' · <b>Pagado:</b> ' + mon(r.totales.pagado) + ' · <b>Diferencia:</b> ' + mon(r.totales.dif) : '')
        + (r.fuente ? '<br>Coinciden: ' + cuenta('ok') + ' · Difieren: ' + cuenta('dif') + ' · Pagado por asiento: ' + cuenta('asiento') + ' · Sin pago: ' + cuenta('sinpago') + ' · Sin escala: ' + cuenta('sinescala') : '')
        + r.avisos.map(a => '<br><span style="color:#a15c00">⚠ ' + esc(a) + '</span>').join('') + '</div></div>';
      const cols = [{ k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 50, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', sticky: true, min: 116, texto: f => corto(f.nombre) || '(sin padrón)', html: f => '<span title="' + esc(f.legajo + ' · ' + (f.nombre || 'sin padrón')) + '">' + esc(corto(f.nombre) || '(sin padrón)') + '</span>', valor: f => f.nombre },
        { k: 'cat', titulo: 'Categoría', cls: 'izq', min: 64, texto: f => f.categoria, valor: f => f.categoria },
        { k: 'desde', titulo: 'Escala de', min: 60, texto: f => (f.escalaDesde ? mmy(f.escalaDesde) : ''), html: f => (f.escalaDesde && f.escalaDesde !== est.mes ? '<span title="No hay escala de ' + esc(mmy(est.mes)) + ' para esta categoría: se usa la del último mes anterior" style="color:#a15c00">' + esc(mmy(f.escalaDesde)) + '</span>' : esc(f.escalaDesde ? mmy(f.escalaDesde) : '')), valor: f => f.escalaDesde || '' },
        { k: 'copar', titulo: 'Copar escala', tipo: 'n', min: 84, texto: f => mon(f.copar), html: f => (f.coparEscala ? '<span title="' + esc('Escala completa: $ ' + mon(f.coparEscala) + ' · se pagó proporcional (días de ingreso o egreso): $ ' + mon(f.copar)) + '" style="cursor:help;color:#a15c00">' + mon(f.copar) + '</span>' : mon(f.copar)), valor: f => f.copar },
        { k: 'pagado', titulo: 'Pagado', tipo: 'n', min: 84, texto: f => mon(f.pagado), valor: f => f.pagado },
        { k: 'dif', titulo: 'Diferencia', tipo: 'n', min: 78, texto: f => mon(f.dif), valor: f => f.dif },
        { k: 'estado', titulo: 'Estado', cls: 'izq', min: 92, texto: f => C.ESTADOS[f.estado], html: f => { const c = ESTADO_COLOR[f.estado]; return '<span style="background:' + c[0] + ';color:' + c[1] + ';padding:1px 6px;border-radius:4px;font-weight:600">' + esc(C.ESTADOS[f.estado]) + '</span>'; }, valor: f => C.ESTADOS[f.estado] }];
      cols.forEach(c => { c.fijo = true; });
      // títulos en una sola línea y columnas con el ancho de su texto más largo (filas y total) a 11 px
      const cv = document.createElement('canvas').getContext('2d'), fam = getComputedStyle(document.body).fontFamily || 'sans-serif';
      const ancho = (t, peso) => { cv.font = peso + ' 11px ' + fam; return cv.measureText(t).width; };
      const totalDe = { copar: rows => rows.reduce((a, f) => a + (f.copar || 0), 0), pagado: rows => rows.reduce((a, f) => a + (f.pagado || 0), 0), dif: rows => rows.reduce((a, f) => a + (f.dif || 0), 0) };
      for (const c of cols) {
        if (c.k === 'leg' || c.k === 'persona') continue;
        let w = ancho(c.titulo, 700) + 40;
        w = Math.max(w, ...r.filas.map(f => ancho(String(c.texto(f) || ''), 400) + (c.k === 'estado' ? 26 : 14)));
        if (totalDe[c.k]) w = Math.max(w, ancho(mon(totalDe[c.k](r.filas)), 700) + 14);
        c.min = Math.max(c.min || 0, Math.ceil(w) + 6);
      }
      est.grid = Tabla.crear({ el: $('ca-tabla'), id: 'copar-admin-v2', columnas: cols, esc, compacta: true, vacio: 'No hay administrativos con escala ni pagos para este mes.',
        pie: rows => ['', 'TOTAL · ' + rows.length + ' pers.', '', '', mon(rows.reduce((s, f) => s + (f.copar || 0), 0)), r.fuente ? mon(rows.reduce((s, f) => s + (f.pagado || 0), 0)) : '', r.fuente ? mon(rows.reduce((s, f) => s + (f.dif || 0), 0)) : '', ''] });
      est.grid.render(r.filas);
    }
    $('ca-mes').addEventListener('change', async ev => { est.mes = ev.target.value; await cargarMes(); });
    $('ca-xlsx').addEventListener('click', () => {
      if (!est.grid) return;
      const filas = est.grid.filtradas(), aoa = [['Legajo', 'Persona', 'Categoría', 'Escala de', 'Copar escala', 'Pagado', 'Diferencia', 'Estado']].concat(filas.map(f => [f.legajo, f.nombre, f.categoria, f.escalaDesde ? mmy(f.escalaDesde) : '', f.copar, f.pagado, f.dif, C.ESTADOS[f.estado]]));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Copar Admin'); XLSX.writeFile(wb, 'copar_admin_' + est.mes + '.xlsx');
    });
    await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaCoparAdmin = api;
})(typeof self !== 'undefined' ? self : this);
