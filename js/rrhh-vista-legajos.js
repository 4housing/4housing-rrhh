/* ==========================================================================
   RRHH · pantalla «Legajos»: altas (original y última), departamento, antigüedad y días de vacaciones que corresponden. Para que RRHH las revise y las ajuste.
   Se monta con RRHHVistaLegajos.montar({ sb, $main, esc, PERM, XLSX, Vacaciones, Tabla, titulo }).
   Necesita sql/rrhh_10_legajos.sql. Ver: cualquier acceso a RRHH (sección «liquidación»). Editar las altas: sección «config» (la de rrhh_empleados).
   La escala de días por antigüedad (ESCALA_LEY en js/rrhh-vacaciones.js) es la general de la ley, a validar con el contador y el convenio.
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const dmy = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
  const dmyc = iso => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '');
  async function traerTodo(sb, tabla, columnas, orden) {
    const out = [];
    for (let desde = 0; ; desde += 1000) {                       // la base entrega máx. 1000 filas por pedido
      const { data, error } = await orden.reduce((x, c) => x.order(c), sb.from(tabla).select(columnas)).range(desde, desde + 999);
      if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  }
  const nombreCorto = n => RRHHPersona.nombreCorto(n);

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Vacaciones: V, Persona: PE, Tabla, titulo } = ctx, T = ctx.Tango || root.RRHHLegajosTango;
    titulo('Legajos', 'Altas, antigüedad y días de vacaciones que corresponden: para que RRHH los revise y ajuste');
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver los legajos hace falta permiso de <b>Ver</b> en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('config');
    const hoy = new Date(), est = { cats: { catalogo: [], mix: [] }, filas: [], anio: hoy.getFullYear(), grid: null, uid: null, abierto: null, hayColumnas: true, solo: 'activos' };
    const $ = id => document.getElementById(id);
    const attr = t => esc(t).replace(/"/g, '&quot;');

    $main.innerHTML = `
      <div class="barra">
        <label>Año de las vacaciones<input type="number" id="lg-anio" value="${est.anio}" style="width:80px"></label>
        <label>Mostrar<select id="lg-solo"><option value="todos">Todos</option><option value="activos">Solo activos (sin egreso)</option><option value="dif">Solo con diferencias</option></select></label>
        <span class="sp"></span>
        ${puedeEditar && T ? '<button type="button" class="btn" id="lg-tg">Actualizar legajos desde Tango…</button><input type="file" id="lg-tg-f" accept=".xlsx,.xls" style="display:none">' : ''}
        ${T ? '<button type="button" class="btn sec" id="lg-hist">Historial de cambios</button>' : ''}
        <button type="button" class="btn sec" id="lg-xlsx">Exportar a Excel</button>
      </div>
      <div class="est" id="lg-est" style="margin-bottom:8px"></div><div id="lg-tg-panel"></div><div id="lg-hist-panel"></div><div id="lg-tabla"></div><div id="lg-panel"></div><p class="nota" id="lg-nota"></p>`;
    const msg = (t, c) => { const e = $('lg-est'); e.className = 'est ' + (c || ''); e.innerHTML = t || ''; };

    function armar(e) {
      const original = e.alta_original || e.ultima_alta || null, ant = original ? V.antiguedad(original, est.anio + '-12-31') : null, d = original ? V.diasDelAnio(original, est.anio) : null;
      const dif = !!(e.ultima_alta && e.alta_tango && e.ultima_alta !== e.alta_tango);
      return { ...e, original, grupo: PE.grupoDe(e, est.cats), deptoTxt: PE.deptoTxt(e.departamento), ant, dias: d ? d.dias : null, prop: !!(d && d.proporcional), dif, activo: !e.fecha_egreso };
    }
    async function cargar() {
      $('lg-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      try {
        if (!est.uid && sb.auth && sb.auth.getUser) { const u = await sb.auth.getUser(); est.uid = u && u.data && u.data.user ? u.data.user.id : null; }
        est.filas = await traerTodo(sb, 'rrhh_empleados', '*', ['legajo']); est.cats = await PE.cargarCategorias(sb);   // el grupo sale de la categoría, igual que en la pantalla Categorías
        est.hayColumnas = est.filas.length ? 'alta_original' in est.filas[0] : true;
        est.hayGrupo = est.filas.length ? 'grupo' in est.filas[0] : true;
        est.hayMensual = est.filas.length ? 'mensual_desde' in est.filas[0] : true;
        est.hayHoras = est.filas.length ? 'horas_dia' in est.filas[0] : true;
      } catch (e) { $('lg-tabla').innerHTML = '<div class="empty">No pude cargar los legajos: ' + esc(e.message) + '</div>'; return; }
      pintar();
    }
    const visibles = () => est.filas.map(armar).filter(x => est.solo === 'todos' || (est.solo === 'activos' ? x.activo : x.dif || !x.original));
    function pintar() {
      const todas = est.filas.map(armar), sin = todas.filter(x => !x.original).length, dif = todas.filter(x => x.dif).length, tramos = todas.filter(x => x.alta_original && x.ultima_alta && x.alta_original !== x.ultima_alta).length;
      if (!est.hayColumnas) msg('Falta correr <code>sql/rrhh_10_legajos.sql</code> en Supabase para guardar las altas.', 'av');
      else msg('<b>' + todas.length + '</b> legajos · <b>' + tramos + '</b> con alta original distinta de la última · <b>' + dif + '</b> con la última alta distinta de la que informa Tango · <b>' + sin + '</b> sin fecha de alta cargada.', dif || sin ? 'av' : 'ok');
      const cols = [
        { k: 'legajo', titulo: 'Leg.', tipo: 'n', cls: 'izq', sticky: true, min: 52, fijo: true, texto: f => String(f.legajo) },
        { k: 'nombre', titulo: 'Persona', cls: 'izq', sticky: true, min: 118, fijo: true, texto: f => nombreCorto(f.nombre), valor: f => f.nombre, html: f => '<span title="' + attr(f.nombre) + '">' + esc(nombreCorto(f.nombre)) + '</span>' },
        { k: 'grupo', titulo: 'Grupo', cls: 'izq', min: 74, fijo: true, texto: f => PE.grupoTxt(f.grupo), html: f => '<span title="' + attr(f.deptoTxt) + '">' + esc(PE.grupoTxt(f.grupo) || '—') + '</span>' },
        { k: 'deptoTxt', titulo: 'Departamento', cls: 'izq', min: 92, fijo: true, texto: f => f.deptoTxt },
        { k: 'tipo_pago', titulo: 'Pago', cls: 'izq', min: 52, fijo: true, texto: f => (f.tipo_pago === 'jornalizado' ? 'Jornal' : f.tipo_pago === 'mensualizado' ? 'Mensual' : ''), html: f => (f.tipo_pago ? '<span' + (f.mensual_desde ? ' title="Mensualizado desde ' + attr(dmy(f.mensual_desde)) + ' (antes jornalizado)"' : '') + '>' + esc(f.tipo_pago === 'jornalizado' ? 'Jornal' : 'Mensual') + (f.mensual_desde ? '*' : '') + '</span>' : '<span title="Sin definir: Ausentismo lo trata como jornalero" style="color:#b5563f;cursor:help">—</span>') },
        { k: 'alta_original', titulo: 'Alta\noriginal', cls: 'izq', min: 76, fijo: true, texto: f => (f.alta_original && f.ultima_alta && f.alta_original !== f.ultima_alta ? dmyc(f.alta_original) : ''), valor: f => f.original || '' },
        { k: 'ultima_alta', titulo: 'Última\nalta', cls: 'izq', min: 76, fijo: true, texto: f => dmyc(f.ultima_alta), valor: f => f.ultima_alta || '',
          html: f => esc(dmyc(f.ultima_alta)) + (f.dif ? ' <span title="Tango informa otra fecha de ingreso: ' + attr(dmy(f.alta_tango)) + '" style="color:#b5563f;cursor:help">⚠</span>' : '') },
        { k: 'ant', titulo: 'Antigüedad\nal 31/12', cls: 'izq', min: 84, fijo: true, texto: f => (f.ant ? f.ant.anios + ' a ' + f.ant.meses + ' m' : ''), valor: f => (f.ant ? f.ant.totalDias : -1) },
        { k: 'dias', titulo: 'Días del\naño', tipo: 'n', min: 62, fijo: true, texto: f => (f.dias == null ? '' : f.dias + (f.prop ? '*' : '')), valor: f => (f.dias == null ? -1 : f.dias) },
        { k: 'egreso', titulo: 'Egreso', cls: 'izq', min: 72, fijo: true, texto: f => dmyc(f.fecha_egreso), valor: f => f.fecha_egreso || '' },
        { k: 'acc', titulo: '', cls: 'izq', min: 56, fijo: true, texto: () => '', html: f => (puedeEditar && est.hayColumnas ? '<button type="button" class="btn-mini" data-ed="' + f.legajo + '">Editar</button>' : '') }];
      est.cols = cols;
      est.grid = Tabla.crear({ el: $('lg-tabla'), id: 'legajos-v1', compacta: true, columnas: cols, esc, filaAttrs: f => (f.dif || !f.original ? 'style="background:#fbf6e6"' : (!f.activo ? 'style="color:#8a8776"' : '')), pie: rows => ['', 'TOTAL · ' + rows.length, '', '', '', '', '', '', '', '', ''] });
      est.grid.render(visibles());
      $('lg-nota').innerHTML = '<b>Cómo leerlo:</b> «Alta original» es la más antigua, con la antigüedad reconocida si hubo bajas y reingresos (solo se muestra cuando hay dos fechas; en blanco = no hay otra cargada). La <b>antigüedad</b> y los <b>días del año</b> se calculan desde la alta original hasta el 31/12 del año elegido, con la escala de la ley '
        + '(hasta 5 años 14 días, más de 5 y hasta 10 → 21, más de 10 y hasta 20 → 28, más de 20 → 35). <b>*</b> = ingresó ese año: proporcional, 1 día cada 20 corridos trabajados. <b>Esta escala está a validar con el contador y el convenio.</b> '
        + 'Fondo amarillo = falta la fecha de alta o la última alta no coincide con Tango (⚠, el cursor muestra la fecha de Tango). ' + (puedeEditar ? 'Tocá <b>Editar</b> para ajustar las altas.' : 'Para editar las altas hace falta permiso de «Editar» en la sección de configuración (se pide a dirección en el portal).');
    }
    $('lg-anio').addEventListener('change', ev => { const n = Number(ev.target.value); if (n >= 2000 && n <= 2100) { est.anio = n; pintar(); } });
    $('lg-solo').value = est.solo;
    $('lg-solo').addEventListener('change', ev => { est.solo = ev.target.value; pintar(); });

    function abrir(leg) {
      const e = est.filas.find(x => x.legajo === Number(leg)); if (!e) return; est.abierto = e.legajo;
      $('lg-panel').innerHTML = `<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>${esc(e.nombre)} · legajo ${e.legajo}</h3><button type="button" class="btn sec" id="lg-cerrar">Cerrar</button></div><div class="card-b">
        <div class="barra"><label>Alta original (la más antigua, con antigüedad reconocida)<input type="date" id="lg-ao" value="${e.alta_original || ''}"></label>
        <label>Última alta<input type="date" id="lg-ua" value="${e.ultima_alta || ''}"></label>
        <label>Egreso<input type="date" id="lg-eg" value="${e.fecha_egreso || ''}"></label>
        ${est.hayGrupo ? '<label>Grupo<select id="lg-gr"><option value="">(según su categoría: ' + esc(PE.grupoTxt(PE.grupoDe({ ...e, grupo: null }, est.cats)) || 'sin categoría') + ')</option>' + Object.entries(PE.GRUPOS).map(([k, v]) => '<option value="' + k + '"' + (e.grupo === k ? ' selected' : '') + '>' + esc(v) + '</option>').join('') + '</select></label>' : ''}
        <label>Tipo de pago<select id="lg-tp"><option value="">(sin definir)</option><option value="jornalizado"${e.tipo_pago === 'jornalizado' ? ' selected' : ''}>Jornalizado</option><option value="mensualizado"${e.tipo_pago === 'mensualizado' ? ' selected' : ''}>Mensualizado</option></select></label>
        ${est.hayMensual ? '<label title="Solo si fue jornalero y pasó a mensualizado: Ausentismo lo cuenta hasta el mes anterior">Mensualizado desde<input type="date" id="lg-md" value="' + (e.mensual_desde || '') + '"></label>' : ''}
        ${est.hayHoras ? '<label title="Solo si no cumple la jornada general (media jornada). Vacío = la general. Ausentismo la usa para pasar días a horas.">Horas por día<input type="number" id="lg-hd" min="1" max="24" step="0.5" style="width:70px" placeholder="general" value="' + (e.horas_dia || '') + '"></label>' : ''}
        <button type="button" class="btn" id="lg-guardar">Guardar</button></div>
        <p class="nota" style="margin-bottom:0">Tango informa como ingreso: <b>${esc(dmy(e.alta_tango) || 'sin dato')}</b>. Si dejás la alta original vacía, se usa la última alta. Queda registrado quién y cuándo ajustó las altas. El <b>grupo</b> se define acá, a mano, y es el que ven todas las solapas; si lo dejás en «según su categoría» se deduce del Catálogo de Categorías.${est.hayGrupo ? '' : ' <b>Falta correr sql/rrhh_33_empleado_grupo.sql en Supabase para poder asignar el grupo.</b>'}</p><div class="est" id="lg-msg" style="margin-top:8px"></div></div></div>`;
      $('lg-panel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    $('lg-tabla').addEventListener('click', ev => { const b = ev.target.closest('button[data-ed]'); if (b) abrir(b.dataset.ed); });
    $('lg-panel').addEventListener('click', async ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.id === 'lg-cerrar') { est.abierto = null; $('lg-panel').innerHTML = ''; return; }
      if (b.id !== 'lg-guardar') return;
      const ao = $('lg-ao').value || null, ua = $('lg-ua').value || null, eg = $('lg-eg').value || null, m = $('lg-msg');
      const falla = t => { m.className = 'est mal'; m.textContent = t; };
      if (ao && ua && ao > ua) return falla('La alta original no puede ser posterior a la última alta.');
      if (eg && ua && eg < ua) return falla('El egreso no puede ser anterior a la última alta.');
      b.disabled = true;
      try {
        const antes = est.filas.find(x => x.legajo === est.abierto) || {};
        const { data, error } = await sb.from('rrhh_empleados').update({ alta_original: ao, ultima_alta: ua, fecha_egreso: eg, alta_ajustada_por: est.uid, alta_ajustada_en: new Date().toISOString(), tipo_pago: $('lg-tp').value || null, ...(est.hayHoras && $('lg-hd') ? { horas_dia: ($('lg-hd').value ? Number($('lg-hd').value) : null) } : {}), ...(est.hayMensual && $('lg-md') ? { mensual_desde: $('lg-md').value || null } : {}), ...(est.hayGrupo && $('lg-gr') ? { grupo: $('lg-gr').value || null } : {}) }).eq('legajo', est.abierto).select();
        if (error) throw new Error(error.message);
        const i = est.filas.findIndex(x => x.legajo === est.abierto); if (i >= 0 && data[0]) est.filas[i] = data[0];
        if (T && data[0]) { const av = await T.registrar(sb, est.abierto, T.cambiosEdicion(antes, data[0], ['alta_original', 'ultima_alta', 'fecha_egreso', 'grupo', 'tipo_pago', 'mensual_desde', 'horas_dia']), 'Manual (Legajos)'); if (av) alert(av); }
        est.abierto = null; $('lg-panel').innerHTML = ''; pintar();
      } catch (e) { falla('No se pudo guardar: ' + e.message); b.disabled = false; }
    });
    $('lg-xlsx').addEventListener('click', () => {
      if (!est.grid || !est.cols) return;
      const L = Tabla._logica, cols = est.cols.filter(c => c.titulo);
      const aoa = [cols.map(c => L.tituloPlano(c.titulo))].concat(est.grid.filtradas().map(f => cols.map(c => L.textoDe(c, f))));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Legajos'); XLSX.writeFile(wb, 'legajos_antiguedad_' + est.anio + '.xlsx');
    });

    // ---- actualizar desde el export de Legajos de Tango + historial ----
    const fe = x => (x ? dmy(x) : '—');
    function valTxt(campo, v) { if (v == null || v === '') return '—'; return /alta|egreso|desde/.test(campo) ? fe(v) : String(v); }
    if ($('lg-tg')) {
      $('lg-tg').addEventListener('click', () => { $('lg-tg-f').value = ''; $('lg-tg-f').click(); });
      $('lg-tg-f').addEventListener('change', async ev => {
        const f = ev.target.files[0]; if (!f) return; const P = $('lg-tg-panel');
        P.innerHTML = '<div class="empty">Leyendo el archivo…</div>';
        try {
          const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
          let res = null;
          for (const n of wb.SheetNames) { const m = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true }); if (T.esFormato(m)) { res = T.leer(m); break; } }
          if (!res) throw new Error('No parece el export de Legajos de Tango (faltan «Número», «Código de departamento» y «Código de categoría»).');
          if (res.errores.length) throw new Error(res.errores.join(' '));
          const C = T.comparar(res.filas, est.filas); est.tg = { res, C };
          const porC = {}; C.cambios.forEach(c => { porC[c.campo] = (porC[c.campo] || 0) + 1; });
          const nom = est.filas.reduce((a, e) => (a[e.legajo] = e.nombre, a), {});
          const resumen = Object.entries(porC).map(([k, n]) => n + ' de ' + (T.ETIQUETAS[k] || k).toLowerCase()).join(' · ') || 'ningún cambio';
          P.innerHTML = '<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>Actualizar desde Tango: vista previa</h3><button type="button" class="btn sec" id="lg-tg-x">Cerrar</button></div><div class="card-b">'
            + '<div class="est ' + (C.cambios.length ? 'av' : 'ok') + '"><b>' + res.filas.length + '</b> legajos en el archivo · <b>' + C.iguales + '</b> sin cambios · cambios: ' + esc(resumen) + (C.nuevos.length ? ' · <b>' + C.nuevos.length + '</b> legajos nuevos' : '') + (C.noEnArchivo.length ? ' · ' + C.noEnArchivo.length + ' legajos de la app que no están en el archivo (no se tocan)' : '') + '.</div>'
            + (res.avisos.length ? '<p class="nota">' + res.avisos.map(esc).join('<br>') + '</p>' : '')
            + '<div id="lg-tg-t"></div><div class="barra" style="margin-top:8px">' + (C.cambios.length ? '<button type="button" class="btn" id="lg-tg-ok">Aplicar ' + C.cambios.length + ' cambios</button>' : '') + '</div><div class="est" id="lg-tg-m" style="margin-top:8px"></div>'
            + '<p class="nota" style="margin-bottom:0">Se actualizan: nombre («Apellido, Nombre», sin apellido materno), departamento, categoría de recibo, ingreso y egreso. Un dato vacío en el archivo no borra el que ya está. La categoría de efectivo y el grupo se siguen definiendo a mano. Cada cambio queda en el historial.</p></div></div>';
          if (C.cambios.length) Tabla.crear({ el: $('lg-tg-t'), id: 'legajos-tango-prev', compacta: true, esc, columnas: [
            { k: 'legajo', titulo: 'Leg.', tipo: 'n', cls: 'izq', min: 50, fijo: true, texto: c => String(c.legajo) },
            { k: 'p', titulo: 'Persona', cls: 'izq', min: 120, fijo: true, texto: c => nombreCorto(nom[c.legajo] || (res.filas.find(x => x.legajo === c.legajo) || {}).nombre || ''), valor: c => nom[c.legajo] || '' },
            { k: 'campo', titulo: 'Dato', cls: 'izq', min: 100, fijo: true, texto: c => T.ETIQUETAS[c.campo] || c.campo },
            { k: 'antes', titulo: 'Antes', cls: 'izq', min: 110, fijo: true, texto: c => valTxt(c.campo, c.antes) },
            { k: 'despues', titulo: 'Ahora', cls: 'izq', min: 110, fijo: true, texto: c => valTxt(c.campo, c.despues) }] }).render(C.cambios);
        } catch (e) { P.innerHTML = '<div class="est mal" style="margin-top:14px">' + esc(e.message) + '</div>'; }
      });
      $('lg-tg-panel').addEventListener('click', async ev => {
        const b = ev.target.closest('button'); if (!b) return;
        if (b.id === 'lg-tg-x') { est.tg = null; $('lg-tg-panel').innerHTML = ''; return; }
        if (b.id !== 'lg-tg-ok' || !est.tg) return;
        b.disabled = true; const m = $('lg-tg-m'); m.className = 'est'; m.textContent = 'Aplicando…';
        try { const r = await T.guardar(sb, est.tg.res, 'Importación de Tango'); est.tg = null; await cargar(); $('lg-tg-panel').innerHTML = '<div class="est ok" style="margin-top:14px">Listo: ' + r.cambios + ' cambios en ' + r.legajosCambiados + ' legajos' + (r.nuevos ? ' y ' + r.nuevos + ' legajos nuevos' : '') + '. Quedaron en el historial.</div>'; }
        catch (e) { m.className = 'est mal'; m.textContent = 'No se pudo aplicar: ' + e.message; b.disabled = false; }
      });
    }
    if ($('lg-hist')) $('lg-hist').addEventListener('click', async () => {
      const P = $('lg-hist-panel'); if (P.innerHTML) { P.innerHTML = ''; return; }
      P.innerHTML = '<div class="empty">Cargando historial…</div>';
      try {
        const h = await traerTodo(sb, 'rrhh_legajo_historial', '*', ['id']), nom = est.filas.reduce((a, e) => (a[e.legajo] = e.nombre, a), {}); h.reverse();
        P.innerHTML = '<div class="card" style="max-width:none;margin-top:14px"><div class="card-h"><h3>Historial de cambios de los legajos</h3></div><div class="card-b"><div id="lg-h-t"></div><p class="nota" style="margin-bottom:0">Filtrá por legajo, dato u origen. Los cambios vienen de la actualización desde Tango o de ediciones a mano.</p></div></div>';
        Tabla.crear({ el: $('lg-h-t'), id: 'legajos-historial', compacta: true, esc, columnas: [
          { k: 'cuando', titulo: 'Fecha', cls: 'izq', min: 84, fijo: true, texto: r => dmyc((r.cambiado_en || '').slice(0, 10)), valor: r => r.cambiado_en || '' },
          { k: 'legajo', titulo: 'Leg.', tipo: 'n', cls: 'izq', min: 50, fijo: true, texto: r => String(r.legajo) },
          { k: 'p', titulo: 'Persona', cls: 'izq', min: 120, fijo: true, texto: r => nombreCorto(nom[r.legajo] || ''), valor: r => nom[r.legajo] || '' },
          { k: 'campo', titulo: 'Dato', cls: 'izq', min: 100, fijo: true, texto: r => T.ETIQUETAS[r.campo] || r.campo },
          { k: 'antes', titulo: 'Antes', cls: 'izq', min: 100, fijo: true, texto: r => valTxt(r.campo, r.antes) },
          { k: 'despues', titulo: 'Ahora', cls: 'izq', min: 100, fijo: true, texto: r => valTxt(r.campo, r.despues) },
          { k: 'origen', titulo: 'Origen', cls: 'izq', min: 100, fijo: true, texto: r => r.origen || '' }] }).render(h);
      } catch (e) { P.innerHTML = '<div class="est mal" style="margin-top:14px">No pude leer el historial: ' + esc(e.message) + ' ¿Se corrió <code>sql/rrhh_35_legajo_historial.sql</code>?</div>'; }
    });
    await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaLegajos = api;
})(typeof self !== 'undefined' ? self : this);
