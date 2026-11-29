/* ==========================================================================
   RRHH · códigos de novedad habilitados en Tango/Delta, por empresa, con su descripción, clase y unidad. Es lo único que se puede elegir al cargar una novedad:
   así los informes quedan uniformes y no se escriben conceptos a mano. Fuente: los listados «Novedades» de cada empresa exportados de Delta (2026-11-29).
   Cuando aparezca un código nuevo, se agrega acá (basta con pasar el listado actualizado). El mismo código puede significar otra cosa en cada empresa (por ejemplo TRANSPORTE).
   Clase: L = Licencias, A = Anormalidades, V = Vacaciones, O = Otras novedades. Unidad tal como figura en Delta (HS, DIAS, $…).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHCodigos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // [código, descripción, clase, unidad]
  const DATOS = {
    '4H': [
    ['ADELANTO', '', 'O', '$'],
    ['AJTE', 'AJUSTE QUINCENA ANTERIOR', 'O', '$'],
    ['CUOTA-A', 'CUOTA ALIMENTARIA CALCULADA', 'O', '$'],
    ['DESCADEL', 'DESCUENTO DE ADELANTOS', 'O', '$'],
    ['EXAMEN', 'LICENCIA POR EXAMEN', 'L', 'DIAS'],
    ['EXCEDENCIA', 'LICENCIA POR MATERNIDAD (excedencia)', 'L', 'DIAS'],
    ['FALLECIM', 'LICENCIA POR FALLECIMIENTO DE FLIAR', 'L', 'DIAS'],
    ['GREMIAL', 'LICENCIA GREMIAL', 'L', 'HS'],
    ['HRSEX1', 'HORAS EXTRA 50% TRABAJADAS', 'O', 'HS'],
    ['HRSEX2', 'HORAS EXTRA 100% TRABAJADAS', 'O', 'HS'],
    ['HSDESC', 'DESCANSO COMPENSATORIO', 'O', 'HS'],
    ['HSENF', 'HS ENFERMEDAD', 'A', 'HS'],
    ['HSFER', 'HS FERIADO', 'L', 'HS'],
    ['HSINJ', 'HS INJUSTIFICADAS', 'O', 'HS'],
    ['HSJUS', 'HS JUSTIFICADAS', 'O', 'HS'],
    ['HSJUSVA', 'HS JUSTIFICADAS POR VAC. ADICIONALES', 'O', 'HS'],
    ['HSTRA', 'HORAS TRABAJADAS', 'O', 'HS'],
    ['LICART', 'LICENCIA POR ART', 'L', 'HS'],
    ['LICCUIFAM', 'LICENCIA POR CUIDADO FAMILIAR', 'L', 'HS'],
    ['LICSSDO', 'LICENCIA SIN GOCE DE SUELDO', 'O', 'DIAS'],
    ['MATERNIDAD', 'LICENCIA POR MATERNIDAD', 'L', 'DIAS'],
    ['MATRIM', 'LICENCIA POR MATRIMONIO', 'L', 'DIAS'],
    ['MATRIMONIO', 'LICENCIA POR MATRIMONIO - NO USAR', 'A', 'HS'],
    ['MÉDICO', 'TURNO MÉDICO', 'O', 'HS'],
    ['MUDANZA', 'LICENCIA POR MUDANZA', 'L', 'D'],
    ['NACIMIENTO', 'LICENCIA POR NACIMIENTO', 'L', 'HS'],
    ['PATERNIDAD', 'LICENCIA POR PATERNIDAD', 'L', 'HS'],
    ['SANGRE', 'DONACION DE SANGRE', 'A', 'HS'],
    ['SUSP', 'DIAS DE SUSPENSION', 'A', 'DIAS'],
    ['TEMPORAL', 'INCONVENIENTES POR TEMPORAL', 'A', 'HS'],
    ['TRAMITE', 'LICENCIA POR TRAMITE AUTORIZADO', 'A', 'HS'],
    ['TRANSPORTE', 'INCONVENIENTES DE TRANSPORTE', 'A', 'HS'],
    ['VACJOR', 'VACACIONES JORNALIZADOS', 'V', 'DIAS'],
    ['VACM', 'VACACIONES MENSUALIZADOS', 'V', 'DIAS']],
    '4H_OC': [
    ['ANTICIPO', '', 'O', '$'],
    ['BRUTO', 'SUELDO BRUTO DE RECIBO', 'O', 'PESOS'],
    ['COCHERA', 'COCHERA', 'O', '$'],
    ['COMBOH', 'COMBO HOGAR', 'O', '$'],
    ['DIAHAB', 'DIA HÁBIL', 'O', 'D'],
    ['DOMMTJ', 'TRABAJADO MONTAJE', 'O', 'DIA'],
    ['DOMVTA', 'TRABAJADO POSVENTA', 'O', 'DIA'],
    ['FERIADO', 'FERIADO TRABAJADO', 'O', 'DIA'],
    ['FERMTJ', 'FERIADO TRABAJADO MONTAJE', 'O', 'DIA'],
    ['FERVTA', 'FERIADO TRABAJADO POSVENTA', 'O', 'DIA'],
    ['HABMTJ', 'DIA HÁBIL MONTAJE', 'O', 'D'],
    ['HABVTA', 'DIA HÁBIL POSVENTA', 'O', 'D'],
    ['HRSEX1', 'HORAS EXTRA 50% TRABAJADAS', 'O', 'HS'],
    ['HRSEX2', 'HORAS EXTRA 100% TRABAJADAS', 'O', 'HS'],
    ['HSDESC', 'DESCANSO COMPENSATORIO', 'O', 'HS'],
    ['HSENF', 'HS ENFERMEDAD', 'A', 'HS'],
    ['HSINJ', 'HS INJUSTIFICADAS', 'O', 'HS'],
    ['HSJUS', 'HS JUSTIFICADAS', 'O', 'HS'],
    ['HSNQN', 'HORAS TRABAJADAS NEUQUEN', 'O', 'D'],
    ['HSTRA', 'HORAS TRABAJADAS', 'O', 'HS'],
    ['LICART', 'LICENCIA POR ART', 'L', 'HS'],
    ['SABADO', 'SABADO', 'O', 'DIA'],
    ['SABMTJ', 'SABADO MONTAJE', 'O', 'DIA'],
    ['SABVTA', 'SABADO POSVENTA', 'O', 'DIA'],
    ['TRANSPORTE', 'Viáticos - Transporte Público', 'O', '$'],
    ['VACJOR', 'VACACIONES JORNALIZADOS', 'V', 'DIAS'],
    ['VACMEN', 'VACACIONES MENSUALES', 'V', 'DIAS']]
  };
  const CLASES = { O: 'Otras novedades', L: 'Licencias', A: 'Anormalidades', V: 'Vacaciones' };
  const usable = f => !/NO USAR/i.test(f[1]);
  const aObj = f => ({ codigo: f[0], descripcion: f[1], clase: f[2], unidad: f[3] });
  /** Códigos habilitados de la empresa (sin los marcados «NO USAR»). */
  const lista = empresa => (DATOS[empresa] || []).filter(usable).map(aObj);
  const buscar = (empresa, codigo) => { const f = (DATOS[empresa] || []).find(x => x[0] === codigo); return f ? aObj(f) : null; };
  const existe = (empresa, codigo) => (DATOS[empresa] || []).some(f => f[0] === codigo && usable(f));
  const descripcion = (empresa, codigo) => { const x = buscar(empresa, codigo); return x ? x.descripcion : ''; };
  /** Cómo se carga: 'importe' ($, pesos), 'dias' o 'horas'. */
  function tipoDe(empresa, codigo) { const x = buscar(empresa, codigo), u = x ? x.unidad.toUpperCase() : ''; return /\$|PESO/.test(u) ? 'importe' : /^D/.test(u) ? 'dias' : 'horas'; }
  const texto = x => x.codigo + (x.descripcion ? ' · ' + x.descripcion : '') + (x.unidad ? ' (' + x.unidad + ')' : '');
  /** Códigos de vacaciones de esa empresa (en 4H: VACJOR y VACM; en 4H OC: VACJOR y VACMEN). */
  const deVacaciones = empresa => lista(empresa).filter(x => x.clase === 'V');
  /** Códigos que justifican una ausencia: licencias, anormalidades y las horas justificadas que la app reconoce (`justificacion`); sin HSINJ, sin horas de feriado y sin vacaciones (van por su pantalla). */
  const paraJustificar = (empresa, justificacion) => lista(empresa).filter(x => x.clase !== 'V' && justificacion[x.codigo] && x.codigo !== 'HSINJ' && x.codigo !== 'HSFER');
  /** <option>…</option> de una lista, con el valor actual seleccionado y una primera opción vacía. */
  function opciones(items, actual, esc) { return '<option value="">Elegí…</option>' + items.map(x => '<option value="' + esc(x.codigo) + '"' + (x.codigo === actual ? ' selected' : '') + '>' + esc(texto(x)) + '</option>').join(''); }
  return { DATOS, CLASES, lista, buscar, existe, descripcion, tipoDe, texto, deVacaciones, paraJustificar, opciones };
});
