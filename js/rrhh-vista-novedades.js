/* ==========================================================================
   RRHH · pantalla «Novedades»: renglones para el Excel de importación de Delta (justificaciones, licencias, vacaciones, adelantos y descuentos).
   Se monta con RRHHVistaNovedades.montar({ sb, $main, esc, PERM, XLSX, Novedades, Tabla, titulo }).
   Los renglones se guardan en rrhh_novedades_carga (sql/rrhh_07_novedades.sql); el Excel sale de lo pendiente y lo marca como exportado.
   Las horas extra NO se cargan acá: las calcula Delta desde las fichadas depuradas.
   Ver y editar: sección «liquidación».
   ========================================================================== */
(function (root) {
  'use strict';
  const pad = n => String(n).padStart(2, '0');
  const dmy = iso => (iso ? iso.split('-').reverse().join('/') : '');
  const hoyIso = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  async function traerTodo(sb, tabla, columnas, orden) {
    const out = [];
    for (let desde = 0; ; desde += 1000) {                       // la base entrega máx. 1000 filas por pedido
      const q = orden.reduce((x, c) => x.order(c), sb.from(tabla).select(columnas));
      const { data, error } = await q.range(desde, desde + 999);
      if (error) throw new Error(tabla + ': ' + error.message);
      out.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return out;
  }

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Novedades: N, Tabla, Combo, titulo } = ctx, C = ctx.Codigos || root.RRHHCodigos;
    titulo('Novedades', 'Recibo de sueldo (Delta) y pagos en efectivo');
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver las novedades hace falta permiso de <b>Ver</b> en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('liquidacion');
    const hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { empleados: [], combo: null, filas: [], nombres: new Map(), uid: null, filtro: 'pend', empresa: 'todas', mes: mesHoy, grid: null };
    
    const $ = id => document.getElementById(id);

    $main.innerHTML = `
      <div class="barra"><button type="button" class="btn" data-nvtab="recibo">Recibo (Delta)</button> <button type="button" class="btn sec" data-nvtab="efectivo">Efectivo</button></div>
      <div id="nv-recibo"><div class="barra"><button type="button" class="btn" data-nvsub="app">Cargadas en la app</button> <button type="button" class="btn sec" data-nvsub="tango">Registradas en Tango</button></div>
      <div id="nv-app">
      ${puedeEditar ? `<div class="card"><div class="card-h"><h3>Agregar una novedad</h3></div><div class="card-b">
        <div class="barra">
          <label>Empresa<select id="nv-empresa">${Object.entries(N.EMPRESAS).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('')}</select></label>
          <label>Fecha<input type="date" id="nv-fecha" value="${hoyIso()}"></label>
          <label>Persona<span id="nv-persona"></span></label>
          <label>Código (los habilitados en Delta)<select id="nv-codigo" style="min-width:190px"></select></label>
          <label>Cantidad<input type="text" id="nv-cant" inputmode="decimal" style="width:80px" placeholder="p. ej. 7,5"></label>
          <label>Valor<input type="text" id="nv-valor" inputmode="decimal" style="width:110px" placeholder="importe"></label>
          <label>Observaciones<input type="text" id="nv-obs" maxlength="200" size="30"></label>
          <button type="button" class="btn" id="nv-agregar">Agregar</button>
        </div>
        <div class="est" id="nv-msg" style="margin-top:8px"></div>
        <p class="nota" style="margin-bottom:0">Cantidad = horas (o lo que use ese código en Delta); Valor = importe, para adelantos y descuentos. Cargá una de las dos. Los códigos son los habilitados hoy en cada empresa; si aparece uno nuevo en Delta se agrega a la lista (no se escribe a mano).
        Las <b>horas extra no se cargan acá</b>: las calcula Delta desde las fichadas depuradas.</p></div></div>` : '<div class="est av">Tu usuario puede ver las novedades pero no cargarlas.</div>'}
      <div class="barra">
        <label>Empresa<select id="nv-f-empresa"><option value="todas">Todas</option>${Object.entries(N.EMPRESAS).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('')}</select></label>
        <label>Mes<select id="nv-f-mes"></select></label>
        <label>Mostrar<select id="nv-filtro"><option value="pend">Pendientes de exportar</option><option value="todas">Todas</option></select></label>
        <span class="sp"></span>
        <button type="button" class="btn" id="nv-exportar" ${puedeEditar ? '' : 'disabled'} title="Baja el Excel de lo pendiente de la empresa y el mes elegidos, y lo marca como exportado. Delta se importa por empresa: elegí una.">Exportar pendientes para Delta</button>
        <button type="button" class="btn sec" id="nv-vacplan" ${puedeEditar ? '' : 'disabled'} title="Genera las novedades de vacaciones (VACJOR / VACM) de los tramos del plan anual que empiezan en el mes elegido. Muestra la lista y pide confirmación; no duplica las que ya existen.">Generar vacaciones del plan</button>
        <button type="button" class="btn sec" id="nv-xlsx" title="Lo que se ve en la tabla, con filtros y orden, sin marcar nada">Exportar la tabla a Excel</button>
      </div>
      <div class="est" id="nv-est" style="margin-bottom:8px"></div>
      <div id="nv-tabla"></div></div>
      <div id="nv-tango" hidden></div></div>
      <div id="nv-efectivo" hidden></div>`;

    const msg = (t, c) => { const e = $('nv-msg'); if (e) { e.className = 'est ' + (c || ''); e.textContent = t || ''; } };
    const delMes = f => est.mes === 'todos' || f.fecha.slice(0, 7) === est.mes;
    const delFiltro = f => (est.empresa === 'todas' || f.empresa === est.empresa) && delMes(f);
    const visibles = () => est.filas.filter(f => delFiltro(f) && (est.filtro !== 'pend' || !f.exportado_en));

    function llenarCodigos() { const e = $('nv-empresa'), c = $('nv-codigo'); if (e && c) { const actual = c.value; c.innerHTML = C.opciones(C.lista(e.value), actual, esc); } }
    function montarCombo() {
      const el = $('nv-persona'); if (!el || !Combo) return;
      est.combo = Combo.montar(el, { opciones: est.empleados.map(e => ({ legajo: e.legajo, nombre: e.nombre, depto: e.departamento ? e.departamento.replace(/^GERENCIA /, '') : '', egresado: !!e.fecha_egreso })) });
    }
    async function cargar() {
      $('nv-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      try {
        if (!est.uid && sb.auth && sb.auth.getUser) { const u = await sb.auth.getUser(); est.uid = u && u.data && u.data.user ? u.data.user.id : null; }
        const [nov, emp] = await Promise.all([traerTodo(sb, 'rrhh_novedades_carga', '*', ['fecha', 'legajo', 'id']), traerTodo(sb, 'rrhh_empleados', '*', ['legajo'])]);
        est.empleados = emp; est.nombres = new Map(emp.map(e => [e.legajo, e.nombre])); est.filas = nov; pintar(); montarCombo();
      } catch (e) {
        $('nv-tabla').innerHTML = '<div class="empty">No pude cargar las novedades: ' + esc(e.message) + '<br>¿Se corrió <code>sql/rrhh_07_novedades.sql</code> en Supabase?</div>';
      }
    }
    function pintar() {
      const meses = [...new Set(est.filas.map(f => f.fecha.slice(0, 7)).concat(mesHoy))].sort().reverse();
      $('nv-f-mes').innerHTML = '<option value="todos">Todos los meses</option>' + meses.map(m => '<option value="' + m + '">' + m.split('-').reverse().join('/') + '</option>').join('');
      $('nv-f-mes').value = est.mes; $('nv-f-empresa').value = est.empresa;
      const pend = est.filas.filter(f => !f.exportado_en), pe = e => pend.filter(f => f.empresa === e).length;
      $('nv-est').className = 'est ' + (pend.length ? 'av' : 'ok');
      $('nv-est').innerHTML = pend.length ? 'Pendientes de exportar a Delta (todos los meses): ' + Object.entries(N.EMPRESAS).map(([k, v]) => '<b>' + pe(k) + '</b> en ' + esc(v)).join(' · ') + '.' : 'No hay novedades pendientes de exportar.';
      const cols = [
        { k: 'acc', titulo: '', cls: 'izq', sticky: true, fijo: true, min: 150, anchoMin: 150, texto: () => '', html: f => (puedeEditar && !f.exportado_en ? '<button type="button" class="btn-mini" data-obs="' + esc(f.id) + '" title="Cambiar la observación de esta novedad">Editar obs.</button> <button type="button" class="btn-mini" data-del="' + esc(f.id) + '">Borrar</button>' : '') },
        { k: 'fecha', titulo: 'Fecha', cls: 'izq', sticky: true, min: 90, texto: f => dmy(f.fecha), valor: f => f.fecha },
        { k: 'empresa', titulo: 'Empresa', cls: 'izq', min: 90, texto: f => (f.empresa === '4H_OC' ? '4H OC' : f.empresa) },
        { k: 'legajo', titulo: 'Legajo', tipo: 'n', cls: 'izq', min: 60, texto: f => String(f.legajo) },
        { k: 'persona', titulo: 'Persona', cls: 'izq', min: 190, texto: f => est.nombres.get(f.legajo) || '(sin padrón)' },
        { k: 'codigo', titulo: 'Código', cls: 'izq', min: 100 },
        { k: 'descripcion', titulo: 'Descripción', cls: 'izq', min: 140, texto: f => C.descripcion(f.empresa, f.codigo) },
        { k: 'cantidad', titulo: 'Cantidad', tipo: 'n', texto: f => (Number(f.cantidad) ? String(Number(f.cantidad)).replace('.', ',') : ''), valor: f => Number(f.cantidad) },
        { k: 'valor', titulo: 'Valor', tipo: 'n', texto: f => (Number(f.valor) ? Number(f.valor).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''), valor: f => Number(f.valor) },
        { k: 'observaciones', titulo: 'Observaciones', cls: 'izq', min: 200, texto: f => f.observaciones || '' },
        { k: 'origen', titulo: 'Origen', cls: 'izq', texto: f => (f.origen === 'fichadas' ? 'Desde Fichadas' : f.origen === 'vacaciones' ? 'Vacaciones' : 'Manual') },
        { k: 'estado', titulo: 'Estado', cls: 'izq', min: 130, texto: f => (f.exportado_en ? 'Exportada ' + dmy(f.exportado_en.slice(0, 10)) : 'Pendiente'), valor: f => (f.exportado_en ? 1 : 0) }];
      est.grid = Tabla.crear({ el: $('nv-tabla'), id: 'novedades-v2', columnas: cols, esc,
        pie: rows => ['', '', '', '', 'TOTAL · ' + rows.length + ' renglones', '', '', String(rows.reduce((s, f) => s + Number(f.cantidad), 0)).replace('.', ','), rows.reduce((s, f) => s + Number(f.valor), 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), '', '', ''] });
      est.grid.render(visibles());
    }
    $('nv-filtro').addEventListener('change', ev => { est.filtro = ev.target.value; pintar(); });
    $('nv-f-empresa').addEventListener('change', ev => { est.empresa = ev.target.value; pintar(); });
    $('nv-f-mes').addEventListener('change', ev => { est.mes = ev.target.value; pintar(); });

    $('nv-tabla').addEventListener('click', async ev => {
      const o = ev.target.closest('button[data-obs]');
      if (o) {
        const f = est.filas.find(x => x.id === o.dataset.obs); if (!f || f.exportado_en) return;
        const nueva = window.prompt('Observación de la novedad ' + f.codigo + ' · legajo ' + f.legajo + ' · ' + dmy(f.fecha) + ' (máx. 200 caracteres; vacío = sin observación):', f.observaciones || '');
        if (nueva === null) return;
        const obs = nueva.trim().slice(0, 200);
        const { error } = await sb.from('rrhh_novedades_carga').update({ observaciones: obs || null }).eq('id', f.id).is('exportado_en', null);
        if (error) { alert('No se pudo guardar la observación: ' + error.message); return; }
        f.observaciones = obs || null; pintar(); return;
      }
      const b = ev.target.closest('button[data-del]'); if (!b) return;
      const f = est.filas.find(x => x.id === b.dataset.del); if (!f || f.exportado_en) return;
      if (!window.confirm('¿Borrar la novedad ' + f.codigo + ' del legajo ' + f.legajo + ' (' + dmy(f.fecha) + ')?')) return;
      const { error } = await sb.from('rrhh_novedades_carga').delete().eq('id', f.id);
      if (error) { alert('No se pudo borrar: ' + error.message); return; }
      est.filas = est.filas.filter(x => x.id !== f.id); pintar();
    });

    const vacplan = $('nv-vacplan');
    if (vacplan) vacplan.addEventListener('click', async () => {
      const V = root.RRHHVacaciones;
      if (!V || !V.novedadesDeTramos) { alert('Falta cargar el módulo de Vacaciones.'); return; }
      if (est.mes === 'todos') { alert('Elegí un mes en el filtro «Mes» para generar las vacaciones de ese mes.'); return; }
      const d = est.mes + '-01', h = est.mes + '-' + pad(new Date(Number(est.mes.slice(0, 4)), Number(est.mes.slice(5, 7)), 0).getDate());
      vacplan.disabled = true;
      try {
        const lejos = new Date(Date.parse(d + 'T12:00:00Z') - 120 * 86400000).toISOString().slice(0, 10);
        const [tr, imp] = await Promise.all([traerTodo(sb, 'rrhh_vac_tango_tramos', 'legajo,desde,hasta', ['legajo', 'desde']), traerTodo(sb, 'rrhh_novedades', 'legajo,fecha,cod_novedad,cantidad', ['fecha', 'legajo', 'id'])]);
        const existentes = est.filas.filter(f => /^VAC/.test(f.codigo)).map(f => ({ legajo: f.legajo, fecha: f.fecha, cantidad: f.cantidad, fuente: 'novedad de la app' }))
          .concat(imp.filter(n => /^VAC/.test(String(n.cod_novedad || '').trim().toUpperCase()) && n.fecha >= lejos).map(n => ({ legajo: n.legajo, fecha: n.fecha, cantidad: n.cantidad, fuente: 'novedad de Delta' })));
        const r = V.novedadesDeTramos(tr, est.empleados, existentes, d, h, '4H');
        if (!r.nuevas.length) { alert('No hay vacaciones del plan para generar en ' + est.mes.split('-').reverse().join('/') + '.' + (r.omitidas.length ? '\n\nYa estaban cargadas: ' + r.omitidas.length + '.' : '')); return; }
        const lista = r.nuevas.map(n => '· ' + n.legajo + ' ' + (est.nombres.get(n.legajo) || '') + ' — ' + n.codigo + ' desde ' + dmy(n.fecha) + ', ' + n.cantidad + ' días').join('\n');
        const om = r.omitidas.length ? '\n\nOmitidas porque ya tienen una novedad de vacaciones: ' + r.omitidas.map(o => o.legajo + ' (' + dmy(o.desde) + ')').join(', ') : '';
        if (!window.confirm('Se van a generar ' + r.nuevas.length + ' novedades en la empresa 4H, pendientes de exportar:\n\n' + lista + om + '\n\n¿Generarlas?')) return;
        const filas = r.nuevas.map(n => ({ ...n, observaciones: n.observaciones, origen: 'vacaciones' }));
        const { data, error } = await sb.from('rrhh_novedades_carga').insert(filas).select(); if (error) throw new Error(error.message);
        est.filas.push(...data); est.filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.legajo - b.legajo); pintar();
        msg('Generadas ' + data.length + ' novedades de vacaciones.', 'ok');
      } catch (e) { alert('No se pudieron generar las vacaciones: ' + e.message); } finally { vacplan.disabled = false; }
    });

    llenarCodigos(); if ($('nv-empresa')) $('nv-empresa').addEventListener('change', llenarCodigos);
    const agregar = $('nv-agregar');
    if (agregar) agregar.addEventListener('click', async () => {
      if (!est.combo || est.combo.valor() == null) { msg('Elegí una persona de la lista (escribí el legajo, el apellido o el nombre).', 'mal'); return; }
      const n = N.normalizar({ empresa: $('nv-empresa').value, fecha: $('nv-fecha').value, legajo: est.combo ? est.combo.valor() : '', codigo: $('nv-codigo').value, cantidad: $('nv-cant').value, valor: $('nv-valor').value, observaciones: $('nv-obs').value, origen: 'manual' });
      const errs = N.validar(n); if (errs.length) { msg(errs.join(' '), 'mal'); return; }
      if (N.duplicada(n, est.filas) && !window.confirm('Ya hay una novedad ' + n.codigo + ' para el legajo ' + n.legajo + ' el ' + dmy(n.fecha) + '. ¿Cargar otra igual?')) return;
      agregar.disabled = true;
      try {
        const { data, error } = await sb.from('rrhh_novedades_carga').insert(n).select(); if (error) throw new Error(error.message);
        est.filas.push(data[0]); est.filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.legajo - b.legajo);
        ['nv-cant', 'nv-valor', 'nv-obs'].forEach(i => { $(i).value = ''; }); msg('Cargada: ' + n.codigo + ' · legajo ' + n.legajo + ' · ' + dmy(n.fecha) + '.', 'ok'); pintar();
      } catch (e) { msg('No se pudo guardar: ' + e.message, 'mal'); } finally { agregar.disabled = false; }
    });

    function bajar(filas, hoja, archivo) {
      const aoa = N.filasDelta(filas), ws = XLSX.utils.aoa_to_sheet(aoa);
      for (let r = 1; r < aoa.length; r++) { const c = ws[XLSX.utils.encode_cell({ r, c: 0 })]; if (c) { c.t = 'n'; c.z = 'dd/mm/yyyy'; } }   // número de serie con formato: con Date, la zona horaria corre el día
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, hoja); XLSX.writeFile(wb, archivo);
    }
    $('nv-exportar').addEventListener('click', async () => {
      if (est.empresa === 'todas') { alert('Delta se importa por empresa: elegí una empresa en el filtro antes de exportar.'); return; }
      const pend = est.filas.filter(f => !f.exportado_en && delFiltro(f));
      if (!pend.length) { alert('No hay novedades pendientes de esa empresa en ese mes.'); return; }
      if (!window.confirm('Se baja el Excel de ' + N.EMPRESAS[est.empresa] + (est.mes === 'todos' ? ' (todos los meses)' : ', mes ' + est.mes.split('-').reverse().join('/')) + ' con ' + pend.length + ' novedades y quedan marcadas como exportadas (no se pueden borrar). ¿Seguir?')) return;
      bajar(pend, 'Novedades', 'novedades_delta_' + est.empresa + '_' + (est.mes === 'todos' ? 'todos' : est.mes) + '.xlsx');
      if (!window.confirm('¿Se bajó bien el archivo? Si aceptás, se marcan como exportadas. Si cancelás quedan pendientes.')) return;
      const ids = pend.map(f => f.id), ahora = new Date().toISOString();
      try {
        for (let i = 0; i < ids.length; i += 200) {
          const { error } = await sb.from('rrhh_novedades_carga').update({ exportado_en: ahora, exportado_por: est.uid }).in('id', ids.slice(i, i + 200)).is('exportado_en', null);
          if (error) throw new Error(error.message);
        }
        await cargar();
      } catch (e) { alert('El archivo se bajó pero no pude marcarlo como exportado: ' + e.message + '. Revisá antes de volver a exportar para no duplicar.'); await cargar(); }
    });
    $('nv-xlsx').addEventListener('click', () => {
      const filas = est.grid ? est.grid.filtradas() : visibles();
      const aoa = [['Empresa', 'Fecha', 'Legajo', 'Persona', 'Código', 'Cantidad', 'Valor', 'Observaciones', 'Estado']].concat(filas.map(f => [f.empresa, dmy(f.fecha), f.legajo, est.nombres.get(f.legajo) || '', f.codigo, Number(f.cantidad), Number(f.valor), f.observaciones || '', f.exportado_en ? 'Exportada' : 'Pendiente']));
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Novedades'); XLSX.writeFile(wb, 'novedades.xlsx');
    });

    /* ---------------- Recibo · importadas de Tango (historial de Delta) ---------------- */
    const tg = { filas: [], meses: [], mes: mesHoy, empresa: 'todas', grid: null };
    const mesRango = m => { const [y, mm] = m.split('-').map(Number), ult = new Date(y, mm, 0).getDate(); return [m + '-01', m + '-' + pad(ult)]; };
    function pintarTangoShell() {
      $('nv-tango').innerHTML = '<div class="est av" style="margin-bottom:8px">Esto es lo que ya está registrado en Tango/Delta (historial, solo lectura). Para cargarlo o reemplazarlo usá <b>Importar de Tango</b> en el menú, que es el único lugar donde se importan los informes.</div>'
        + `<div class="barra"><label>Empresa<select id="nt-f-empresa"><option value="todas">Todas</option>${Object.entries(N.EMPRESAS).map(([k, v]) => '<option value="' + k + '">' + esc(v) + '</option>').join('')}</select></label>
          <label>Mes<select id="nt-f-mes"></select></label><span class="sp"></span><button type="button" class="btn sec" id="nt-xlsx">Exportar la tabla a Excel</button></div>
        <div class="est" id="nt-est" style="margin-bottom:8px"></div><div id="nt-tabla"></div>`;
      $('nt-f-empresa').value = tg.empresa;
      $('nt-f-empresa').addEventListener('change', e => { tg.empresa = e.target.value; pintarTango(); });
      $('nt-f-mes').addEventListener('change', async e => { tg.mes = e.target.value; await cargarTango(); });
      $('nt-xlsx').addEventListener('click', () => {
        const filas = tg.grid ? tg.grid.filtradas() : tg.filas, aoa = [['Empresa', 'Fecha', 'Legajo', 'Persona', 'Código', 'Novedad', 'Cantidad', 'Valor', 'Origen']].concat(filas.map(f => [f.empresa, dmy(f.fecha), f.legajo, est.nombres.get(f.legajo) || '', f.cod_novedad, f.novedad || '', Number(f.cantidad), Number(f.valor), f.origen || '']));
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Importadas'); XLSX.writeFile(wb, 'novedades_importadas_' + tg.mes + '.xlsx');
      });
    }
    async function cargarTango() {
      if (!$('nt-tabla')) pintarTangoShell();
      $('nt-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      try {
        const lotes = await traerTodo(sb, 'rrhh_lotes', 'periodo', ['periodo']).catch(() => []);
        tg.meses = [...new Set(lotes.map(l => l.periodo).concat(tg.mes))].sort().reverse();
        const [d, h] = mesRango(tg.mes); const out = [];
        for (let desde = 0; ; desde += 1000) {
          const { data, error } = await sb.from('rrhh_novedades').select('empresa,fecha,legajo,cod_novedad,novedad,cantidad,valor,origen').gte('fecha', d).lte('fecha', h).order('fecha').order('legajo').order('id').range(desde, desde + 999);
          if (error) throw new Error(error.message); out.push(...(data || [])); if (!data || data.length < 1000) break;
        }
        tg.filas = out;
        if (!est.empleados.length) { const emp = await traerTodo(sb, 'rrhh_empleados', '*', ['legajo']); est.empleados = emp; est.nombres = new Map(emp.map(e => [e.legajo, e.nombre])); }
        pintarTango();
      } catch (e) { $('nt-tabla').innerHTML = '<div class="empty">No pude cargar lo importado: ' + esc(e.message) + '</div>'; }
    }
    function pintarTango() {
      $('nt-f-mes').innerHTML = tg.meses.map(m => '<option value="' + m + '">' + m.split('-').reverse().join('/') + '</option>').join(''); $('nt-f-mes').value = tg.mes; $('nt-f-empresa').value = tg.empresa;
      const filas = tg.filas.filter(f => tg.empresa === 'todas' || f.empresa === tg.empresa);
      $('nt-est').className = 'est ' + (tg.filas.length ? 'ok' : 'av');
      $('nt-est').textContent = tg.filas.length ? 'Hay ' + tg.filas.length + ' novedades importadas en ' + tg.mes.split('-').reverse().join('/') + ' (' + Object.entries(N.EMPRESAS).map(([k, v]) => v + ': ' + tg.filas.filter(f => f.empresa === k).length).join(' · ') + ').' : 'No hay novedades importadas en ' + tg.mes.split('-').reverse().join('/') + '.';
      const num = n => (Number(n) ? String(Number(n)).replace('.', ',') : '');
      const cols = [
        { k: 'fecha', titulo: 'Fecha', cls: 'izq', sticky: true, min: 90, texto: f => dmy(f.fecha), valor: f => f.fecha }, { k: 'empresa', titulo: 'Empresa', cls: 'izq', min: 70, texto: f => (f.empresa === '4H_OC' ? '4H OC' : f.empresa) },
        { k: 'legajo', titulo: 'Legajo', tipo: 'n', cls: 'izq', min: 60, texto: f => String(f.legajo) }, { k: 'persona', titulo: 'Persona', cls: 'izq', min: 190, texto: f => est.nombres.get(f.legajo) || '(sin padrón)' },
        { k: 'codigo', titulo: 'Código', cls: 'izq', min: 100, texto: f => f.cod_novedad }, { k: 'novedad', titulo: 'Novedad', cls: 'izq', min: 160, texto: f => f.novedad || '' },
        { k: 'cantidad', titulo: 'Cantidad', tipo: 'n', texto: f => num(f.cantidad), valor: f => Number(f.cantidad) },
        { k: 'valor', titulo: 'Valor', tipo: 'n', texto: f => (Number(f.valor) ? Number(f.valor).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''), valor: f => Number(f.valor) },
        { k: 'origen', titulo: 'Origen', cls: 'izq', min: 100, texto: f => f.origen || '' }];
      tg.grid = Tabla.crear({ el: $('nt-tabla'), id: 'novedades-tango-v1', columnas: cols, esc, pie: rows => ['', '', '', 'TOTAL · ' + rows.length + ' renglones', '', '', String(rows.reduce((s, f) => s + Number(f.cantidad), 0)).replace('.', ','), rows.reduce((s, f) => s + Number(f.valor), 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), ''] });
      tg.grid.render(filas);
    }

    /* ---------------- Efectivo: horas de sábados, domingos y feriados aprobadas en Fichadas ---------------- */
    const ef = { filas: [], mes: mesHoy, grid: null, fer: new Set() };
    const DIAS3 = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'], horasTxt = m => (m ? String(Math.round(m / 6) / 10).replace('.', ',') : '');
    const nombreCorto = n => { const s = String(n || ''), i = s.indexOf(','); if (i < 0) return s; const nom = s.slice(i + 1).trim(); return s.slice(0, i) + ', ' + nom.slice(0, 3) + (nom.length > 3 ? '.' : ''); };
    async function cargarEfectivo() {
      const cont = $('nv-efectivo');
      if (!$('ef-tabla')) {
        cont.innerHTML = `<div class="barra"><label>Mes<select id="ef-mes"></select></label><span class="sp"></span><button type="button" class="btn sec" id="ef-xlsx">Exportar la tabla a Excel</button></div>
          <div class="est av" style="margin-bottom:8px">Muestra las <b>horas</b> de sábados, domingos y feriados que RRHH aprobó en Fichadas y que se pagan en efectivo (no van por recibo ni a Delta). <b>Todavía no calcula importes ni proyecto</b>: falta definir con RRHH cómo se valoriza (preguntas B2–B5 y B8 del cuestionario). Los bonos de proyecto están en su propia pantalla.</div>
          <div id="ef-tabla"></div>`;
        const meses = []; for (let i = 0; i < 12; i++) { const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1); meses.push(d.getFullYear() + '-' + pad(d.getMonth() + 1)); }
        $('ef-mes').innerHTML = meses.map(m => '<option value="' + m + '">' + m.split('-').reverse().join('/') + '</option>').join(''); $('ef-mes').value = ef.mes;
        $('ef-mes').addEventListener('change', e => { ef.mes = e.target.value; cargarEfectivo(); });
        $('ef-xlsx').addEventListener('click', () => {
          const filas = ef.grid ? ef.grid.filtradas() : ef.filas, aoa = [['Fecha', 'Legajo', 'Persona', 'Tipo de día', 'Extra 50 % (h)', 'Extra 100 % (h)', 'Total (h)']].concat(filas.map(f => [dmy(f.fecha), f.legajo, est.nombres.get(f.legajo) || '', f.tipo, f.m50 / 60, f.m100 / 60, (f.m50 + f.m100) / 60]));
          const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'Efectivo'); XLSX.writeFile(wb, 'efectivo_horas_' + ef.mes + '.xlsx');
        });
      }
      $('ef-tabla').innerHTML = '<div class="empty">Cargando…</div>';
      try {
        const [d, h] = mesRango(ef.mes);
        const [partes, fer] = await Promise.all([traerTodo(sb, 'rrhh_partes_dia', 'legajo,fecha,estado,extra50_aprobada_min,extra100_aprobada_min', ['fecha', 'legajo']).then(x => x.filter(p => p.fecha >= d && p.fecha <= h)), traerTodo(sb, 'rrhh_feriados', 'fecha', ['fecha'])]);
        if (!est.empleados.length) { const emp = await traerTodo(sb, 'rrhh_empleados', '*', ['legajo']); est.empleados = emp; est.nombres = new Map(emp.map(e => [e.legajo, e.nombre])); }
        const feriados = new Set(fer.map(f => f.fecha));
        ef.filas = partes.filter(p => p.estado === 'revisado').map(p => { const g = new Date(p.fecha + 'T12:00:00').getDay(), tipo = feriados.has(p.fecha) ? 'Feriado' : g === 6 ? 'Sábado' : g === 0 ? 'Domingo' : null; return { ...p, tipo, m50: p.extra50_aprobada_min || 0, m100: p.extra100_aprobada_min || 0 }; })
          .filter(p => p.tipo && p.m50 + p.m100 > 0);
        const cols = [
          { k: 'fecha', titulo: 'Fecha', cls: 'izq', sticky: true, min: 84, texto: f => DIAS3[new Date(f.fecha + 'T12:00:00').getDay()] + ' ' + dmy(f.fecha).slice(0, 5), valor: f => f.fecha },
          { k: 'leg', titulo: 'Leg.', tipo: 'n', cls: 'izq', min: 50, texto: f => String(f.legajo), valor: f => f.legajo },
        { k: 'persona', titulo: 'Persona', cls: 'izq', min: 120, texto: f => nombreCorto(est.nombres.get(f.legajo) || '(sin padrón)'), html: f => '<span title="' + esc(f.legajo + ' · ' + (est.nombres.get(f.legajo) || '')) + '">' + esc(nombreCorto(est.nombres.get(f.legajo) || '(sin padrón)')) + '</span>', valor: f => est.nombres.get(f.legajo) || '' },
          { k: 'tipo', titulo: 'Tipo\nde día', cls: 'izq', min: 84 },
          { k: 'm50', titulo: 'Extra\n50 % (h)', tipo: 'n', min: 84, texto: f => horasTxt(f.m50), valor: f => f.m50 }, { k: 'm100', titulo: 'Extra\n100 % (h)', tipo: 'n', min: 90, texto: f => horasTxt(f.m100), valor: f => f.m100 },
          { k: 'tot', titulo: 'Total\n(h)', tipo: 'n', min: 80, texto: f => horasTxt(f.m50 + f.m100), valor: f => f.m50 + f.m100 }];
        cols.forEach(c => { c.fijo = true; });
        ef.grid = Tabla.crear({ el: $('ef-tabla'), id: 'novedades-efectivo-v1', columnas: cols, esc, compacta: true, vacio: 'No hay horas de efectivo aprobadas en este mes. Se aprueban en Fichadas → Aprobar extras.',
          pie: rows => ['', '', 'TOTAL · ' + rows.length + ' días', '', horasTxt(rows.reduce((s, f) => s + f.m50, 0)), horasTxt(rows.reduce((s, f) => s + f.m100, 0)), horasTxt(rows.reduce((s, f) => s + f.m50 + f.m100, 0))] });
        ef.grid.render(ef.filas);
      } catch (e) { $('ef-tabla').innerHTML = '<div class="empty">No pude cargar: ' + esc(e.message) + '</div>'; }
    }

    $main.onclick = ev => {
      const t = ev.target.closest('[data-nvtab],[data-nvsub]'); if (!t) return;
      if (t.dataset.nvtab) {
        const ef_ = t.dataset.nvtab === 'efectivo'; $('nv-recibo').hidden = ef_; $('nv-efectivo').hidden = !ef_;
        document.querySelectorAll('[data-nvtab]').forEach(b => { b.className = 'btn' + (b.dataset.nvtab === t.dataset.nvtab ? '' : ' sec'); });
        if (ef_) cargarEfectivo(); return;
      }
      const tango = t.dataset.nvsub === 'tango'; $('nv-app').hidden = tango; $('nv-tango').hidden = !tango;
      document.querySelectorAll('[data-nvsub]').forEach(b => { b.className = 'btn' + (b.dataset.nvsub === t.dataset.nvsub ? '' : ' sec'); });
      if (tango) cargarTango();
    };
    await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaNovedades = api;
})(typeof self !== 'undefined' ? self : this);
