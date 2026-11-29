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
    titulo('Novedades', 'Novedades para importar en Delta: justificaciones, licencias, vacaciones, adelantos y descuentos');
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver las novedades hace falta permiso de <b>Ver</b> en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puedeEditar = PERM.editar.has('liquidacion');
    const hoy = new Date(), mesHoy = hoy.getFullYear() + '-' + pad(hoy.getMonth() + 1);
    const est = { empleados: [], combo: null, filas: [], nombres: new Map(), uid: null, filtro: 'pend', empresa: 'todas', mes: mesHoy, grid: null };
    const desc = new Map(Object.values(C.POR_EMPRESA).flat().map(c => [c, C.DESCRIPCION[c] || '']));
    const $ = id => document.getElementById(id);

    $main.innerHTML = `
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
        <button type="button" class="btn sec" id="nv-xlsx" title="Lo que se ve en la tabla, con filtros y orden, sin marcar nada">Exportar la tabla a Excel</button>
      </div>
      <div class="est" id="nv-est" style="margin-bottom:8px"></div>
      <div id="nv-tabla"></div>`;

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
        { k: 'fecha', titulo: 'Fecha', cls: 'izq', sticky: true, min: 90, texto: f => dmy(f.fecha), valor: f => f.fecha },
        { k: 'empresa', titulo: 'Empresa', cls: 'izq', min: 90, texto: f => (f.empresa === '4H_OC' ? '4H OC' : f.empresa) },
        { k: 'legajo', titulo: 'Legajo', tipo: 'n', cls: 'izq', min: 60, texto: f => String(f.legajo) },
        { k: 'persona', titulo: 'Persona', cls: 'izq', min: 190, texto: f => est.nombres.get(f.legajo) || '(sin padrón)' },
        { k: 'codigo', titulo: 'Código', cls: 'izq', min: 100 },
        { k: 'descripcion', titulo: 'Descripción', cls: 'izq', min: 140, texto: f => desc.get(f.codigo) || '' },
        { k: 'cantidad', titulo: 'Cantidad', tipo: 'n', texto: f => (Number(f.cantidad) ? String(Number(f.cantidad)).replace('.', ',') : ''), valor: f => Number(f.cantidad) },
        { k: 'valor', titulo: 'Valor', tipo: 'n', texto: f => (Number(f.valor) ? Number(f.valor).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''), valor: f => Number(f.valor) },
        { k: 'observaciones', titulo: 'Observaciones', cls: 'izq', min: 200, texto: f => f.observaciones || '' },
        { k: 'origen', titulo: 'Origen', cls: 'izq', texto: f => (f.origen === 'fichadas' ? 'Desde Fichadas' : f.origen === 'vacaciones' ? 'Vacaciones' : 'Manual') },
        { k: 'estado', titulo: 'Estado', cls: 'izq', min: 130, texto: f => (f.exportado_en ? 'Exportada ' + dmy(f.exportado_en.slice(0, 10)) : 'Pendiente'), valor: f => (f.exportado_en ? 1 : 0) },
        { k: 'acc', titulo: '', cls: 'izq', min: 80, anchoMin: 80, texto: () => '', html: f => (puedeEditar && !f.exportado_en ? '<button type="button" class="btn-mini" data-del="' + esc(f.id) + '">Borrar</button>' : '') }];
      est.grid = Tabla.crear({ el: $('nv-tabla'), id: 'novedades-v1', columnas: cols, esc,
        pie: rows => ['', '', '', 'TOTAL · ' + rows.length + ' renglones', '', '', String(rows.reduce((s, f) => s + Number(f.cantidad), 0)).replace('.', ','), rows.reduce((s, f) => s + Number(f.valor), 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), '', '', '', ''] });
      est.grid.render(visibles());
    }
    $('nv-filtro').addEventListener('change', ev => { est.filtro = ev.target.value; pintar(); });
    $('nv-f-empresa').addEventListener('change', ev => { est.empresa = ev.target.value; pintar(); });
    $('nv-f-mes').addEventListener('change', ev => { est.mes = ev.target.value; pintar(); });

    $('nv-tabla').addEventListener('click', async ev => {
      const b = ev.target.closest('button[data-del]'); if (!b) return;
      const f = est.filas.find(x => x.id === b.dataset.del); if (!f || f.exportado_en) return;
      if (!window.confirm('¿Borrar la novedad ' + f.codigo + ' del legajo ' + f.legajo + ' (' + dmy(f.fecha) + ')?')) return;
      const { error } = await sb.from('rrhh_novedades_carga').delete().eq('id', f.id);
      if (error) { alert('No se pudo borrar: ' + error.message); return; }
      est.filas = est.filas.filter(x => x.id !== f.id); pintar();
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
    await cargar();
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaNovedades = api;
})(typeof self !== 'undefined' ? self : this);
