/* ==========================================================================
   RRHH · «Bonos de proyecto» con 5 solapas: Bonos de Producción · Bonos de Montaje · Bonos de Postventa · Bonos Extra · Proyectos habilitados.
   · Montaje: el precálculo del bono y el costo de un montaje que ya existía (RRHHVistaBonoProy, sin cambios).
   · Extra: bonos excepcionales por proyecto pagados por hitos (RRHHVistaBonoExtra).
   · Producción: a qué proyecto se imputan las extras de los mensualizados (RRHHVistaBonoProduccion).
   · Proyectos habilitados: el diccionario de proyectos que se pueden elegir al cargar extras (RRHHVistaProyectosHab).
   · Postventa: todavía sin armar (se completa cuando se defina).
   Se monta con RRHHVistaBonosHub.montar(ctx) con el mismo ctx que RRHHVistaBonoProy más Be: RRHHBonoExtra.
   ========================================================================== */
(function (root) {
  'use strict';
  const RECUERDO = { tab: null };
  function montar(ctx) {
    const { $main, PERM } = ctx;
    ctx.titulo('Bonos de proyecto', 'Producción, montaje, postventa y bonos extra por proyecto');
    if (!PERM.ver.has('costos')) { $main.innerHTML = '<div class="empty">Para ver los bonos de proyecto hace falta permiso de <b>Ver</b> en «Costos». Pedíselo a dirección en el portal.</div>'; return; }
    const TABS = [['produccion', 'Bonos de Producción'], ['montaje', 'Bonos de Montaje'], ['postventa', 'Bonos de Postventa'], ['extra', 'Bonos Extra'], ['habilitados', 'Proyectos habilitados']];
    $main.innerHTML = '<div class="barra" id="bh-tabs" style="margin-bottom:8px">' + TABS.map(t => '<button type="button" class="btn sec" data-bh="' + t[0] + '">' + t[1] + '</button>').join(' ') + '</div><div id="bh-cuerpo"></div>';
    const pendiente = (nombre, texto) => '<div class="card"><div class="card-b"><b>' + nombre + '</b><p class="nota" style="margin:6px 0 0">' + texto + '</p></div></div>';
    function abrir(tab) {
      RECUERDO.tab = tab;
      document.querySelectorAll('[data-bh]').forEach(b => b.classList.toggle('sec', b.dataset.bh !== tab));
      const viejo = document.getElementById('bh-cuerpo'), nuevo = document.createElement('div'); nuevo.id = 'bh-cuerpo'; viejo.replaceWith(nuevo);
      const c = { ...ctx, $main: nuevo, titulo: () => {} };
      if (tab === 'montaje') root.RRHHVistaBonoProy.montar({ ...c, modo: 'bonos' });
      else if (tab === 'extra') root.RRHHVistaBonoExtra.montar(c);
      else if (tab === 'habilitados') root.RRHHVistaProyectosHab.montar(c);
      else if (tab === 'produccion') root.RRHHVistaBonoProduccion.montar(c);
      else nuevo.innerHTML = pendiente('Bonos de Postventa', 'Adicional por ir a trabajar a un postventa. Todavía sin armar: se completa cuando se defina cómo se calcula y de dónde sale. Lo liquidado hasta ahora está en «Bonos (histórico)».');
    }
    document.getElementById('bh-tabs').addEventListener('click', ev => { const b = ev.target.closest('[data-bh]'); if (b) abrir(b.dataset.bh); });
    abrir(TABS.some(t => t[0] === RECUERDO.tab) ? RECUERDO.tab : 'montaje');
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaBonosHub = api;
})(typeof self !== 'undefined' ? self : this);
