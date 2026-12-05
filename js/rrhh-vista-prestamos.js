/* ==========================================================================
   RRHH · solapa «Préstamos»: adelantos de sueldo según las NOVEDADES de Delta (cuándo se dan y cuándo se proyecta devolverlos).
   Se monta con RRHHVistaPrestamos.montar({ sb, $main, esc, PERM, XLSX, Prestamos, Tabla, titulo }).
   Se sube el Excel «Novedades registradas» de Delta; se calcula en pantalla y NO se guarda nada (ni en la base ni en el navegador).
   La conciliación contable se hace aparte. Permiso: sección «liquidación» (Ver).
   ========================================================================== */
(function (root) {
  'use strict';
  const $$ = n => Math.round(n).toLocaleString('es-AR');
  const dmy = iso => (iso ? iso.split('-').reverse().join('/') : '');
  const mmyy = m => m.slice(5, 7) + '/' + m.slice(0, 4);
  const corto = n => { const [ap, resto] = String(n || '').split(','); const no = String(resto || '').trim().split(' ')[0] || ''; return ap.trim() + (no ? ', ' + no.slice(0, 3) + '.' : ''); };
  const hoyIso = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const ETQ = { saldado: ['Saldado', '#e8f0e0', '#3d5a1f'], plan: ['Con plan', '#d6e9f8', '#1d4f7a'], sinplan: ['Sin plan', '#ffe0b3', '#8a4a00'], demas: ['De más', '#f8d7d4', '#a5271f'] };

  function montar(ctx) {
    const { $main, esc, PERM, XLSX, Tabla, titulo } = ctx, P = ctx.Prestamos || root.RRHHPrestamos;
    titulo('Préstamos', 'Adelantos de sueldo: cuándo se dan y cuándo se devuelven (según las novedades)');
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver los préstamos hace falta permiso de <b>Ver</b> en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const est = { movs: [], vista: 'persona', grid: null, cols: null };
    const $ = id => document.getElementById(id);
    $main.innerHTML = '<div class="card"><div class="card-b"><div class="barra">'
      + '<label>Excel «Novedades registradas» de Delta<input type="file" id="pr-file" accept=".xlsx,.xls"></label>'
      + '<label>Hoy es<input type="date" id="pr-hoy" value="' + hoyIso() + '"></label></div>'
      + '<p class="nota" style="margin:6px 0 0">Se usan solo ADELANTO y DESCADEL, de todas las fechas del archivo. Los descuentos con fecha posterior a «Hoy es» son la <b>proyección</b>. El archivo no se guarda: se lee en tu navegador.</p>'
      + '<div class="est" id="pr-msg" style="margin-top:8px"></div></div></div>'
      + '<div id="pr-res" hidden><div class="barra"><button type="button" class="btn" data-v="persona">Por persona</button> <button type="button" class="btn sec" data-v="recibo">Por recibo de sueldo</button>'
      + '<span class="sp"></span><button type="button" class="btn sec" id="pr-xlsx">Exportar a Excel</button></div><div id="pr-resumen" class="nota" style="margin:6px 0"></div><div id="pr-tabla"></div>'
      + '<p class="nota" style="margin-top:8px">Saldo = adelantos − descuentos. <b>Con plan</b> = los descuentos cargados lo cancelan · <b>Sin plan</b> = queda saldo sin descuento cargado · <b>De más</b> = se descontó más de lo adelantado (puede faltar un adelanto anterior al archivo). El mes es el de la fecha de la novedad (suposición: verificar con RRHH).</p></div>';
    const msg = (t, c) => { const e = $('pr-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };

    function pintar() {
      const hoy = $('pr-hoy').value || hoyIso();
      document.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('sec', b.dataset.v !== est.vista));
      let cols, filas, pie, hoja;
      const suma = (rows, k) => $$(rows.reduce((a, f) => a + f[k], 0));
      if (est.vista === 'persona') {
        filas = P.porPersona(est.movs, hoy); hoja = 'Por persona';
        const n = k => ({ k, tipo: 'n', cls: 'der', fijo: true, min: 74, texto: f => $$(f[k]), valor: f => f[k] });
        cols = [{ k: 'legajo', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, fijo: true, min: 38, texto: f => String(f.legajo) },
          { k: 'nombre', titulo: 'Persona', cls: 'izq', sticky: true, fijo: true, min: 110, texto: f => corto(f.nombre), html: f => '<span title="' + esc(f.nombre) + '">' + esc(corto(f.nombre) || '(sin nombre)') + '</span>' },
          { ...n('adelantos'), titulo: 'Adelan-\ntos' }, { ...n('descHoy'), titulo: 'Desc. hasta\nhoy' }, { ...n('saldoHoy'), titulo: 'Saldo\nhoy' },
          { ...n('descFut'), titulo: 'Desc.\nfuturos', html: f => esc($$(f.descFut)) + (f.nFut ? ' <span style="color:var(--muted)" title="' + f.nFut + ' descuento(s) cargado(s) con fecha futura">·' + f.nFut + '</span>' : '') },
          { ...n('saldoProy'), titulo: 'Saldo\nproyectado' },
          { k: 'cancela', titulo: 'Se cancela\nel', cls: 'izq', fijo: true, min: 70, texto: f => dmy(f.cancelaEl), valor: f => f.cancelaEl || '' },
          { k: 'estado', titulo: 'Estado', cls: 'izq', fijo: true, min: 64, texto: f => ETQ[f.estado][0],
            html: f => { const e = ETQ[f.estado]; return '<span style="background:' + e[1] + ';color:' + e[2] + ';padding:1px 6px;border-radius:4px;font-weight:600" title="' + esc(f.texto) + '">' + esc(e[0]) + '</span>'; } }];
        pie = rows => ['', 'TOTAL · ' + rows.length, suma(rows, 'adelantos'), suma(rows, 'descHoy'), suma(rows, 'saldoHoy'), suma(rows, 'descFut'), suma(rows, 'saldoProy'), '', ''];
        const t = filas.reduce((a, f) => { a.h += f.saldoHoy > P.TOL ? f.saldoHoy : 0; a.n += f.saldoHoy > P.TOL ? 1 : 0; a[f.estado]++; return a; }, { h: 0, n: 0, saldado: 0, plan: 0, sinplan: 0, demas: 0 });
        $('pr-resumen').innerHTML = '<b>' + t.n + '</b> persona(s) con saldo a hoy, por <b>$' + $$(t.h) + '</b> · con plan: ' + t.plan + ' · sin plan: ' + t.sinplan + ' · de más: ' + t.demas + ' · saldadas: ' + t.saldado;
      } else {
        filas = P.porRecibo(est.movs, hoy); hoja = 'Por recibo';
        const n = (k, tit) => ({ k, titulo: tit, tipo: 'n', cls: 'der', fijo: true, min: 78, texto: f => $$(f[k]), valor: f => f[k] });
        cols = [{ k: 'legajo', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, fijo: true, min: 38, texto: f => String(f.legajo) },
          { k: 'nombre', titulo: 'Persona', cls: 'izq', sticky: true, fijo: true, min: 110, texto: f => corto(f.nombre), html: f => '<span title="' + esc(f.nombre) + '">' + esc(corto(f.nombre) || '(sin nombre)') + '</span>' },
          { k: 'mes', titulo: 'Recibo\n(mes)', cls: 'izq', fijo: true, min: 74, texto: f => mmyy(f.mes) + (f.proyectado ? ' (proy.)' : ''), valor: f => f.mes },
          n('adelanto', 'Adelanto\ndel mes'), n('descuento', 'Descuento\ndel mes'), n('saldo', 'Saldo al\ncierre')];
        pie = rows => ['', 'TOTAL · ' + rows.length, '', suma(rows, 'adelanto'), suma(rows, 'descuento'), ''];
        $('pr-resumen').textContent = 'Un renglón por persona y mes. «(proy.)» = mes posterior a hoy: lo que Delta ya tiene cargado para descontar.';
      }
      est.cols = cols; est.hoja = hoja;
      est.grid = Tabla.crear({ el: $('pr-tabla'), id: 'prestamos-' + est.vista + '-v1', columnas: cols, esc, compacta: true, pie });
      est.grid.render(filas);
    }

    $('pr-file').addEventListener('change', async ev => {
      const f = ev.target.files[0]; if (!f) return;
      msg('Leyendo…');
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
        const hoja = wb.SheetNames.find(s => /novedades/i.test(s) && /registradas/i.test(s)) || wb.SheetNames.find(s => !/ayuda/i.test(s));
        const r = P.leer(XLSX.utils.sheet_to_json(wb.Sheets[hoja], { defval: null, raw: true }));
        if (!r.movs.length) { msg('No encontré adelantos ni descuentos en la hoja «' + hoja + '». ¿Es el Excel de «Novedades registradas»?' + (r.errores.length ? ' ' + r.errores.slice(0, 3).join(' · ') : ''), 'mal'); $('pr-res').hidden = true; return; }
        est.movs = r.movs;
        const fs = r.movs.map(m => m.fecha).sort();
        msg(r.movs.length + ' movimientos (de ' + dmy(fs[0]) + ' a ' + dmy(fs[fs.length - 1]) + '); ' + r.ignoradas + ' renglones de otras novedades ignorados.' + (r.errores.length ? ' ⚠ ' + r.errores.length + ' con error y no contados: ' + r.errores.slice(0, 3).join(' · ') + (r.errores.length > 3 ? '…' : '') : ''), r.errores.length ? 'av' : 'ok');
        $('pr-res').hidden = false; pintar();
      } catch (e) { msg('No se pudo leer el archivo: ' + (e.message || e), 'mal'); }
    });
    $('pr-hoy').addEventListener('change', () => { if (est.movs.length) pintar(); });
    $main.addEventListener('click', ev => { const b = ev.target.closest('[data-v]'); if (b) { est.vista = b.dataset.v; pintar(); } });
    $('pr-xlsx').addEventListener('click', () => {
      if (!est.grid || !est.cols) return;
      const L = Tabla._logica, cols = est.cols.filter(c => c.titulo);
      const aoa = [cols.map(c => L.tituloPlano(c.titulo))].concat(est.grid.filtradas().map(f => cols.map(c => (c.tipo === 'n' && c.k !== 'legajo' ? f[c.k] : L.textoDe(c, f)))));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), est.hoja); XLSX.writeFile(wb, 'prestamos_' + (est.vista === 'persona' ? 'por_persona' : 'por_recibo') + '.xlsx');
    });
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaPrestamos = api;
})(typeof self !== 'undefined' ? self : this);
