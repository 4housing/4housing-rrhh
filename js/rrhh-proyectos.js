/* ==========================================================================
   RRHH · lista de proyectos para elegir (los instructivos de fabricación de Compras, auxiliar 03). Sin nombres de personas.
   · cargar(sb)            → { lista:[{ codigo, nombre }], error } desde la función rrhh_proyectos() (sql/rrhh_16_proyectos_y_presentismo.sql).
   · filtrar(lista, todos) → por defecto solo los que empiezan con IF o PL; con todos = true, la lista completa.
   · valido(texto, lista)  → el proyecto de la lista que corresponde al texto (por nombre completo o por código) o null.
   · datalist(id, lista)   → HTML de un <datalist> para un <input list="id"> (sirve con teclado de tablet).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHProyectos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  async function cargar(sb) {
    try {
      const { data, error } = await sb.rpc('rrhh_proyectos');
      if (error) return { lista: [], error: error.message };
      return { lista: (data || []).map(p => ({ codigo: String(p.codigo || '').trim(), nombre: String(p.nombre || '').trim() || String(p.codigo || '').trim() })), error: null };
    } catch (e) { return { lista: [], error: e.message }; }
  }
  const filtrar = (lista, todos) => (todos ? lista : lista.filter(p => /^(IF|PL)/i.test(p.codigo)));
  function valido(texto, lista) { const t = norm(texto); if (!t) return null; return lista.find(p => norm(p.nombre) === t) || lista.find(p => norm(p.codigo) === t) || null; }
  const datalist = (id, lista) => '<datalist id="' + esc(id) + '">' + lista.map(p => '<option value="' + esc(p.nombre) + '"></option>').join('') + '</datalist>';
  return { cargar, filtrar, valido, datalist };
});
