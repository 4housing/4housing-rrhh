/* ==========================================================================
   RRHH · «inmovilizar la visual»: al bajar con el scroll, la primera barra de la pantalla (solapas, mes, filtros) queda fija debajo del título.
   En pantallas con solapas (hub) también queda fija la primera barra de la solapa abierta, justo debajo de las solapas.
   · Se vuelve a calcular sola cuando la pantalla se redibuja (MutationObserver sobre el contenedor).
   · Si una barra ocupa más del 30 % del alto de la ventana (por ejemplo en una tablet angosta, con muchos filtros) no se fija, para no tapar la tabla.
   · Los títulos de las tablas quedan fijos dentro de cada tabla (RRHHTabla, thead sticky) y la última tabla de la pantalla queda fija bajo las barras con la altura que queda de la ventana,
     para que sus títulos no se escondan detrás de las barras al bajar.
   Uso: RRHHVisualFija.iniciar(document.getElementById('main'), document.querySelector('.topbar')).
   ========================================================================== */
(function (root) {
  'use strict';
  const esBarra = el => !!el && el.nodeType === 1 && el.classList.contains('barra') && !el.hidden;
  const esTabs = el => esBarra(el) && /tabs$/.test(el.id || '');
  /** Elementos a fijar, en orden de arriba hacia abajo: [{ el, nivel }]. Pura sobre el DOM recibido. */
  function candidatas(main) {
    const out = [], hijos = [...main.children].filter(e => e.nodeType === 1 && !e.hidden), primero = hijos[0];
    if (!esBarra(primero)) return out;
    out.push(primero);
    if (esTabs(primero)) { const cuerpo = hijos[1]; const b = cuerpo && [...cuerpo.children].find(e => e.nodeType === 1 && !e.hidden); if (esBarra(b)) out.push(b); }
    return out;
  }
  function aplicar(main, topbar) {
    const previas = main.querySelectorAll('.fija-arriba'), nuevas = candidatas(main);
    previas.forEach(e => { if (!nuevas.includes(e)) { e.classList.remove('fija-arriba'); e.style.top = ''; } });
    let top = topbar ? topbar.offsetHeight : 0;
    for (const el of nuevas) {
      if (el.offsetHeight > root.innerHeight * 0.3) { el.classList.remove('fija-arriba'); el.style.top = ''; continue; }
      el.classList.add('fija-arriba'); el.style.top = top + 'px'; top += el.offsetHeight;
    }
    fijarTabla(main, top);
  }
  /** La ÚLTIMA tabla grande de la pantalla (la principal) queda fija debajo de las barras mientras se baja a leer lo que sigue (notas), con la altura que queda de la ventana:
   *  así sus títulos y su fila de total no se esconden detrás de las barras. Las tablas anteriores se desplazan normalmente. Si no hay lugar (barras muy altas) no se toca. */
  function fijarTabla(main, top) {
    const wraps = [...main.querySelectorAll('.tblwrap:not(.chico)')], ultima = wraps[wraps.length - 1];
    if (!ultima) { main.querySelectorAll('.tabla-fija').forEach(c => { c.classList.remove('tabla-fija'); c.style.top = ''; }); return; }
    let cont = ultima.parentElement;   // el bloque que queda fijo: sube hasta uno que tenga algo después (notas), así tiene recorrido para quedarse fijo
    while (cont !== main && !cont.nextElementSibling && cont.parentElement && cont.parentElement !== main && !cont.parentElement.querySelector('.fija-arriba')) cont = cont.parentElement;
    // Lo que viene DESPUÉS de la tabla (notas) empuja hacia arriba al bloque fijo cuando se llega al final de la página y le tapa los títulos detrás de las barras:
    // se le descuenta esa altura (hasta un tope) a la tabla, así al llegar al final los títulos siguen a la vista.
    let despues = 0;
    for (let el = cont; el && el !== main; el = el.parentElement) for (let h = el.nextElementSibling; h; h = h.nextElementSibling) { const cs = root.getComputedStyle ? root.getComputedStyle(h) : null; despues += h.offsetHeight + (cs ? (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0) : 0); }
    // y el aire que hay entre el final del bloque que contiene la tabla y el final de la página (relleno de la pantalla): también cuenta, porque al llegar abajo el bloque se apoya en el borde de su contenedor
    let relleno = 0; try { const pr = cont.parentElement || main, de = root.document && root.document.documentElement; if (de) relleno = Math.max(0, de.scrollHeight - (pr.getBoundingClientRect().bottom + (root.scrollY || 0))); } catch (e) { relleno = 0; }
    const libre = root.innerHeight - top - 12 - Math.min(despues, 200) - Math.min(relleno, 120) - 14;
    main.querySelectorAll('.tabla-fija').forEach(c => { if (c !== cont) { c.classList.remove('tabla-fija'); c.style.top = ''; } });
    if (libre < 240) { cont.classList.remove('tabla-fija'); cont.style.top = ''; ultima.style.maxHeight = ''; return; }
    cont.classList.add('tabla-fija'); cont.style.top = top + 'px'; ultima.style.maxHeight = libre + 'px';
  }
  function iniciar(main, topbar) {
    if (!main || typeof MutationObserver === 'undefined') return null;
    let pendiente = false;
    const run = () => { pendiente = false; aplicar(main, topbar); };
    const obs = new MutationObserver(() => { if (!pendiente) { pendiente = true; (root.requestAnimationFrame || setTimeout)(run); } });
    obs.observe(main, { childList: true, subtree: true }); root.addEventListener('resize', run); run();
    return obs;
  }
  const api = { candidatas, aplicar, fijarTabla, iniciar };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RRHHVisualFija = api;
})(typeof self !== 'undefined' ? self : this);
