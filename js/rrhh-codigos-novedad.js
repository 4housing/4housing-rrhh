/* ==========================================================================
   RRHH · códigos de novedad habilitados en Tango/Delta, por empresa. Es lo único que se puede elegir al cargar una novedad: así los informes quedan uniformes
   y no se escriben conceptos a mano. Fuente: la lista «Código de novedad» de los informes de «Novedades registradas» de cada empresa (2026-11-29).
   Cuando aparezca un código nuevo en Delta, se agrega acá (basta con pasar el informe actualizado). Las descripciones son las que trae el informe de Delta; el resto se completa.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHCodigos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const POR_EMPRESA = {
    '4H': ['ADELANTO', 'AJTE', 'CUOTA-A', 'DESCADEL', 'EXAMEN', 'EXCEDENCIA', 'FALLECIM', 'GREMIAL', 'HRSEX1', 'HRSEX2', 'HSDESC', 'HSENF', 'HSFER', 'HSINJ', 'HSJUS', 'HSJUSVA', 'HSTRA', 'LICART', 'LICCUIFAM', 'LICSSDO',
      'MATERNIDAD', 'MATRIM', 'MATRIMONIO', 'MÉDICO', 'MUDANZA', 'NACIMIENTO', 'PATERNIDAD', 'SANGRE', 'SUSP', 'TEMPORAL', 'TRAMITE', 'TRANSPORTE', 'VACJOR', 'VACM'],
    '4H_OC': ['ANTICIPO', 'BRUTO', 'COCHERA', 'COMBOH', 'DIAHAB', 'DOMMTJ', 'DOMVTA', 'FERIADO', 'FERMTJ', 'FERVTA', 'HABMTJ', 'HABVTA', 'HRSEX1', 'HRSEX2', 'HSDESC', 'HSENF', 'HSINJ', 'HSJUS', 'HSNQN', 'HSTRA',
      'LICART', 'SABADO', 'SABMTJ', 'SABVTA', 'TRANSPORTE', 'VACJOR', 'VACMEN']
  };
  /** Solo las descripciones que trae el informe de Delta (las demás se completan cuando se confirmen). */
  const DESCRIPCION = { HSTRA: 'Horas trabajadas', HRSEX1: 'Horas extra 50 %', HSENF: 'Horas de enfermedad', LICART: 'Licencia por ART', DESCADEL: 'Descuento de adelantos', HSINJ: 'Horas injustificadas', HSJUS: 'Horas justificadas' };
  const VACACIONES = ['VACJOR', 'VACM', 'VACMEN'];
  const IMPORTE = ['ADELANTO', 'DESCADEL', 'AJTE'];                     // se cargaron con importe y sin cantidad
  const lista = empresa => (POR_EMPRESA[empresa] || []).map(c => ({ codigo: c, descripcion: DESCRIPCION[c] || '' }));
  const etiqueta = c => (typeof c === 'string' ? { codigo: c, descripcion: DESCRIPCION[c] || '' } : c);
  const texto = c => { const x = etiqueta(c); return x.codigo + (x.descripcion ? ' · ' + x.descripcion : ''); };
  /** Códigos de vacaciones que existen en esa empresa (en 4H son VACJOR y VACM; en 4H OC, VACJOR y VACMEN). */
  const deVacaciones = empresa => lista(empresa).filter(x => VACACIONES.includes(x.codigo));
  /** Códigos que justifican una ausencia en esa empresa: los reconocidos por la app (`justificacion`), sin HSINJ (injustificada) ni las vacaciones, que van por su pantalla. */
  const paraJustificar = (empresa, justificacion) => lista(empresa).filter(x => justificacion[x.codigo] && x.codigo !== 'HSINJ' && !VACACIONES.includes(x.codigo));
  const existe = (empresa, codigo) => (POR_EMPRESA[empresa] || []).includes(codigo);
  /** <option>…</option> de una lista, con el valor actual seleccionado y una primera opción vacía. */
  function opciones(items, actual, esc) { return '<option value="">Elegí…</option>' + items.map(x => '<option value="' + esc(x.codigo) + '"' + (x.codigo === actual ? ' selected' : '') + '>' + esc(texto(x)) + '</option>').join(''); }
  return { POR_EMPRESA, DESCRIPCION, VACACIONES, IMPORTE, lista, texto, deVacaciones, paraJustificar, existe, opciones };
});
