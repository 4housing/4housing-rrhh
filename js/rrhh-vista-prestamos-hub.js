/* ==========================================================================
   RRHH · «Préstamos»: una sola entrada del menú con cinco solapas adentro:
     · Adelantos por recibo de sueldo (según las novedades de Delta)  → RRHHVistaPrestamos
     · Préstamos en pesos                                              → RRHHVistaPrestamosEfvo (tipo 'ARS')
     · Préstamos en dólares                                            → RRHHVistaPrestamosEfvo (tipo 'USD')
     · Adelantos de Copar (registro y proyección de solicitudes)       → RRHHVistaAdelantosCopar
     · Adelantos de bono (mismo registro, otra tabla)                  → RRHHVistaAdelantosCopar con cfg
   Se monta con RRHHVistaPrestamosHub.montar({ sb, $main, esc, PERM, XLSX, Prestamos, Pre, Tabla, titulo }). Cada solapa se monta en un contenedor nuevo
   (así no se acumulan los eventos de las anteriores); la solapa elegida se recuerda mientras no se refresque la página.
   ========================================================================== */
(function (root) {
  'use strict';
  const TABS = [['recibo', 'Adelantos por recibo de sueldo'], ['pesos', 'Préstamos en pesos'], ['dolares', 'Préstamos en dólares'], ['adelcopar', 'Adelantos de Copar'], ['adelbono', 'Adelantos de bono']];
  const RECUERDO = { tab: 'recibo' };

  function montar(ctx) {
    const { $main } = ctx;
    $main.innerHTML = '<div class="barra" id="ph-tabs" style="margin-bottom:8px">' + TABS.map(t => '<button type="button" class="btn sec" data-ph="' + t[0] + '">' + t[1] + '</button>').join(' ') + '</div><div id="ph-cuerpo"></div>';
    function abrir(tab) {
      RECUERDO.tab = tab;
      document.querySelectorAll('[data-ph]').forEach(b => b.classList.toggle('sec', b.dataset.ph !== tab));
      const viejo = document.getElementById('ph-cuerpo'), nuevo = document.createElement('div'); nuevo.id = 'ph-cuerpo'; viejo.replaceWith(nuevo);
      if (tab === 'recibo') root.RRHHVistaPrestamos.montar({ ...ctx, $main: nuevo });
      else if (tab === 'adelbono') root.RRHHVistaAdelantosCopar.montar({ ...ctx, $main: nuevo, Ade: root.RRHHAdelantosCopar, cfg: { tabla: 'rrhh_adelanto_bono', sql: 'sql/rrhh_92_adelantos_bono.sql', nombre: 'Adelantos de bono', sub: 'Registro y proyección de los adelantos de bono (por ejemplo, de montaje)', idt: 'adelantos-bono', archivo: 'adelantos_bono', sec: 'adelantos de bono' } });
      else if (tab === 'adelcopar') root.RRHHVistaAdelantosCopar.montar({ ...ctx, $main: nuevo, Ade: root.RRHHAdelantosCopar });
      else root.RRHHVistaPrestamosEfvo.montar({ ...ctx, $main: nuevo, tipo: tab === 'pesos' ? 'ARS' : 'USD' });
    }
    document.getElementById('ph-tabs').addEventListener('click', ev => { const b = ev.target.closest('[data-ph]'); if (b) abrir(b.dataset.ph); });
    abrir(TABS.some(t => t[0] === RECUERDO.tab) ? RECUERDO.tab : 'recibo');
  }
  const api = { montar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVistaPrestamosHub = api;
})(typeof self !== 'undefined' ? self : this);
