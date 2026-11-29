/* ==========================================================================
   RRHH · selector de personas: se escribe el legajo, el apellido o el nombre y aparecen las opciones del padrón; hay que elegir una (no se carga el número a mano).
   Se usa así: const c = RRHHCombo.montar(elemento, { opciones: [{ legajo, nombre, depto, egresado }], onChange }); c.valor() → legajo elegido o null.
   La lógica de búsqueda (filtrar) es pura y se prueba en test/combo.test.js.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHCombo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const sinTildes = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  /** Opciones que coinciden con el texto (todas las palabras, en el legajo o en el nombre, sin importar tildes ni mayúsculas). Primero el legajo exacto o que empieza igual, y los activos antes que los egresados. */
  function filtrar(opciones, q, max) {
    const t = sinTildes(q).trim(), palabras = t ? t.split(/\s+/) : [];
    const pts = o => { const l = String(o.legajo); return (o.egresado ? 10 : 0) + (t && l === t ? -3 : t && l.startsWith(t) ? -2 : 0); };
    const r = opciones.filter(o => { const h = String(o.legajo) + ' ' + sinTildes(o.nombre); return palabras.every(p => h.includes(p)); })
      .sort((a, b) => pts(a) - pts(b) || a.legajo - b.legajo);
    return max ? r.slice(0, max) : r;
  }
  const etiqueta = o => o.legajo + ' · ' + o.nombre;

  function montar(cont, cfg) {
    const doc = cont.ownerDocument, esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    if (!doc.getElementById('cmb-css')) {
      const st = doc.createElement('style'); st.id = 'cmb-css';
      st.textContent = '.cmb{position:relative;min-width:250px}.cmb-in{width:100%;box-sizing:border-box}.cmb-ul{position:absolute;left:0;right:0;z-index:60;margin:2px 0 0;padding:4px;list-style:none;background:#fff;border:1px solid #d3d0c4;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.14);max-height:260px;overflow:auto}'
        + '.cmb-ul.arriba{top:auto;bottom:100%;margin:0 0 2px}.cmb-ul li{padding:8px 10px;border-radius:8px;cursor:pointer;font-size:13px;line-height:1.25}.cmb-ul li small{display:block;color:#8a8776;font-size:11px}.cmb-ul li.act,.cmb-ul li:hover{background:#eef2e6}.cmb-ul li.egr{color:#8a8776}.cmb-ul li.vacio{cursor:default;color:#8a8776}';
      doc.head.appendChild(st);
    }
    cont.innerHTML = '<div class="cmb"><input type="text" class="cmb-in" placeholder="' + esc(cfg.placeholder || 'Buscá por legajo, apellido o nombre') + '" autocomplete="off" aria-label="Persona"><ul class="cmb-ul" hidden></ul></div>';
    const inp = cont.querySelector('input'), ul = cont.querySelector('ul'), MAX = 60;
    let sel = null, lista = [], act = -1, cerrarT = null;
    function pintar() {
      lista = filtrar(cfg.opciones, inp.value, 0);
      const ver = lista.slice(0, MAX);
      ul.innerHTML = ver.length ? ver.map((o, i) => '<li data-i="' + i + '" class="' + (o.egresado ? 'egr ' : '') + (i === act ? 'act' : '') + '">' + esc(etiqueta(o)) + (o.depto || o.egresado ? '<small>' + esc([o.depto, o.egresado ? 'egresó' : ''].filter(Boolean).join(' · ')) + '</small>' : '') + '</li>').join('')
        + (lista.length > MAX ? '<li class="vacio">…y ' + (lista.length - MAX) + ' más: seguí escribiendo</li>' : '') : '<li class="vacio">No hay nadie con ese dato en el padrón</li>';
    }
    function abrir() {
      clearTimeout(cerrarT); act = -1; pintar(); ul.hidden = false;
      const vv = doc.defaultView.visualViewport, alto = vv ? vv.height : doc.defaultView.innerHeight, r = inp.getBoundingClientRect();
      ul.classList.toggle('arriba', alto - r.bottom < 230 && r.top > 230);        // con el teclado de la tablet abierto, la lista se abre hacia arriba
    }
    const cerrar = () => { ul.hidden = true; };
    function elegir(o) { sel = o; inp.value = etiqueta(o); cerrar(); if (cfg.onChange) cfg.onChange(o); }
    inp.addEventListener('focus', () => { if (sel) inp.select(); abrir(); });
    inp.addEventListener('click', abrir);
    inp.addEventListener('input', () => { const antes = sel; sel = null; if (antes && cfg.onChange) cfg.onChange(null); abrir(); });
    inp.addEventListener('blur', () => { cerrarT = setTimeout(cerrar, 180); });
    inp.addEventListener('keydown', ev => {
      const n = Math.min(lista.length, MAX);
      if (ev.key === 'ArrowDown') { ev.preventDefault(); if (ul.hidden) abrir(); act = Math.min(n - 1, act + 1); pintar(); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); act = Math.max(0, act - 1); pintar(); }
      else if (ev.key === 'Enter') { if (!ul.hidden && n) { ev.preventDefault(); elegir(lista[act >= 0 ? act : 0]); } }
      else if (ev.key === 'Escape') cerrar();
      const a = ul.querySelector('li.act'); if (a && a.scrollIntoView) a.scrollIntoView({ block: 'nearest' });
    });
    ul.addEventListener('pointerdown', ev => { const li = ev.target.closest('li[data-i]'); if (li) { ev.preventDefault(); elegir(lista[Number(li.dataset.i)]); } });
    return {
      valor: () => (sel ? sel.legajo : null), texto: () => inp.value,
      limpiar() { sel = null; inp.value = ''; cerrar(); },
      set(legajo) { const o = cfg.opciones.find(x => x.legajo === Number(legajo)); if (o) elegir(o); },
      foco: () => inp.focus(),
    };
  }
  return { filtrar, montar, etiqueta };
});
