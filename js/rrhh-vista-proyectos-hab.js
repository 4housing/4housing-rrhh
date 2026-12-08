/* ==========================================================================
   RRHH · «Proyectos habilitados» (solapa de «Bonos de proyecto»): el diccionario de proyectos que se pueden elegir al cargar extras
   y al imputarlas en «Bonos de Producción». Los proyectos viejos quedan sin tildar y no aparecen en esas listas.
   · Lista todos los proyectos de Compras (rrhh_proyectos(), necesita «Costos» Ver) más los ya habilitados (aunque Compras ya no los traiga).
   · Tildar / destildar = habilitar / quitar. «Habilitar las que se ven» / «Quitar las que se ven» trabajan sobre lo filtrado.
   · Escribir requiere «Costos» Editar. Tabla: sql/rrhh_65_proyectos_habilitados.sql (rrhh_proyecto_habilitado).
   Se monta con RRHHVistaProyectosHab.montar({ sb, $main, esc, PERM, XLSX, Tabla, Proyectos }).
   ========================================================================== */
(function (root) {
  'use strict';
  /** Une los proyectos de Compras con los habilitados; marca cuáles están habilitados. Pura (se prueba en test/). */
  function unir(compras, habilitados) {
    const hab = new Map((habilitados || []).map(h => [String(h.codigo), h]));
    const out = new Map();
    for (const p of compras || []) { const c = String(p.codigo || '').trim(); if (c) out.set(c, { codigo: c, nombre: String(p.nombre || '').trim() || c, hab: hab.has(c), enCompras: true }); }
    for (const [c, h] of hab) if (!out.has(c)) out.set(c, { codigo: c, nombre: String(h.nombre || '').trim() || c, hab: true, enCompras: false });
    return [...out.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }
  async function montar(ctx) {
    const { sb, $main, esc, PERM, XLSX, Tabla } = ctx, PR = ctx.Proyectos || root.RRHHProyectos;
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver los proyectos habilitados hace falta permiso de <b>Ver</b> en «Costos».</div>'; return; }
    const puede = PERM.editar.has('costos'), $ = id => document.getElementById(id);
    const est = { filas: [], grilla: null, soloHab: false, errCompras: null };
    $main.innerHTML = '<div class="barra" style="gap:8px;flex-wrap:wrap">'
      + (puede ? '<button type="button" class="btn" id="ph-hab">Habilitar las que se ven</button><button type="button" class="btn sec" id="ph-quitar">Quitar las que se ven</button>' : '')
      + '<label style="font-weight:400"><input type="checkbox" id="ph-solo"> Mostrar solo los habilitados</label><span class="sp"></span><button type="button" class="btn sec" id="ph-xlsx">Exportar a Excel</button></div>'
      + '<div class="est" id="ph-msg" style="margin:8px 0"></div><div id="ph-tab" class="es-centro lq-compu"></div>'
      + '<p class="nota" style="margin-top:8px">Solo los proyectos tildados aparecen al cargar extras y en «Bonos de Producción» (más «Gasto general»). Tildar y destildar guarda en el momento y no cambia lo ya cargado.'
      + (puede ? '' : ' Para tildar hace falta permiso de <b>Editar</b> en «Costos».') + '</p>';
    const msg = (t, c) => { const e = $('ph-msg'); e.className = 'est ' + (c || ''); e.textContent = t || ''; };
    async function cargar() {
      msg('Cargando…');
      const h = await sb.from('rrhh_proyecto_habilitado').select('codigo,nombre').order('nombre');
      if (h.error) { msg('No pude leer los proyectos habilitados: ' + h.error.message + ' (¿corriste sql/rrhh_65_proyectos_habilitados.sql?)', 'mal'); return; }
      const c = await PR.cargar(sb); est.errCompras = c.error;
      est.filas = unir(c.lista, h.data);
      msg(c.error ? 'No pude leer la lista de proyectos de Compras (' + c.error + '): se ven solo los ya habilitados.' : '', c.error ? 'warn' : '');
      pintar();
    }
    function pintar() {
      const filas = est.soloHab ? est.filas.filter(f => f.hab) : est.filas;
      const cols = [];
      if (puede) cols.push({ k: 'sel', titulo: 'Habil.', fijo: true, min: 56, anchoMin: 56, texto: f => (f.hab ? 'Sí' : 'No'), html: f => '<input type="checkbox" data-cod="' + esc(f.codigo) + '"' + (f.hab ? ' checked' : '') + '>' });
      cols.push({ k: 'cod', titulo: 'Código', cls: 'izq', min: 90, texto: f => f.codigo },
        { k: 'nom', titulo: 'Proyecto', cls: 'izq', min: 260, texto: f => f.nombre },
        { k: 'est', titulo: 'Estado', cls: 'izq', min: 120, texto: f => (f.hab ? 'Habilitado' : 'No habilitado') + (f.enCompras ? '' : ' (ya no está en Compras)') });
      cols.forEach(c => { c.fijo = true; });
      est.grilla = Tabla.crear({ el: $('ph-tab'), id: 'proy-hab-v1', columnas: cols, esc, compacta: true, vacio: 'No hay proyectos para mostrar.',
        pie: x => cols.map(c => (c.k === 'nom' ? 'TOTAL · ' + x.length + ' (' + x.filter(f => f.hab).length + ' habilitados)' : '')) });
      est.grilla.render(filas);
    }
    async function poner(filas, habilitar) {
      const dif = filas.filter(f => f.hab !== habilitar);
      if (!dif.length) { msg('No hay nada para cambiar.', 'warn'); return; }
      let r;
      if (habilitar) r = await sb.from('rrhh_proyecto_habilitado').upsert(dif.map(f => ({ codigo: f.codigo, nombre: f.nombre })), { onConflict: 'codigo' });
      else r = await sb.from('rrhh_proyecto_habilitado').delete().in('codigo', dif.map(f => f.codigo));
      if (r.error) { msg('No se pudo guardar: ' + r.error.message, 'mal'); await cargar(); return; }
      await cargar(); msg((habilitar ? 'Habilitados: ' : 'Quitados: ') + dif.length + ' proyecto(s).', 'ok');
    }
    $main.addEventListener('change', async ev => {
      const t = ev.target;
      if (t.id === 'ph-solo') { est.soloHab = t.checked; pintar(); }
      else if (t.dataset && t.dataset.cod && puede) { const f = est.filas.find(x => x.codigo === t.dataset.cod); if (f) await poner([f], t.checked); }
    });
    $main.addEventListener('click', ev => {
      const id = (ev.target.closest('button') || {}).id; if (!id) return;
      if (id === 'ph-hab' || id === 'ph-quitar') {
        const vis = est.grilla.filtradas(), hab = id === 'ph-hab', n = vis.filter(f => f.hab !== hab).length;
        if (n > 1 && !confirm('¿' + (hab ? 'Habilitar' : 'Quitar') + ' los ' + n + ' proyectos que se ven?')) return;
        poner(vis, hab);
      } else if (id === 'ph-xlsx') {
        const a = [['Código', 'Proyecto', 'Habilitado']].concat(est.grilla.filtradas().map(f => [f.codigo, f.nombre, f.hab ? 'Sí' : 'No']));
        const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a), 'Proyectos'); XLSX.writeFile(wb, 'proyectos_habilitados.xlsx');
      }
    });
    await cargar();
  }
  const api = { unir, montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaProyectosHab = api;
})(typeof self !== 'undefined' ? self : this);
