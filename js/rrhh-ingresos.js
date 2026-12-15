/* ==========================================================================
   RRHH · «Ingresos por persona»: cuánto cobra una persona mes a mes, separado en recibo, bonos y efectivo. Sin DOM.
   Por mes (de rrhh-informe-costo.js → construir):
     recibo    neto4H            lo que se acredita por el recibo de sueldo (4H)
     bonos     bono              bonos de proyecto liquidados en ese mes (lo que ya viene en la liquidación OC)
     efectivo  ocTotal − bono    el resto de lo liquidado por OC en efectivo: coparticipación, sábados, extras… neto de descuentos OC (p. ej. Combo Hogar)
     total     recibo + bonos + efectivo (= «cobra» del informe de costo)
   Meses SIN liquidación importada: solo se muestran los bonos del histórico (rrhh_bonos_persona), cada bono en el mes en que se contabilizó (rrhh_bonos_mes, de la solapa «Resumen bonos»; si falta, el último mes de su período), y recibo/efectivo quedan vacíos (no hay dato). Si el mes tiene liquidación importada, NO se suma el histórico: ya está en la liquidación.
   Suma en centavos enteros. Las variaciones se calculan entre meses con liquidación importada (los meses de solo bonos del histórico no se comparan).
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHIngresos = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const cent = x => Math.round((Number(x) || 0) * 100);

  /**
   * Reparte el importe de cada persona de cada bono entre los meses en que se contabilizó (rrhh_bonos_mes: un bono puede estar en dos meses, en proporción a su monto).
   * Un bono sin filas en bonosMes se cuenta en el último mes de su período (periodo_hasta, o periodo_desde); sin ninguno → mes ''.
   * → [{ num_bono, legajo, mes, importe }] (en pesos; los centavos sobrantes van al último mes, así que la suma de la persona cierra exacta)
   */
  function repartirPorMes(bonos, personas, bonosMes) {
    const meses = new Map();
    for (const m of (bonosMes || []).slice().sort((x, y) => String(x.mes).localeCompare(String(y.mes)))) {
      const k = Number(m.num_bono); if (!meses.has(k)) meses.set(k, []); meses.get(k).push({ mes: m.mes, w: cent(m.monto) });
    }
    const fallback = new Map((bonos || []).map(b => [Number(b.num_bono), b.periodo_hasta || b.periodo_desde || '']));
    const out = [];
    for (const p of personas || []) {
      const k = Number(p.num_bono), total = cent(p.importe), ms = meses.get(k), suma = ms ? ms.reduce((s, x) => s + x.w, 0) : 0;
      if (!ms || suma <= 0) { out.push({ num_bono: k, legajo: Number(p.legajo), mes: fallback.get(k) || '', importe: total / 100 }); continue; }
      let resto = total;
      ms.forEach((x, i) => { const parte = i === ms.length - 1 ? resto : Math.round(total * x.w / suma); resto -= parte; out.push({ num_bono: k, legajo: Number(p.legajo), mes: x.mes, importe: parte / 100 }); });
    }
    return out;
  }

  /** → Map(legajo → { 'AAAA-MM': pesos }) con los bonos del histórico por el mes en que se contabilizaron (ver repartirPorMes). */
  function bonosHistoricos(bonos, personas, bonosMes) {
    const out = new Map(), fuera = new Map(), esFuera = fueraDeTango(bonos);
    for (const r of repartirPorMes(bonos, personas, bonosMes)) {
      if (!r.mes) continue;
      for (const m of (esFuera.has(r.num_bono) ? [out, fuera] : [out])) { let o = m.get(r.legajo); if (!o) m.set(r.legajo, o = {}); o[r.mes] = (o[r.mes] || 0) + cent(r.importe); }
    }
    for (const m of [out, fuera]) for (const o of m.values()) for (const k of Object.keys(o)) o[k] /= 100;
    out.fuera = fuera;                                            // solo los bonos pagados fuera de Tango: se suman SIEMPRE en su mes (ver serie)
    return out;
  }
  /** Set de num_bono marcados «pagado fuera de Tango» (rrhh_bonos.pagado_fuera_tango). Esos bonos no vienen en ninguna liquidación: se suman siempre en su mes.
   *  Los demás («por Tango») solo se suman si la liquidación importada de ese mes no trae ningún bono (para no contarlos dos veces). Sin la columna, ninguno es «fuera». */
  function fueraDeTango(bonos) { return new Set((bonos || []).filter(b => b.pagado_fuera_tango === true).map(b => Number(b.num_bono))); }

  /** ¿La liquidación importada de ese mes no trae NINGÚN bono de proyecto? Entonces los bonos del histórico de ese mes se suman aparte
   *  (si trae alguno, se confía en la liquidación y no se suma el histórico: evita contar dos veces lo mismo). */
  function sinBonosEnLiquidacion(inf) {
    return !((inf && inf.filas) || []).some(f => ['bono', 'bonoMontaje', 'bonoPosventa', 'bonoOtro', 'bonoProduccion'].some(k => cent(f[k]) !== 0));
  }
  const TIPO_INFORME = { montaje: 'bonoMontaje', posventa: 'bonoPosventa', produccion: 'bonoProduccion', sin_discriminar: 'bonoMontaje' };
  /** → Map(mes → Map(legajo → { bonoMontaje, bonoPosventa, bonoOtro, bonoProduccion } en centavos)): el histórico por mes contable y tipo. */
  function bonosPorMesYTipo(bonos, personas, bonosMes) {
    const tipo = new Map((bonos || []).map(b => [Number(b.num_bono), TIPO_INFORME[b.tipo] || 'bonoMontaje']));
    const out = new Map(), esFuera = fueraDeTango(bonos), cero = () => ({ bonoMontaje: 0, bonoPosventa: 0, bonoOtro: 0, bonoProduccion: 0 });
    for (const r of repartirPorMes(bonos, personas, bonosMes)) {
      if (!r.mes) continue;
      let m = out.get(r.mes); if (!m) out.set(r.mes, m = new Map());
      let x = m.get(r.legajo); if (!x) m.set(r.legajo, x = Object.assign(cero(), { fuera: cero() }));      // fuera: la parte de bonos pagados fuera de Tango
      const k = tipo.get(r.num_bono) || 'bonoMontaje';
      x[k] += cent(r.importe); if (esFuera.has(r.num_bono)) x.fuera[k] += cent(r.importe);
    }
    return out;
  }
  /** Suma a un informe de mes los bonos del histórico de ese mes: todos si la liquidación no trae bonos; si trae, solo los pagados fuera de Tango. Devuelve una copia y cuánto sumó.
   *  Los bonos entran como costo, como lo cobrado por OC y por tipo. Una persona sin fila en el informe de ese mes no se agrega (queda en sinFila). */
  function conBonosHistoricos(informe, delMes) {
    if (!informe || !delMes || !delMes.size) return { informe, agregado: 0, sinFila: 0, personas: 0 };
    const todo = sinBonosEnLiquidacion(informe), Z = { bonoMontaje: 0, bonoPosventa: 0, bonoOtro: 0, bonoProduccion: 0 };
    const parte = y => (todo ? y : (y && y.fuera) || Z), tiene = y => { const q = parte(y); return !!(q.bonoMontaje + q.bonoPosventa + q.bonoOtro + q.bonoProduccion); };
    let agregado = 0, personas = 0; const vistos = new Set();
    const filas = informe.filas.map(f => {
      const y = delMes.get(Number(f.legajo)); if (!y) return f;
      const x = parte(y);
      vistos.add(Number(f.legajo));
      const t = x.bonoMontaje + x.bonoPosventa + x.bonoOtro + x.bonoProduccion; if (!t) return f;
      agregado += t; personas++;
      const g = Object.assign({}, f), suma = (k, v) => { g[k] = (cent(g[k]) + v) / 100; };
      suma('bono', t); suma('bonoMontaje', x.bonoMontaje); suma('bonoPosventa', x.bonoPosventa); suma('bonoOtro', x.bonoOtro); suma('bonoProduccion', x.bonoProduccion);
      suma('ocTotal', t); suma('cuestaTotal', t); suma('cobra', t); suma('costoExcel', t); suma('totalCobradoExcel', t);
      g.bonoHistorico = t / 100; return g;
    });
    const sinFila = [...delMes.entries()].filter(([l, y]) => !vistos.has(l) && tiene(y)).length;
    if (!agregado && !sinFila) return { informe, agregado: 0, sinFila: 0, personas: 0 };
    return { informe: Object.assign({}, informe, { filas }), agregado: agregado / 100, sinFila, personas, soloFuera: !todo };
  }

  /** → Map(mes → Map(legajo → centavos)): el efectivo histórico (hojas Admin, Ope y Gcia) sumado por persona y mes, todos los grupos juntos. */
  function efectivoPorMes(filas) {
    const out = new Map();
    for (const r of filas || []) {
      let m = out.get(r.periodo); if (!m) out.set(r.periodo, m = new Map());
      m.set(Number(r.legajo), (m.get(Number(r.legajo)) || 0) + cent(r.importe));
    }
    return out;
  }
  /** Suma a un informe de mes el efectivo histórico de ese mes (meses sin liquidación OC). Cuenta como coparticipación de OC: costo y cobrado.
   *  Devuelve una copia. Una persona sin fila en el informe de ese mes no se agrega (queda en sinFila). */
  function conEfectivoHistorico(informe, delMes) {
    if (!informe || !delMes || !delMes.size) return { informe, agregado: 0, sinFila: 0, personas: 0 };
    let agregado = 0, personas = 0; const vistos = new Set();
    const filas = informe.filas.map(f => {
      const t = delMes.get(Number(f.legajo)); if (t == null) return f;
      vistos.add(Number(f.legajo)); if (!t) return f;
      agregado += t; personas++;
      const g = Object.assign({}, f), suma = k => { g[k] = (cent(g[k]) + t) / 100; };
      ['oc', 'ocTotal', 'cuestaSinBono', 'cuestaTotal', 'cobra', 'costoExcel', 'totalCobradoExcel'].forEach(suma);
      g.efectivoHistorico = t / 100; return g;
    });
    const sinFila = [...delMes.keys()].filter(l => !vistos.has(l)).length;
    return { informe: Object.assign({}, informe, { filas }), agregado: agregado / 100, sinFila, personas };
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
      const hT = (historico && historico.get && historico.get(Number(legajo))) || {}, hF = (historico && historico.fuera && historico.fuera.get(Number(legajo))) || {};
      const extra = sinBonosEnLiquidacion(inf) ? (hT[p] || 0) : (hF[p] || 0);   // sin bonos en la liquidación: todos los del histórico; con bonos: solo los pagados fuera de Tango
      meses.set(p, { periodo: p, recibo, bonos: bonos + cent(extra), efectivo, fuente: extra ? 'liquidación + histórico' : 'liquidación' });
    }
    const h = (historico && historico.get && historico.get(Number(legajo))) || {}, hFuera = (historico && historico.fuera && historico.fuera.get(Number(legajo))) || {};
    for (const [p, v0] of Object.entries(h)) {
      if (meses.has(p)) continue;
      const v = informes && informes[p] && !sinBonosEnLiquidacion(informes[p]) ? (hFuera[p] || 0) : v0;         // mes con bonos en la liquidación: solo cuenta lo pagado fuera de Tango
      if (!v) continue;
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
  return { bonosHistoricos, fueraDeTango, repartirPorMes, bonosPorMesYTipo, conBonosHistoricos, sinBonosEnLiquidacion, efectivoPorMes, conEfectivoHistorico, serie };
});
