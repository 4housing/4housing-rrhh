/* ==========================================================================
   RRHH · «Efectivo Oper NQN»: efectivo de los jornalizados de Neuquén. Lógica pura, sin DOM (test/efectivo-nqn.test.js).
   VERSIÓN DE PARTIDA (a verificar con Tango): hoy NO muestra una liquidación propia, sino que contrasta
     · lo que LIQUIDÓ Tango en 4H_OC (concepto 55011 «Copar. Neuquén»: cantidad = días, importe; y los demás conceptos de efectivo, ≥ 55000) con
     · días × jornal efectivo de la escala de Neuquén del mes (Escalas › Escala Neuquén).
   La diferencia dice si la regla «días × jornal» alcanza o falta algo (extras, sábados, ajustes).
   armar({ personas:[{ legajo, nombre }], jornal:número|null, filas:[{ legajo, nro_concepto, importe, cantidad, valor }] })
     → { filas:[{ legajo, nombre, dias, valorTango, liq55011, otros, otrosDet, total, calculado, dif, estado }], hayLiquidacion }
   estado: 'ok' (coincide ±1 $) · 'dif' · 'sinliq' (Tango no liquidó nada de efectivo a esa persona) · 'sinescala' (el mes no tiene jornal en la escala)
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHEfectivoNqn = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const CONCEPTO = 55011;
  function armar(o) {
    const jornal = o.jornal == null ? null : num(o.jornal), por = new Map();
    for (const f of o.filas || []) { const n = Number(f.nro_concepto); if (n < 55000) continue; const l = Number(f.legajo); if (!por.has(l)) por.set(l, []); por.get(l).push(f); }
    const filas = (o.personas || []).map(p => {
      const fs = por.get(Number(p.legajo)) || [], base = fs.filter(f => Number(f.nro_concepto) === CONCEPTO), otras = fs.filter(f => Number(f.nro_concepto) !== CONCEPTO);
      const dias = r2(base.reduce((s, f) => s + num(f.cantidad), 0)), liq55011 = r2(base.reduce((s, f) => s + num(f.importe), 0)), otros = r2(otras.reduce((s, f) => s + num(f.importe), 0));
      const valorTango = base.length ? num(base[0].valor) || null : null, calculado = jornal != null && dias > 0 ? r2(dias * jornal) : null;
      const m = new Map(); otras.forEach(f => m.set(Number(f.nro_concepto), r2((m.get(Number(f.nro_concepto)) || 0) + num(f.importe))));
      const dif = calculado == null ? null : r2(calculado - liq55011);
      const estado = !fs.length ? 'sinliq' : jornal == null ? 'sinescala' : dif != null && Math.abs(dif) <= 1 ? 'ok' : 'dif';
      return { legajo: Number(p.legajo), nombre: p.nombre || '', dias, valorTango, liq55011, otros, otrosDet: [...m].map(([k, v]) => k + ': ' + v).join(' · '), total: r2(liq55011 + otros), calculado, dif, estado };
    }).sort((a, b) => a.legajo - b.legajo);
    return { filas, hayLiquidacion: filas.some(f => f.estado !== 'sinliq') };
  }
  return { CONCEPTO, armar };
});
