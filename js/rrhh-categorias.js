/* ==========================================================================
   RRHH · categorías: catálogo unificado (recibo + efectivo) y dos categorías por persona. Lógica pura, sin DOM.
   · codigo(s)                         — normaliza un código de categoría de Tango («SPROC2 » → «SPROC2», «coo i» → «COO I»).
   · leerLegajos(matriz)               — hoja «Legajos» de Tango → { filas:[{legajo, categoria, convenio, egreso}], errores }. Solo guarda legajo y categoría: NINGÚN dato personal.
   · etiqueta(recibo, efectivo)        — «SPROY2 · SUPERV1» en una sola columna (si son iguales, una sola; si falta una, «—»).
   · mixDe(persona, mix)               — la combinación recibo + efectivo de la persona dentro del mix (rrhh_categoria_mix), o null.
   · familiaDe(persona, catalogo, mix) — la familia de la combinación del mix; si no está, la de la categoría de recibo y, si no tiene, la de efectivo.      — la familia de la categoría de recibo y, si no tiene, la de efectivo.
   · grupoDe(persona, catalogo, mix)   — el grupo asignado a mano a la persona (p.grupo) o, si no tiene, el del catálogo (recibo primero).
   · proponer(personas, leido, campo)  — qué cambiaría al cargar las categorías que leyó de Tango (solo legajos que ya están en el padrón).
   · estadoDe(persona, catalogo)       — avisos: sin categoría, categoría fuera del catálogo o marcada «NO USAR».
   · validarCategoria(c)               — errores de una categoría del catálogo antes de guardarla.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHCategorias = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const GRUPOS = { operario: 'Operario', operario_nqn: 'Operario NQN', administrativo: 'Administrativo', direccion: 'Dirección' };   // operario_nqn: operarios de Neuquén (no cobran copar; su bono se define aparte)
  const FAMILIAS = ['Dirección', 'Administrativo', 'Operario', 'Oficial', 'Supervisor', 'Maestranza y limpieza'];
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const codigo = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase();
  const mapa = catalogo => (catalogo instanceof Map ? catalogo : new Map((catalogo || []).map(c => [c.codigo, c])));

  function leerLegajos(matriz) {
    const out = { filas: [], errores: [] };
    if (!Array.isArray(matriz) || !matriz.length) { out.errores.push('El archivo está vacío.'); return out; }
    let h = matriz.findIndex(r => Array.isArray(r) && r.some(c => norm(c) === 'numero') && r.some(c => norm(c) === 'codigo de categoria'));
    if (h < 0) { out.errores.push('No encuentro las columnas «Número» y «Código de categoría». ¿Es el export de Legajos de Tango?'); return out; }
    const cab = matriz[h].map(norm), iN = cab.indexOf('numero'), iC = cab.indexOf('codigo de categoria'), iV = cab.indexOf('codigo de convenio'), iE = cab.indexOf('fecha de egreso de ultimo tramo');
    for (const r of matriz.slice(h + 1)) {
      if (!Array.isArray(r)) continue;
      const leg = Number(r[iN]); if (!Number.isInteger(leg) || leg <= 0) continue;
      out.filas.push({ legajo: leg, categoria: codigo(r[iC]), convenio: iV >= 0 ? codigo(r[iV]) : '', egreso: iE >= 0 && r[iE] !== '' && r[iE] != null ? true : false });
    }
    if (!out.filas.length) out.errores.push('No encontré legajos con número en el archivo.');
    return out;
  }

  function etiqueta(recibo, efectivo) {
    const r = codigo(recibo), e = codigo(efectivo);
    if (r && e) return r === e ? r : r + ' · ' + e;
    if (r) return r + ' · —';
    if (e) return '— · ' + e;
    return '—';
  }
  /** La combinación (recibo + efectivo) de la persona dentro del mix, o null. mix: [{ recibo, efectivo, grupo, familia, activa }]. */
  function mixDe(p, mix) {
    const r = codigo(p.categoria_recibo), e = codigo(p.categoria_efectivo);
    if (!r && !e) return null;
    return (mix || []).find(x => codigo(x.recibo) === r && codigo(x.efectivo) === e) || null;
  }
  function familiaDe(p, catalogo, mix) {
    const x = mixDe(p, mix); if (x && x.familia) return x.familia;
    const m = mapa(catalogo), r = m.get(codigo(p.categoria_recibo)), e = m.get(codigo(p.categoria_efectivo));
    return (r && r.familia) || (e && e.familia) || '';
  }
  function grupoDe(p, catalogo, mix) {
    if (p && p.grupo && GRUPOS[p.grupo]) return p.grupo;   // el grupo que se le asignó a mano a la persona (Legajos → Editar) manda sobre el de su categoría
    const x = mixDe(p, mix); if (x && x.grupo) return x.grupo;
    const m = mapa(catalogo), r = m.get(codigo(p.categoria_recibo)), e = m.get(codigo(p.categoria_efectivo));
    return (r && r.grupo) || (e && e.grupo) || '';
  }

  /** campo: 'categoria_recibo' o 'categoria_efectivo'. → [{ legajo, antes, despues, nuevo }] solo de los que cambian. */
  function proponer(personas, leido, campo) {
    const por = new Map((personas || []).map(p => [Number(p.legajo), p])), cambios = [], sinPadron = [];
    for (const f of (leido && leido.filas) || []) {
      const p = por.get(f.legajo); if (!p) { sinPadron.push(f.legajo); continue; }
      const antes = codigo(p[campo]), despues = f.categoria;
      if (!despues || antes === despues) continue;
      cambios.push({ legajo: f.legajo, antes, despues, nuevo: !antes });
    }
    return { cambios, sinPadron };
  }

  /** mix (opcional): si la combinación de la persona está en el mix, «No aplica» (vacío) no es un aviso y una combinación inactiva sí; si no está, se avisa. */
  function estadoDe(p, catalogo, mix) {
    const m = mapa(catalogo), av = [], x = mixDe(p, mix);
    const r = codigo(p.categoria_recibo), e = codigo(p.categoria_efectivo);
    if (!r && !e) return ['Sin categoría'];
    if (mix && mix.length) {
      if (x && !x.activa) av.push('La combinación ' + etiqueta(r, e) + ' está inactiva');
      else if (!x && r && e) av.push('La combinación ' + etiqueta(r, e) + ' no está en el mix');
    }
    for (const [cod, sis] of [[r, 'recibo'], [e, 'efectivo']]) {
      if (!cod) { if (!x) av.push('Falta la de ' + sis); continue; }
      const c = m.get(cod);
      if (!c) av.push(cod + ' no está en el catálogo');
      else if (!c.activa && !(x && x.activa)) av.push(cod + ' está marcada «NO USAR»');
    }
    return av;
  }

  function validarCategoria(c) {
    const e = [], cod = codigo(c.codigo);
    if (!cod) e.push('Falta el código.'); else if (cod.length > 20) e.push('El código no puede tener más de 20 caracteres.');
    if (!String(c.descripcion || '').trim() || String(c.descripcion).trim().length < 2) e.push('Falta la descripción.');
    if (c.grupo && !GRUPOS[c.grupo]) e.push('El grupo no es válido.');
    if (c.familia && String(c.familia).trim().length > 40) e.push('La familia es demasiado larga (máximo 40 caracteres).');
    if (!c.en_recibo && !c.en_efectivo) e.push('Marcá en qué sistema existe (recibo, efectivo o los dos).');
    return e;
  }

  return { GRUPOS, FAMILIAS, codigo, leerLegajos, etiqueta, mixDe, familiaDe, grupoDe, proponer, estadoDe, validarCategoria };
});
