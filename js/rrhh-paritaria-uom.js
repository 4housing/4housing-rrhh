/* ==========================================================================
   RRHH · paritaria UOM (C.C.T. 260/75) para actualizar la escala de operarios. Lógica pura, sin DOM.
   UOM no actualiza por IPC: publica un acta con aumentos por tramos (agosto, octubre, diciembre, enero, marzo, abril…) y cada tramo es el MISMO % para todas
   las categorías. Los meses sin tramo el valor no cambia. Acá se guarda solo el % de cada tramo (dato público del acta), no los valores de sueldos.
   · Acta vigente: «Acuerdo salarial UOMRA – Cámaras del 14/08/2026», tramos 2026-08 a 2027-04. Los % salen de comparar un tramo con el anterior en la planilla del acta (todas las categorías dan lo mismo).
   · pctDeMes(mes) → { cubierto, tramo, pct (fracción), acta }:  cubierto = el mes está dentro del acta; tramo = ese mes arranca un tramo nuevo.
     Estoy suponiendo que febrero de 2027 (el acta pasa de enero a marzo) mantiene el valor de enero.
   Cuando UOM firme una acta nueva hay que agregar sus tramos acá (o escribir el % a mano en la pantalla).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHParitariaUOM = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const ACTA = { nombre: 'acta UOMRA–Cámaras del 14/08/2026 (CCT 260/75)', desde: '2026-08', hasta: '2027-04' };
  const TRAMOS = { '2026-08': 0.04, '2026-10': 0.04, '2026-12': 0.04, '2027-01': 0.02, '2027-03': 0.035, '2027-04': 0.04 };
  function pctDeMes(mes, tramos, acta) {
    const t = tramos || TRAMOS, a = acta || ACTA, m = String(mes || '');
    if (!/^\d{4}-\d{2}$/.test(m) || m < a.desde || m > a.hasta) return { cubierto: false, tramo: false, pct: null, acta: a.nombre };
    return t[m] != null ? { cubierto: true, tramo: true, pct: t[m], acta: a.nombre } : { cubierto: true, tramo: false, pct: 0, acta: a.nombre };
  }
  return { ACTA, TRAMOS, pctDeMes };
});
