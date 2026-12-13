/* ==========================================================================
   RRHH · solapa «Préstamos»: adelantos de sueldo según las NOVEDADES de Delta (cuándo se dan y cuándo se proyecta devolverlos).
   Se monta con RRHHVistaPrestamos.montar({ sb, $main, esc, PERM, XLSX, Prestamos, Tabla, titulo }).
   Se sube el Excel «Novedades registradas» de Delta y se calcula en pantalla. Solo los movimientos ADELANTO/DESCADEL (no el Excel) se pueden guardar en rrhh_prestamo_mov (sql/rrhh_42):
   al abrir la solapa se cargan los guardados. Guardar reemplaza la carga anterior.
   La conciliación contable se hace aparte. Permiso: sección «liquidación» (Ver para mirar, Editar para guardar).
   ========================================================================== */
(function (root) {
  'use strict';
  const $$ = n => Math.round(n).toLocaleString('es-AR');
  const dmy = iso => (iso ? iso.split('-').reverse().join('/') : '');
  const mmyy = m => m.slice(5, 7) + '/' + m.slice(0, 4);
  const corto = n => { const [ap, resto] = String(n || '').split(','); const no = String(resto || '').trim().split(' ')[0] || ''; return ap.trim() + (no ? ', ' + no.slice(0, 3) + '.' : ''); };
  const hoyIso = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const ETQ = { saldado: ['Saldado', '#e8f0e0', '#3d5a1f'], plan: ['Con plan', '#d6e9f8', '#1d4f7a'], sinplan: ['Sin plan', '#ffe0b3', '#8a4a00'], demas: ['De más', '#f8d7d4', '#a5271f'] };

  const RECUERDO = {};   // estado de la pantalla en memoria de la página: sobrevive al cambiar de solapa y se pierde al refrescar
  function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla, titulo } = ctx, P = ctx.Prestamos || root.RRHHPrestamos;
    titulo('Préstamos', 'Adelantos de sueldo: cuándo se dan y cuándo se devuelven (según las novedades)');
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver los préstamos hace falta permiso de <b>Ver</b> en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('liquidacion');
    const est = RECUERDO.est || (RECUERDO.est = { movs: [], vista: 'persona', grid: null, cols: null, sinGuardar: false, guardadoEn: null, hoy: '' });
    const $ = id => document.getElementById(id);
    $main.innerHTML = '<div class="card"><div class="card-b"><div class="barra">'
      + '<label>Excel «Novedades registradas» de Delta<input type="file" id="pr-file" accept=".xlsx,.xls"></label>'
      + '<label>Hoy es<input type="date" id="pr-hoy" value="' + (est.hoy || hoyIso()) + '"></label></div>'
      + '<p class="nota" style="margin:6px 0 0">Se usan solo ADELANTO y DESCADEL, de todas las fechas del archivo. Los descuentos con fecha posterior a «Hoy es» son la <b>proyección</b>. El archivo en sí no se guarda: se lee en tu navegador. Lo que se puede guardar son solo los movimientos de adelantos y descuentos, para no tener que volver a cargarlos.</p>'
      + '<div class="barra" id="pr-gbar" style="margin-top:8px;display:none"><button type="button" class="btn" id="pr-guardar">Guardar esta carga</button><span class="nota" style="margin:0">Reemplaza lo guardado antes.</span></div>'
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

    const lote = r => ({ fecha: r.fecha, legajo: r.legajo, nombre: r.nombre || '', tipo: r.tipo, importe: Number(r.importe) });
    async function cargarGuardados() {
      if (est.movs.length) { msg('Se conservan los datos que ya estaban en pantalla.' + (est.sinGuardar ? ' Esta carga todavía no está guardada.' : ''), 'ok'); $('pr-res').hidden = false; $('pr-gbar').style.display = est.sinGuardar && puedeEditar ? '' : 'none'; pintar(); return; }
      if (!sb) return;
      msg('Cargando los datos guardados…');
      try {
        const rows = []; let desde = 0;
        for (;;) {
          const q = await sb.from('rrhh_prestamo_mov').select('fecha,legajo,nombre,tipo,importe,cargado_en').order('id', { ascending: true }).range(desde, desde + 999);
          if (q.error) throw new Error(q.error.message);
          if (!q.data || !q.data.length) break;          // se sigue hasta una página vacía: si la base entrega menos de 1000 por pedido, igual se lee todo
          rows.push(...q.data); desde += q.data.length;
        }
        if (est.sinGuardar) return;                                                  // si ya subió un Excel mientras se leía lo guardado, no se pisa
        if (!rows.length) { msg('Todavía no hay una carga guardada. Subí el Excel y, si querés conservarla, apretá «Guardar esta carga».'); return; }
        est.movs = rows.map(lote); est.guardadoEn = rows.map(x => x.cargado_en).sort().pop(); est.sinGuardar = false;
        const fs = est.movs.map(m => m.fecha).sort();
        msg('Carga guardada el ' + dmy(String(est.guardadoEn).slice(0, 10)) + ': ' + est.movs.length + ' movimientos (de ' + dmy(fs[0]) + ' a ' + dmy(fs[fs.length - 1]) + '). Para actualizarla, subí un Excel nuevo y guardalo.', 'ok');
        $('pr-res').hidden = false; pintar();
      } catch (e) { msg('No pude leer lo guardado (' + (e.message || e) + '). ¿Se corrió sql/rrhh_42_prestamos_mov.sql? Podés subir el Excel igual, pero no se va a poder guardar.', 'av'); }
    }
    $('pr-guardar').addEventListener('click', async () => {
      if (!est.movs.length || !est.sinGuardar) return;
      const b = $('pr-guardar'); b.disabled = true; msg('Guardando…');
      const id = (self.crypto && self.crypto.randomUUID) ? self.crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const n = Math.random() * 16 | 0; return (c === 'x' ? n : (n & 3 | 8)).toString(16); });
      try {
        for (let i = 0; i < est.movs.length; i += 500) {
          const { error } = await sb.from('rrhh_prestamo_mov').insert(est.movs.slice(i, i + 500).map(m => ({ lote: id, fecha: m.fecha, legajo: m.legajo, nombre: m.nombre || null, tipo: m.tipo, importe: m.importe })));
          if (error) throw new Error(error.message);
        }
        const d = await sb.from('rrhh_prestamo_mov').delete().neq('lote', id);       // recién ahora se borra la carga anterior
        if (d.error) throw new Error('se guardó lo nuevo pero no se pudo borrar lo anterior: ' + d.error.message);
        est.sinGuardar = false; est.guardadoEn = new Date().toISOString(); $('pr-gbar').style.display = 'none';
        msg('Guardado: ' + est.movs.length + ' movimientos. La próxima vez que abras Préstamos se cargan solos.', 'ok');
      } catch (e) {
        await sb.from('rrhh_prestamo_mov').delete().eq('lote', id);                   // no deja una carga a medias
        msg('No se pudo guardar: ' + (e.message || e) + ' (¿se corrió sql/rrhh_42_prestamos_mov.sql y tenés permiso de Editar en Liquidación?)', 'mal');
      } finally { b.disabled = false; }
    });
    $('pr-file').addEventListener('change', async ev => {
      const f = ev.target.files[0]; if (!f) return;
      setTimeout(() => { try { ev.target.value = ''; } catch (e) { /* algunos navegadores no dejan limpiar */ } }, 0);   // así se puede volver a elegir el mismo archivo
      msg('Leyendo…');
      try {
        const wb = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
        const hoja = wb.SheetNames.find(s => /novedades/i.test(s) && /registradas/i.test(s)) || wb.SheetNames.find(s => !/ayuda/i.test(s));
        const r = P.leer(XLSX.utils.sheet_to_json(wb.Sheets[hoja], { defval: null, raw: true }));
        if (!r.movs.length) { msg('No encontré adelantos ni descuentos en la hoja «' + hoja + '». ¿Es el Excel de «Novedades registradas»?' + (r.errores.length ? ' ' + r.errores.slice(0, 3).join(' · ') : ''), 'mal'); $('pr-res').hidden = true; return; }
        est.movs = r.movs; est.sinGuardar = true; $('pr-gbar').style.display = puedeEditar && sb ? '' : 'none';
        const fs = r.movs.map(m => m.fecha).sort();
        msg(r.movs.length + ' movimientos (de ' + dmy(fs[0]) + ' a ' + dmy(fs[fs.length - 1]) + '); ' + r.ignoradas + ' renglones de otras novedades ignorados.' + (r.errores.length ? ' ⚠ ' + r.errores.length + ' con error y no contados: ' + r.errores.slice(0, 3).join(' · ') + (r.errores.length > 3 ? '…' : '') : ''), r.errores.length ? 'av' : 'ok');
        $('pr-res').hidden = false; pintar();
      } catch (e) { msg('No se pudo leer el archivo: ' + (e.message || e), 'mal'); }
    });
    cargarGuardados();
    $('pr-hoy').addEventListener('change', () => { est.hoy = $('pr-hoy').value; if (est.movs.length) pintar(); });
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
