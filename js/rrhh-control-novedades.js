/* ==========================================================================
   RRHH · control «lo que dijo la app vs lo que registró Delta/Tango»: compara las novedades que la app exportó para Delta
   con las «Novedades registradas» que se importaron de Tango. Lógica pura, sin DOM ni nombres: solo legajos.
   app: [{ empresa, legajo, fecha:'AAAA-MM-DD', codigo, cantidad, valor }] (las exportadas) · tango: [{ empresa, legajo, fecha, cod_novedad, cantidad, valor }]
   Estados: 'ok' · 'cantidad' (mismo código y día, pero distinta cantidad o valor) · 'falta' (la app la exportó y Tango no la tiene) · 'solo_tango' (está en Tango y no la exportó la app).
   «Solo en Tango» NO es un error: Delta calcula las horas extra por su cuenta y puede haber novedades cargadas a mano allá.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHControlNovedades = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const N = x => (Number.isFinite(Number(x)) ? Number(x) : 0), cod = c => String(c == null ? '' : c).trim().toUpperCase();
  const clave = (e, l, f, c) => e + '|' + l + '|' + f + '|' + cod(c);
  const redondeo = x => Math.round(x * 100) / 100;
  function agrupar(filas, campoCodigo) {
    const m = new Map();
    for (const r of filas) {
      const k = clave(r.empresa, r.legajo, String(r.fecha).slice(0, 10), r[campoCodigo]);
      let g = m.get(k); if (!g) m.set(k, g = { empresa: r.empresa, legajo: Number(r.legajo), fecha: String(r.fecha).slice(0, 10), codigo: cod(r[campoCodigo]), n: 0, cantidad: 0, valor: 0 });
      g.n++; g.cantidad += N(r.cantidad); g.valor += N(r.valor);
    }
    return m;
  }
  /** → { filas:[{ estado, empresa, legajo, fecha, codigo, appCantidad, tangoCantidad, appValor, tangoValor }], resumen:{ ok, cantidad, falta, solo_tango } } ordenado por fecha y legajo. */
  function comparar(app, tango) {
    const a = agrupar(app || [], 'codigo'), t = agrupar(tango || [], 'cod_novedad'), filas = [], resumen = { ok: 0, cantidad: 0, falta: 0, solo_tango: 0 };
    const fila = (estado, x, y) => ({ estado, empresa: (x || y).empresa, legajo: (x || y).legajo, fecha: (x || y).fecha, codigo: (x || y).codigo,
      appCantidad: x ? redondeo(x.cantidad) : null, tangoCantidad: y ? redondeo(y.cantidad) : null, appValor: x ? redondeo(x.valor) : null, tangoValor: y ? redondeo(y.valor) : null });
    for (const [k, x] of a) {
      const y = t.get(k); let estado;
      if (!y) estado = 'falta'; else estado = redondeo(x.cantidad) === redondeo(y.cantidad) && redondeo(x.valor) === redondeo(y.valor) && x.n === y.n ? 'ok' : 'cantidad';
      resumen[estado]++; filas.push(fila(estado, x, y));
    }
    for (const [k, y] of t) if (!a.has(k)) { resumen.solo_tango++; filas.push(fila('solo_tango', null, y)); }
    filas.sort((p, q) => p.fecha.localeCompare(q.fecha) || p.legajo - q.legajo || p.codigo.localeCompare(q.codigo));
    return { filas, resumen };
  }
  return { comparar, ESTADOS: { ok: 'Coincide', cantidad: 'Distinta cantidad o valor', falta: 'Falta en Tango', solo_tango: 'Solo en Tango' } };
});
