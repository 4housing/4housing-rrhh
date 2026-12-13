/* ==========================================================================
   RRHH · datos de la PERSONA que se muestran igual en todas las pantallas (Legajos, Categorías, Vacaciones…).
   Una sola fuente por dato, para que nunca se vea distinto en dos lugares:
   · legajo y nombre: rrhh_empleados (padrón de Tango).
   · departamento: rrhh_empleados.departamento (viene de Tango; no se edita en la app) → deptoTxt().
   · grupo (Dirección / Administrativo / Operario / Operario NQN): el que se le asignó a mano a la persona (rrhh_empleados.grupo, se edita en Legajos); si no tiene, sale de su categoría (recibo + efectivo) según el Catálogo de Categorías → grupoDe().
     Ya no se deduce del departamento: si una persona no tiene categoría asignada, su grupo queda en blanco hasta que se la asignen.
   Lógica pura (sin DOM) salvo cargarCategorias, que lee las dos tablas del catálogo.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rrhh-categorias.js')); else root.RRHHPersona = factory(root.RRHHCategorias);
})(typeof self !== 'undefined' ? self : this, function (Cat) {
  'use strict';
  const DEPTO = { 'GERENCIA ADMIN Y FINANZAS': 'Admin y Finanzas', 'GERENCIA COMERCIAL': 'Comercial', 'GERENCIA TECNICA': 'Técnica', 'GERENCIA COMPRAS Y LOGISTICA': 'Compras y Logística', 'GERENCIA OPERACIONES': 'Operaciones' };
  const deptoTxt = d => DEPTO[d] || d || '';
  const nombreCorto = n => { const m = /^([^,]+),\s*(\S+)/.exec(n || ''); return m ? m[1].trim() + ', ' + (m[2].length > 3 ? m[2].slice(0, 3) + '.' : m[2]) : (n || ''); };
  /** clave del grupo ('operario' | 'administrativo' | 'direccion' | '') de una persona (fila de rrhh_empleados) según su categoría */
  const grupoDe = (p, cats) => (Cat && p ? Cat.grupoDe(p, (cats && cats.catalogo) || [], (cats && cats.mix) || []) : '') || '';
  const grupoTxt = k => (Cat && Cat.GRUPOS[k]) || '';
  /** lee el catálogo y el mix de categorías → { catalogo, mix } (vacíos si todavía no se corrieron los SQL) */
  async function cargarCategorias(sb) {
    const todo = async (t, ord) => { const out = []; for (let d = 0; ; d += 1000) { const { data, error } = await ord.reduce((x, c) => x.order(c), sb.from(t).select('*')).range(d, d + 999); if (error) throw new Error(error.message); out.push(...(data || [])); if (!data || data.length < 1000) break; } return out; };
    let catalogo = [], mix = []; try { catalogo = await todo('rrhh_categorias', ['codigo']); } catch (e) { catalogo = []; } try { mix = await todo('rrhh_categoria_mix', ['id']); } catch (e) { mix = []; }
    return { catalogo, mix };
  }
  return { GRUPOS: (Cat && Cat.GRUPOS) || {}, DEPTO, deptoTxt, nombreCorto, grupoDe, grupoTxt, cargarCategorias };
});
