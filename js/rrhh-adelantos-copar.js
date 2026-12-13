/* ==========================================================================
   RRHH · «Adelantos de Copar»: lógica pura (sin pantalla ni base; se prueba en test/adelantos-copar.test.js). Solo legajo e importes.
   Un adelanto = { legajo, importe, mes_pago:'aaaa-mm', cuotas, mes_desde:'aaaa-mm' }.
   · En el mes de pago suma el importe (+); desde mes_desde resta una cuota por mes (−), en cuotas iguales (a la última se le ajustan los centavos).
   · Si el mes de pago y el de descuento coinciden, en ese mes se ve el neto.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHAdelantosCopar = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const r2 = n => Math.round(n * 100) / 100;
  const sumaMes = (ym, n) => { const [y, m] = String(ym).split('-').map(Number), t = y * 12 + (m - 1) + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); };
  const difMeses = (a, b) => { const [ya, ma] = String(a).split('-').map(Number), [yb, mb] = String(b).split('-').map(Number); return (yb * 12 + mb) - (ya * 12 + ma); };
  /** Movimientos de un adelanto: [{ mes, importe }] (+ pago, − cuotas). */
  function movimientos(a) {
    const n = Math.max(1, Math.round(Number(a.cuotas) || 1)), imp = r2(Number(a.importe) || 0), cuota = r2(imp / n), out = [{ mes: a.mes_pago, importe: imp }];
    let resto = imp;
    for (let i = 0; i < n; i++) { const c = i === n - 1 ? r2(resto) : cuota; resto = r2(resto - c); out.push({ mes: sumaMes(a.mes_desde, i), importe: -c }); }
    return out;
  }
  /** Map legajo → importe con signo que cae en el mes (para la columna de la Liquidación). Los que dan 0 no se incluyen. */
  function mapaMes(adelantos, mes) {
    const m = new Map();
    for (const a of adelantos || []) for (const x of movimientos(a)) if (x.mes === mes) m.set(Number(a.legajo), r2((m.get(Number(a.legajo)) || 0) + x.importe));
    for (const [l, v] of [...m]) if (Math.abs(v) < 0.005) m.delete(l);
    return m;
  }
  /** Proyección: una columna por mes (del primero al último, aunque algún mes quede en cero) y solo los legajos con adelantos.
   *  → { meses:[…], filas:[{ legajo, nombre, porMes:{mes:importe}, pendiente }] } · pendiente = lo que falta descontar desde mesHoy inclusive. */
  function proyeccion(adelantos, nombres, mesHoy) {
    const por = new Map(); let min = null, max = null;
    for (const a of adelantos || []) {
      const l = Number(a.legajo); if (!por.has(l)) por.set(l, { legajo: l, nombre: (nombres && nombres.get(l)) || '', porMes: {}, pendiente: 0 });
      const f = por.get(l);
      for (const x of movimientos(a)) { f.porMes[x.mes] = r2((f.porMes[x.mes] || 0) + x.importe); if (min == null || x.mes < min) min = x.mes; if (max == null || x.mes > max) max = x.mes; if (x.importe < 0 && mesHoy && x.mes >= mesHoy) f.pendiente = r2(f.pendiente - x.importe); }
    }
    const meses = []; if (min) for (let m = min; m <= max; m = sumaMes(m, 1)) meses.push(m);
    return { meses, filas: [...por.values()].sort((a, b) => a.legajo - b.legajo) };
  }
  return { r2, sumaMes, difMeses, movimientos, mapaMes, proyeccion };
});
