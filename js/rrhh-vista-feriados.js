/* ==========================================================================
   RRHH · pantalla «Feriados»: alta, edición y baja de los feriados (tabla rrhh_feriados, la misma que ya usan Fichadas, Efectivo operarios, Vacaciones y bonos).
   No hace falta SQL nuevo (la tabla y sus permisos vienen de sql/rrhh_06_fichadas.sql): Ver y Editar de la sección «Liquidación».
   Se monta con RRHHVistaFeriados.montar({ sb, $main, esc, PERM, XLSX, Tabla, titulo }).
   Solo guarda fecha y descripción (sin datos personales).
   ========================================================================== */
(function (root) {
  'use strict';
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const esFecha = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(s + 'T12:00:00').getTime());
  const dow = s => new Date(s + 'T12:00:00').getDay();
  const corta = s => DIAS[dow(s)] + ' ' + s.slice(8, 10) + '/' + s.slice(5, 7);

  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla, titulo } = ctx;
    titulo('Feriados', 'Los feriados que usan Fichadas, Efectivo operarios, Vacaciones y los bonos');
    if (!PERM.ver.has('liquidacion')) { $main.innerHTML = '<div class="empty">Para ver los feriados hace falta permiso de <b>Ver</b> en «Liquidación». Pedíselo a dirección en el portal.</div>'; return; }
    const puede = PERM.editar.has('liquidacion'), anioHoy = new Date().getFullYear();
    const est = { filas: [], anio: String(anioHoy), grid: null };
    $main.innerHTML = '<div class="barra"><label>Año <select id="fe-anio"></select></label><span class="sp"></span><button type="button" class="btn sec" id="fe-xlsx">Exportar a Excel</button></div>'
      + (puede ? '<div class="card" style="margin:8px 0"><div class="card-b"><div class="barra" style="gap:8px;flex-wrap:wrap"><label>Fecha <input type="date" id="fe-fecha"></label>'
        + '<label style="flex:1;min-width:240px">Descripción <input type="text" id="fe-desc" maxlength="120" placeholder="Ej. Inmaculada Concepción" style="width:100%"></label><button type="button" class="btn" id="fe-add">Agregar</button></div>'
        + '<div class="est" id="fe-msg" style="margin-top:6px"></div></div></div>' : '<div class="est" id="fe-msg"></div>')
      + '<div id="fe-tabla"></div>'
      + '<p class="nota">Un feriado cargado vale para todos los horarios (en Fichadas se puede excluir a quien no le rige con «noFeriados» en su horario). Al agregarlo o quitarlo cambian solos el calendario y los partes de Fichadas, los feriados trabajados de Efectivo operarios y los días de Vacaciones. '
      + '<b>Ojo:</b> un «día no laborable con fines turísticos» (puente) no es un feriado: si se carga acá, quien trabaje ese día cobra como feriado trabajado en Efectivo operarios. Cargalo solo si en la empresa se trató como feriado.</p>';
    const $ = id => document.getElementById(id);
    const msg = (t, c) => { const e = $('fe-msg'); if (e) { e.className = 'est ' + (c || ''); e.textContent = t || ''; } };

    function pintarAnios() {
      const s = new Set([String(anioHoy - 1), String(anioHoy), String(anioHoy + 1), est.anio]); est.filas.forEach(f => s.add(f.fecha.slice(0, 4)));
      $('fe-anio').innerHTML = [...s].sort().reverse().map(a => '<option value="' + a + '"' + (a === est.anio ? ' selected' : '') + '>' + a + '</option>').join('');
    }
    async function cargar() {
      try {
        const out = [];
        for (let d = 0; ; d += 1000) { const { data, error } = await sb.from('rrhh_feriados').select('fecha,descripcion').order('fecha').range(d, d + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break; }
        est.filas = out.map(x => ({ fecha: String(x.fecha).slice(0, 10), descripcion: x.descripcion || '' }));
      } catch (e) { $('fe-tabla').innerHTML = '<div class="empty">No pude cargar los feriados: ' + esc(e.message) + '</div>'; return; }
      pintarAnios(); pintar();
    }
    function pintar() {
      const filas = est.filas.filter(f => f.fecha.startsWith(est.anio));
      const cols = [
        ...(puede ? [{ k: 'acc', titulo: '', tipo: 'txt', min: 80, fijo: true, anchoMin: 80, texto: () => '', html: f => '<button type="button" class="btn sec" data-del="' + esc(f.fecha) + '" title="Quitar este feriado">Quitar</button>' }] : []),
        { k: 'fecha', titulo: 'Fecha', tipo: 'txt', cls: 'izq', min: 92, fijo: true, valor: f => f.fecha, texto: f => corta(f.fecha) },
        { k: 'anio', titulo: 'Año', tipo: 'txt', cls: 'izq', min: 52, fijo: true, valor: f => f.fecha.slice(0, 4), texto: f => f.fecha.slice(0, 4) },
        { k: 'descripcion', titulo: 'Descripción', tipo: 'txt', cls: 'izq', min: 260, fijo: true, anchoMin: 260, valor: f => f.descripcion, texto: f => f.descripcion,
          html: f => (puede ? '<input type="text" data-desc="' + esc(f.fecha) + '" value="' + esc(f.descripcion) + '" maxlength="120" style="width:100%">' : esc(f.descripcion)) },
        { k: 'fin', titulo: 'Observación', tipo: 'txt', cls: 'izq', min: 150, fijo: true, texto: f => ([0, 6].includes(dow(f.fecha)) ? 'Cae en fin de semana' : ''), html: f => ([0, 6].includes(dow(f.fecha)) ? '<span class="est av">cae en fin de semana</span>' : '') }];
      est.grid = Tabla.crear({ el: $('fe-tabla'), id: 'feriados-v1', columnas: cols, esc, compacta: true, vacio: 'No hay feriados cargados en ' + est.anio + '.' });
      est.grid.render(filas);
    }
    $('fe-anio').addEventListener('change', ev => { est.anio = ev.target.value; pintar(); });
    $('fe-xlsx').addEventListener('click', () => {
      const f = est.grid ? est.grid.filtradas() : []; const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Fecha', 'Día', 'Descripción']].concat(f.map(x => [x.fecha, DIAS[dow(x.fecha)], x.descripcion]))), 'Feriados'); XLSX.writeFile(wb, 'feriados_' + est.anio + '.xlsx');
    });
    if (puede) {
      $('fe-add').addEventListener('click', async () => {
        const fecha = $('fe-fecha').value, desc = $('fe-desc').value.trim();
        if (!esFecha(fecha)) { msg('Elegí la fecha.', 'warn'); return; }
        if (!desc) { msg('Escribí una descripción.', 'warn'); return; }
        const ya = est.filas.find(f => f.fecha === fecha);
        if (ya && !confirm('El ' + corta(fecha) + ' ya está cargado como «' + ya.descripcion + '». ¿Reemplazar la descripción?')) return;
        const { error } = await sb.from('rrhh_feriados').upsert({ fecha, descripcion: desc }, { onConflict: 'fecha' });
        if (error) { msg('No pude guardar: ' + error.message, 'mal'); return; }
        est.anio = fecha.slice(0, 4); $('fe-fecha').value = ''; $('fe-desc').value = ''; await cargar(); msg('Guardado: ' + corta(fecha) + ' · ' + desc + '.', 'ok');
      });
      $('fe-tabla').addEventListener('change', async ev => {
        const f = ev.target.dataset && ev.target.dataset.desc; if (!f) return;
        const d = ev.target.value.trim(); if (!d) { msg('La descripción no puede quedar vacía.', 'warn'); await cargar(); return; }
        const { error } = await sb.from('rrhh_feriados').update({ descripcion: d }).eq('fecha', f);
        if (error) { msg('No pude guardar: ' + error.message, 'mal'); return; }
        est.filas.find(x => x.fecha === f).descripcion = d; msg('Descripción guardada (' + corta(f) + ').', 'ok');
      });
      $('fe-tabla').addEventListener('click', async ev => {
        const b = ev.target.closest && ev.target.closest('[data-del]'); if (!b) return;
        const f = est.filas.find(x => x.fecha === b.dataset.del); if (!f) return;
        if (!confirm('¿Quitar el feriado del ' + corta(f.fecha) + ' («' + f.descripcion + '»)?\n\nFichadas, Efectivo operarios y Vacaciones dejan de tratar ese día como feriado.')) return;
        const { error } = await sb.from('rrhh_feriados').delete().eq('fecha', f.fecha);
        if (error) { msg('No pude quitarlo: ' + error.message, 'mal'); return; }
        await cargar(); msg('Quitado: ' + corta(f.fecha) + '.', 'ok');
      });
    }
    await cargar();
  }
  const api = { montar, _util: { esFecha, corta } };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaFeriados = api;
})(typeof self !== 'undefined' ? self : this);
