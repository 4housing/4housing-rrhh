/* ==========================================================================
   RRHH · «Ingresos por persona»: cuánto cobra una persona mes a mes, separado en recibo, bonos y efectivo. Sin DOM.
   Por mes (de rrhh-informe-costo.js → construir):
     recibo    neto4H            lo que se acredita por el recibo de sueldo (4H)
     bonos     bono              bonos de proyecto liquidados en ese mes (lo que ya viene en la liquidación OC)
     efectivo  ocTotal − bono    el resto de lo liquidado por OC en efectivo: coparticipación, sábados, extras… neto de descuentos OC (p. ej. Combo Hogar)
     total     recibo + bonos + efectivo (= «cobra» del informe de costo)
   Meses SIN liquidación importada: solo se muestran los bonos del histórico (rrhh_bonos_persona), cada bono en el mes en que termina su período
   (periodo_hasta), y recibo/efectivo quedan vacíos (no hay dato). Si el mes tiene liquidación importada, NO se suma el histórico: ya está en la liquidación.
   Suma en centavos enteros. Las variaciones se calculan entre meses con liquidación importada (los meses de solo bonos del histórico no se comparan).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHIngresos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const cent = x => Math.round((Number(x) || 0) * 100);

  /** → Map(legajo → { 'AAAA-MM': pesos }) con el histórico de bonos, cada bono en periodo_hasta (o periodo_desde si falta). */
  function bonosHistoricos(bonos, personas) {
    const mes = new Map((bonos || []).map(b => [Number(b.num_bono), b.periodo_hasta || b.periodo_desde || null]));
    const out = new Map();
    for (const p of personas || []) {
      const m = mes.get(Number(p.num_bono)); if (!m) continue;
      const leg = Number(p.legajo); let o = out.get(leg); if (!o) out.set(leg, o = {});
      o[m] = (o[m] || 0) + cent(p.importe);
    }
    for (const o of out.values()) for (const k of Object.keys(o)) o[k] /= 100;
    return out;
  }

  /**
   * informes: { 'AAAA-MM': informe } con liquidación importada · historico: salida de bonosHistoricos
   * → { filas:[{ periodo, recibo, bonos, efectivo, total, fuente:'liquidación'|'histórico', dTotal, pTotal }], totales:{recibo,bonos,efectivo,total} }
   */
  function serie(informes, legajo, historico) {
    const meses = new Map();
    for (const [p, inf] of Object.entries(informes || {})) {
      const f = ((inf && inf.filas) || []).find(x => Number(x.legajo) === Number(legajo)); if (!f) continue;
      const recibo = cent(f.neto4H), bonos = cent(f.bono), efectivo = cent(f.ocTotal) - bonos;
      meses.set(p, { periodo: p, recibo, bonos, efectivo, fuente: 'liquidación' });
    }
    const h = (historico && historico.get && historico.get(Number(legajo))) || {};
    for (const [p, v] of Object.entries(h)) {
      if (meses.has(p) || (informes && informes[p])) continue;         // ya viene en la liquidación importada de ese mes
      meses.set(p, { periodo: p, recibo: null, bonos: cent(v), efectivo: null, fuente: 'histórico' });
    }
    const filas = [...meses.values()].sort((a, b) => a.periodo.localeCompare(b.periodo));
    let ant = null;
    for (const f of filas) {
      f.total = (f.recibo || 0) + f.bonos + (f.efectivo || 0);
      if (f.fuente === 'histórico') { f.dTotal = null; f.pTotal = null; continue; }     // un mes con solo bonos no es comparable con uno completo
      f.dTotal = ant == null ? null : f.total - ant; f.pTotal = ant ? (f.total - ant) / ant : null;
      ant = f.total;
    }
    const sum = k => filas.reduce((s, f) => s + (f[k] || 0), 0) / 100;
    const pesos = f => ({ ...f, recibo: f.recibo == null ? null : f.recibo / 100, bonos: f.bonos / 100, efectivo: f.efectivo == null ? null : f.efectivo / 100, total: f.total / 100, dTotal: f.dTotal == null ? null : f.dTotal / 100 });
    return { filas: filas.map(pesos), totales: { recibo: sum('recibo'), bonos: sum('bonos'), efectivo: sum('efectivo'), total: sum('total') } };
  }
  return { bonosHistoricos, serie };
});
