/* ==========================================================================
   RRHH · pantalla «Préstamos en efectivo»: préstamos otorgados en pesos y en dólares (empleados y terceros) según el informe «Detalle por auxiliar» de Tango.
   Se monta con RRHHVistaPrestamosEfvo.montar({ sb, $main, esc, PERM, XLSX, Pre: RRHHPrestamosEfvo, Tabla, titulo }). Sección «liquidación» (Ver para mirar, Editar para guardar).
   Se sube el Excel (se leen todas las hojas con las columnas del informe) y se calcula en pantalla; guardarlo lo deja en rrhh_prestamo_ef_mov (sql/rrhh_53) y reemplaza la carga anterior.
   Vive dentro de «Préstamos», en las solapas «Préstamos en pesos» y «Préstamos en dólares» (ctx.tipo = 'ARS' | 'USD'); sin ctx.tipo muestra los dos. La carga se comparte entre ambas.
   Es distinta de «Adelantos por recibo de sueldo». Todavía no registra cuotas ni intereses: solo muestra lo que dice el mayor de Tango.
   ========================================================================== */
(function (root) {
  'use strict';
  const $$ = n => (n == null || !isFinite(n) ? '' : Math.round(n).toLocaleString('es-AR'));
  const $d = n => (n == null || !isFinite(n) ? '' : n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const dmy = iso => (iso ? iso.split('-').reverse().join('/') : '');
  const dm = iso => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '');
  const corto = n => { const s = String(n || ''), i = s.indexOf(','); if (i < 0) return s; const nom = s.slice(i + 1).trim(); return s.slice(0, i) + ', ' + nom.slice(0, 3) + (nom.length > 3 ? '.' : ''); };
  const hoyIso = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const ETQ = { debe: ['Nos debe', '#ffe0b3', '#8a4a00'], saldado: ['Saldado', '#e8f0e0', '#3d5a1f'], afavor: ['De más', '#f8d7d4', '#a5271f'] };
  const RECUERDO = {};   // estado en memoria de la página: sobrevive al cambiar de solapa y se pierde al refrescar

  function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla, titulo } = ctx, P = ctx.Pre || root.RRHHPrestamosEfvo;
    const fijo = ctx.tipo === 'ARS' || ctx.tipo === 'USD' ? ctx.tipo : null;
    titulo(fijo === 'ARS' ? 'Préstamos en pesos' : fijo === 'USD' ? 'Préstamos en dólares' : 'Préstamos en efectivo', 'Préstamos otorgados a empleados y terceros (según el mayor de Tango)');
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver los préstamos hace falta permiso de <b>Ver</b> en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('liquidacion'), $ = id => document.getElementById(id);
    const est = RECUERDO.est || (RECUERDO.est = { movs: [], vista: 'resumen', sel: null, prest: 'todos', saldadas: false, tc: null, padron: null, grid: null, cols: null, hoja: '', sinGuardar: false, guardadoEn: null });
    if (fijo) { est.prest = fijo; if (est.sel && est.sel.prestamo !== fijo) { est.sel = null; est.vista = 'resumen'; } }
    $main.innerHTML = '<div class="card"><div class="card-b"><div class="barra">'
      + '<label>Excel «Detalle por auxiliar» de Tango<input type="file" id="pe-file" accept=".xlsx,.xls"></label>'
      + (fijo === 'ARS' ? '' : '<label title="Cotización con la que se valúa hoy el saldo en dólares. Se propone el dólar blue promedio del día (Compras); se puede cambiar.">Dólar blue promedio $<input type="number" id="pe-tc" min="0" step="0.01" style="width:100px"></label><span class="nota" id="pe-tcf" style="margin:0"></span>') + '</div>'
      + '<p class="nota" style="margin:6px 0 0">Se leen todas las hojas del Excel con las columnas del informe (pesos y dólares; las cuentas de dólares son las que dicen «USD»). Cada carga <b>reemplaza</b> a la anterior: el informe de Tango trae todo el historial. '
      + 'El saldo se calcula sumando debe − haber de cada deudor: la columna «Saldo auxiliar» de Tango es el saldo de cada renglón, no un acumulado.</p>'
      + '<div class="barra" id="pe-gbar" style="margin-top:8px;display:none"><button type="button" class="btn" id="pe-guardar">Guardar esta carga</button><span class="nota" style="margin:0">Reemplaza lo guardado antes.</span></div>'
      + '<div class="est" id="pe-msg" style="margin-top:8px"></div></div></div>'
      + '<div id="pe-res" hidden><div class="barra"><button type="button" class="btn" data-pv="resumen">Resumen por deudor</button> <button type="button" class="btn sec" data-pv="detalle" id="pe-bdet">Detalle</button>'
      + (fijo ? '<select id="pe-prest" hidden><option value="' + fijo + '"></option></select>' : ' <label>Préstamo <select id="pe-prest"><option value="todos">Todos</option><option value="ARS">En pesos</option><option value="USD">En dólares</option></select></label>')
      + ' <label><input type="checkbox" id="pe-sald"> Mostrar saldados</label><span class="sp"></span><button type="button" class="btn sec" id="pe-xlsx">Exportar a Excel</button></div>'
      + '<div id="pe-resumen" class="nota" style="margin:6px 0"></div><div id="pe-tabla"></div>'
      + '<p class="nota" style="margin-top:8px"><b>Nos debe</b> = debe − haber positivo · <b>De más</b> = se devolvió más de lo prestado (le debemos) · <b>Saldado</b> = en cero (hasta $ 1 o USD 0,05). «Saldo $ hoy» = saldo en pesos, o el saldo en dólares por el dólar de arriba. '
      + '<b>Empleado</b> = su legajo o nombre figuran en el padrón; el resto es <b>Tercero</b> (estoy suponiendo que esa regla alcanza: revisalo). Los renglones «Saldo Inicio de cuentas» y de cierre de ejercicio de Tango se suman como cualquier otro.</p></div>';
    const msg = (t, c) => { const e = $('pe-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    const tcHoy = () => { const e = $('pe-tc'), v = e ? Number(e.value) : 0; return v > 0 ? v : null; };

    function pintar() {
      document.querySelectorAll('[data-pv]').forEach(b => b.classList.toggle('sec', b.dataset.pv !== est.vista));
      if (!fijo) $('pe-prest').value = est.prest; $('pe-sald').checked = est.saldadas; $('pe-bdet').disabled = !est.sel;
      if (est.vista === 'detalle' && est.sel) return pintarDetalle();
      est.vista = 'resumen'; document.querySelectorAll('[data-pv]').forEach(b => b.classList.toggle('sec', b.dataset.pv !== 'resumen'));
      const tc = tcHoy(), todas = P.resumen(est.movs, est.padron || [], tc);
      const filas = todas.filter(f => (est.prest === 'todos' || f.prestamo === est.prest) && (est.saldadas || f.estado !== 'saldado'));
      const mon = f => (f.prestamo === 'USD' ? 'USD' : 'Pesos'), fmt = f => (f.prestamo === 'USD' ? $d : $$);
      const cols = [{ k: 'ver', titulo: '', anchoMin: 40, fijo: true, min: 40, sticky: true, texto: () => '', html: f => '<button type="button" class="btn sec" data-ver="' + esc(f.auxiliar + '|' + f.prestamo) + '" title="Ver los movimientos">Ver</button>' },
        { k: 'nombre', titulo: 'Deudor', cls: 'izq', sticky: true, fijo: true, min: 108, texto: f => corto(f.nombre), html: f => '<span title="' + esc(f.auxiliar) + '">' + esc(corto(f.nombre)) + '</span>', valor: f => f.nombre },
        { k: 'tipo', titulo: 'Tipo', cls: 'izq', fijo: true, min: 58, texto: f => (f.tipo === 'empleado' ? 'Empleado' : 'Tercero') },
        { k: 'mon', titulo: 'Mon.', cls: 'izq', fijo: true, min: 44, texto: mon },
        { k: 'dado', titulo: 'Prestado', tipo: 'n', fijo: true, min: 72, texto: f => fmt(f)(f.dado), valor: f => f.dado },
        { k: 'devuelto', titulo: 'Devuelto', tipo: 'n', fijo: true, min: 72, texto: f => fmt(f)(f.devuelto), valor: f => f.devuelto },
        { k: 'saldo', titulo: 'Saldo', tipo: 'n', fijo: true, min: 72, texto: f => fmt(f)(f.saldo), valor: f => f.saldo },
        { k: 'hoy', titulo: 'Saldo $\nhoy', tipo: 'n', fijo: true, min: 76, texto: f => $$(f.valorHoy), valor: f => f.valorHoy },
        { k: 'ult', titulo: 'Últ.\nmov.', cls: 'izq', fijo: true, min: 56, texto: f => dm(f.ultimaFecha), valor: f => f.ultimaFecha },
        { k: 'estado', titulo: 'Estado', cls: 'izq', fijo: true, min: 62, texto: f => ETQ[f.estado][0], html: f => { const e = ETQ[f.estado]; return '<span style="background:' + e[1] + ';color:' + e[2] + ';padding:1px 6px;border-radius:4px;font-weight:600">' + esc(e[0]) + '</span>'; } }];
      est.cols = cols; est.hoja = 'Prestamos efectivo';
      est.grid = Tabla.crear({ el: $('pe-tabla'), id: 'prestamos-efvo-resumen-v1', columnas: cols, esc, compacta: true, vacio: 'No hay deudores con saldo para este filtro.',
        pie: rows => { const uno = rows.length && rows.every(r => r.prestamo === rows[0].prestamo), f0 = rows[0], fm = uno && f0.prestamo === 'USD' ? $d : $$, s = k => (uno ? fm(rows.reduce((a, r) => a + r[k], 0)) : '');
          const h = rows.some(r => r.valorHoy == null) ? '' : $$(rows.reduce((a, r) => a + r.valorHoy, 0)); return ['', 'TOTAL · ' + rows.length, '', '', s('dado'), s('devuelto'), s('saldo'), h, '', '']; } });
      est.grid.render(filas);
      const sum = (pr, e) => todas.filter(f => f.prestamo === pr && f.estado === e).reduce((a, f) => a + f.saldo, 0), n = (pr, e) => todas.filter(f => f.prestamo === pr && f.estado === e).length;
      const tp = 'Pesos: <b>' + n('ARS', 'debe') + '</b> deudor(es) con saldo por <b>$ ' + $$(sum('ARS', 'debe')) + '</b>', td = 'Dólares: <b>' + n('USD', 'debe') + '</b> deudor(es) con saldo por <b>USD ' + $d(sum('USD', 'debe')) + '</b>' + (tc ? ' (≈ $ ' + $$(sum('USD', 'debe') * tc) + ' al dólar de arriba)' : '');
      const de = (fijo ? n(fijo, 'afavor') : n('ARS', 'afavor') + n('USD', 'afavor'));
      $('pe-resumen').innerHTML = (fijo === 'ARS' ? tp : fijo === 'USD' ? td : tp + ' · ' + td) + (de ? ' · con saldo «de más»: ' + de + ' (ver el estado en la tabla)' : '') + '.';
    }
    function pintarDetalle() {
      const [aux, prest] = [est.sel.auxiliar, est.sel.prestamo], mov = P.detalle(est.movs, aux, prest), a = P.parseAuxiliar(aux), usd = prest === 'USD', fm = usd ? $d : $$;
      const cols = [{ k: 'fecha', titulo: 'Fecha', cls: 'izq', fijo: true, min: 64, sticky: true, texto: f => dm(f.fecha), valor: f => f.fecha },
        { k: 'asiento', titulo: 'Asiento', cls: 'izq', fijo: true, min: 54, texto: f => String(f.asiento || '') },
        { k: 'leyenda', titulo: 'Leyenda', cls: 'izq', fijo: true, min: 150, texto: f => f.leyenda, html: f => '<span title="' + esc(f.leyenda) + '">' + esc(f.leyenda.length > 28 ? f.leyenda.slice(0, 27) + '…' : f.leyenda) + '</span>' },
        { k: 'debe', titulo: 'Prestado', tipo: 'n', fijo: true, min: 78, texto: f => (f.debe ? fm(f.debe) : ''), valor: f => f.debe },
        { k: 'haber', titulo: 'Devuelto', tipo: 'n', fijo: true, min: 78, texto: f => (f.haber ? fm(f.haber) : ''), valor: f => f.haber },
        { k: 'saldo', titulo: 'Saldo\nacumulado', tipo: 'n', fijo: true, min: 84, texto: f => fm(f.saldo), valor: f => f.saldo }];
      if (usd) cols.push({ k: 'cotizacion', titulo: 'Cotiza-\nción', tipo: 'n', fijo: true, min: 64, texto: f => (f.cotizacion ? $d(f.cotizacion) : ''), valor: f => f.cotizacion }, { k: 'pesos', titulo: 'Pesos del\nmovimiento', tipo: 'n', fijo: true, min: 92, texto: f => $$(f.pesos), valor: f => f.pesos });
      est.cols = cols; est.hoja = 'Detalle';
      est.grid = Tabla.crear({ el: $('pe-tabla'), id: 'prestamos-efvo-detalle-v1', columnas: cols, esc, compacta: true, vacio: 'Sin movimientos.',
        pie: rows => ['TOTAL · ' + rows.length, '', '', fm(rows.reduce((s, f) => s + f.debe, 0)), fm(rows.reduce((s, f) => s + f.haber, 0)), fm(rows.reduce((s, f) => s + f.debe - f.haber, 0))].concat(usd ? ['', $$(rows.reduce((s, f) => s + (f.pesos || 0), 0))] : []) });
      est.grid.render(mov);
      $('pe-resumen').innerHTML = '<b>' + esc(a.nombre) + '</b> · préstamo en ' + (usd ? 'dólares' : 'pesos') + ' · <a href="#" id="pe-volver">← volver al resumen</a>. El saldo acumulado va en orden de fecha.';
      $('pe-volver').addEventListener('click', ev => { ev.preventDefault(); est.vista = 'resumen'; pintar(); });
    }

    const lote = r => ({ fecha: r.fecha, auxiliar: r.auxiliar, cuenta: r.cuenta || '', moneda: r.moneda, debe: Number(r.debe), haber: Number(r.haber), cotizacion: r.cotizacion == null ? null : Number(r.cotizacion), asientoInt: r.asiento_int || '', asiento: r.asiento || '', leyenda: r.leyenda || '', estado: r.estado || '' });
    async function traerBase() {
      if (!sb) return;
      try {
        const e = []; for (let d = 0; ; d += 1000) { const q = await sb.from('rrhh_empleados').select('legajo,nombre').order('legajo').range(d, d + 999); if (q.error) throw new Error(q.error.message); e.push(...(q.data || [])); if (!q.data || q.data.length < 1000) break; }
        est.padron = e;
      } catch (e) { est.padron = est.padron || []; }
      if (!est.tc) { try { const r = await sb.rpc('rrhh_tc_blue_dia', { p_fecha: hoyIso() }); if (r && !r.error && r.data && r.data.valor > 0) { est.tc = { valor: Number(r.data.valor), fecha: r.data.fecha }; } } catch (e) { /* sin TC: se puede escribir a mano */ } }
      if (est.tc && $('pe-tc') && !$('pe-tc').value) { $('pe-tc').value = est.tc.valor; $('pe-tcf').textContent = 'del ' + dmy(String(est.tc.fecha).slice(0, 10)) + ' (Compras)'; }
    }
    async function cargarGuardados() {
      await traerBase();
      if (est.movs.length) { msg('Se conservan los datos que ya estaban en pantalla.' + (est.sinGuardar ? ' Esta carga todavía no está guardada.' : ''), 'ok'); $('pe-res').hidden = false; $('pe-gbar').style.display = est.sinGuardar && puedeEditar ? '' : 'none'; pintar(); return; }
      if (!sb) return;
      msg('Cargando los datos guardados…');
      try {
        const rows = []; let desde = 0;
        for (;;) {
          const q = await sb.from('rrhh_prestamo_ef_mov').select('fecha,auxiliar,cuenta,moneda,debe,haber,cotizacion,asiento_int,asiento,leyenda,estado,cargado_en').order('id', { ascending: true }).range(desde, desde + 999);
          if (q.error) throw new Error(q.error.message);
          if (!q.data || !q.data.length) break;
          rows.push(...q.data); desde += q.data.length;
        }
        if (est.sinGuardar) return;
        if (!rows.length) { msg('Todavía no hay una carga guardada. Subí el Excel «Detalle por auxiliar» de Tango y, si querés conservarla, apretá «Guardar esta carga».'); return; }
        est.movs = rows.map(lote); est.guardadoEn = rows.map(x => x.cargado_en).sort().pop();
        const fs = est.movs.map(m => m.fecha).sort();
        msg('Carga guardada el ' + dmy(String(est.guardadoEn).slice(0, 10)) + ': ' + est.movs.length + ' renglones (de ' + dmy(fs[0]) + ' a ' + dmy(fs[fs.length - 1]) + '). Para actualizarla, subí un Excel nuevo y guardalo.', 'ok');
        $('pe-res').hidden = false; pintar();
      } catch (e) { msg('No pude leer lo guardado (' + (e.message || e) + '). ¿Se corrió sql/rrhh_53_prestamos_efectivo.sql? Podés subir el Excel igual, pero no se va a poder guardar.', 'av'); }
    }
    $('pe-guardar').addEventListener('click', async () => {
      if (!est.movs.length || !est.sinGuardar) return;
      const b = $('pe-guardar'); b.disabled = true; msg('Guardando…');
      const id = (self.crypto && self.crypto.randomUUID) ? self.crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const n = Math.random() * 16 | 0; return (c === 'x' ? n : (n & 3 | 8)).toString(16); });
      try {
        for (let i = 0; i < est.movs.length; i += 500) {
          const { error } = await sb.from('rrhh_prestamo_ef_mov').insert(est.movs.slice(i, i + 500).map(m => ({ lote: id, fecha: m.fecha, auxiliar: m.auxiliar, cuenta: m.cuenta || null, moneda: m.moneda, debe: m.debe, haber: m.haber, cotizacion: m.cotizacion,
            asiento_int: m.asientoInt || null, asiento: m.asiento || null, leyenda: m.leyenda || null, estado: m.estado || null })));
          if (error) throw new Error(error.message);
        }
        const d = await sb.from('rrhh_prestamo_ef_mov').delete().neq('lote', id);
        if (d.error) throw new Error('se guardó lo nuevo pero no se pudo borrar lo anterior: ' + d.error.message);
        est.sinGuardar = false; est.guardadoEn = new Date().toISOString(); $('pe-gbar').style.display = 'none';
        msg('Guardado: ' + est.movs.length + ' renglones. La próxima vez que abras la solapa se cargan solos.', 'ok');
      } catch (e) {
        await sb.from('rrhh_prestamo_ef_mov').delete().eq('lote', id);
        msg('No se pudo guardar: ' + (e.message || e) + ' (¿se corrió sql/rrhh_53_prestamos_efectivo.sql y tenés permiso de Editar en Liquidación?)', 'mal');
      } finally { b.disabled = false; }
    });
    $('pe-file').addEventListener('change', async ev => {
      const f = ev.target.files[0]; if (!f) return;
      setTimeout(() => { try { ev.target.value = ''; } catch (e) { /* algunos navegadores no dejan limpiar */ } }, 0);
      msg('Leyendo…');
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true }), movs = [], errores = []; const hojas = [];
        for (const nombre of wb.SheetNames) {
          if (/^_|ayuda/i.test(nombre)) continue;
          const r = P.leer(XLSX.utils.sheet_to_json(wb.Sheets[nombre], { defval: null, raw: true }), nombre);
          if (r.movs.length) hojas.push(nombre + ': ' + r.movs.length); movs.push(...r.movs); errores.push(...r.errores);
        }
        if (!movs.length) { msg('No encontré renglones de préstamos en el Excel. ¿Es el informe «Detalle por auxiliar» de Tango?' + (errores.length ? ' ' + errores.slice(0, 3).join(' · ') : ''), 'mal'); $('pe-res').hidden = true; return; }
        est.movs = movs; est.sinGuardar = true; est.sel = null; est.vista = 'resumen'; $('pe-gbar').style.display = puedeEditar && sb ? '' : 'none';
        const fs = movs.map(m => m.fecha).sort();
        msg(movs.length + ' renglones (' + hojas.join(' · ') + '), de ' + dmy(fs[0]) + ' a ' + dmy(fs[fs.length - 1]) + '.' + (errores.length ? ' ⚠ ' + errores.length + ' con error y no contados: ' + errores.slice(0, 3).join(' · ') + (errores.length > 3 ? '…' : '') : ''), errores.length ? 'av' : 'ok');
        $('pe-res').hidden = false; await traerBase(); pintar();
      } catch (e) { msg('No se pudo leer el archivo: ' + (e.message || e), 'mal'); }
    });
    $main.addEventListener('click', ev => {
      const v = ev.target.closest('[data-pv]'); if (v) { est.vista = v.dataset.pv; pintar(); return; }
      const b = ev.target.closest('[data-ver]'); if (b) { const [aux, prestamo] = [b.dataset.ver.slice(0, b.dataset.ver.lastIndexOf('|')), b.dataset.ver.slice(b.dataset.ver.lastIndexOf('|') + 1)]; est.sel = { auxiliar: aux, prestamo }; est.vista = 'detalle'; pintar(); }
    });
    if (!fijo) $('pe-prest').addEventListener('change', ev => { est.prest = ev.target.value; if (est.movs.length) { est.vista = 'resumen'; pintar(); } });
    $('pe-sald').addEventListener('change', ev => { est.saldadas = ev.target.checked; if (est.movs.length) { est.vista = 'resumen'; pintar(); } });
    if ($('pe-tc')) $('pe-tc').addEventListener('change', () => { if (est.movs.length) pintar(); });
    $('pe-xlsx').addEventListener('click', () => {
      if (!est.grid || !est.cols) return;
      const L = Tabla._logica, cols = est.cols.filter(c => c.titulo);
      const aoa = [cols.map(c => L.tituloPlano(c.titulo))].concat(est.grid.filtradas().map(f => cols.map(c => (c.tipo === 'n' ? f[c.k === 'hoy' ? 'valorHoy' : c.k] : L.textoDe(c, f)))));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), est.hoja); XLSX.writeFile(wb, 'prestamos_efectivo_' + (est.vista === 'detalle' ? 'detalle' : 'resumen') + '.xlsx');
    });
    cargarGuardados();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaPrestamosEfvo = api;
})(typeof self !== 'undefined' ? self : this);
