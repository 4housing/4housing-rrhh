/* ==========================================================================
   RRHH · «Préstamos en efectivo»: préstamos otorgados en pesos y en dólares, a partir del informe «Detalle por auxiliar» de Tango. Lógica pura, sin DOM
   (se prueba en test/prestamos-efvo.test.js). Distinto de la solapa «Préstamos» (adelantos de sueldo por recibo, de las novedades de Delta).
   · Un renglón del informe = un movimiento en una moneda: 'PES' (pesos) o 'DOL' (dólares, con la cotización del asiento). Debe = se prestó · Haber = se devolvió.
   · Préstamo en pesos = cuenta sin «USD» · Préstamo en dólares = cuenta con «USD» (sus renglones PES son el equivalente en pesos al valor de cada asiento).
   · La columna «Saldo auxiliar» de Tango es el debe−haber de cada renglón (NO es un acumulado): el saldo se calcula acá sumando.
   · El deudor puede ser empleado o tercero (p. ej. un proveedor). «Empleado» = su legajo o su nombre figuran en el padrón; el resto se muestra como «Tercero».
   Solo se usa el texto del auxiliar (código, legajo y nombre), importes, fechas, cotización y leyenda del asiento.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHPrestamosEfvo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const sinTildes = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const num = x => { if (typeof x === 'number') return Number.isFinite(x) ? x : 0; const n = Number(String(x == null ? '' : x).trim().replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
  const numPlano = x => { if (typeof x === 'number') return Number.isFinite(x) ? x : 0; const n = Number(String(x == null ? '' : x).trim()); return Number.isFinite(n) ? n : num(x); };
  const r2 = n => Math.round(n * 100) / 100;
  const TOL = { ARS: 1, USD: 0.05 };   // por debajo de esto el saldo se considera cero

  /** Fecha del Excel (Date, número de serie o texto dd/mm/aaaa o aaaa-mm-dd) → 'aaaa-mm-dd', o null. */
  function aIso(v) {
    if (v instanceof Date) return isNaN(v) ? null : new Date(v.getTime() + 12 * 3600e3).toISOString().slice(0, 10);
    if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10);
    const s = String(v == null ? '' : v).trim(); let m;
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[1] + '-' + m[2] + '-' + m[3];
    if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    return null;
  }

  /** «04 - 105 Apellido, Nombre» → { codigo:'04', legajo:105, nombre:'Apellido, Nombre' } · «200 - PROVEEDOR SA» → { codigo:'200', legajo:null, nombre:'PROVEEDOR SA' }. */
  function parseAuxiliar(txt) {
    const s = String(txt == null ? '' : txt).trim(), m = s.match(/^([^-]+?)\s*-\s*(?:(\d+)\s+)?(.+)$/);
    return m ? { codigo: m[1].trim(), legajo: m[2] ? Number(m[2]) : null, nombre: m[3].trim() } : { codigo: '', legajo: null, nombre: s };
  }
  const tipoPrestamo = cuenta => (/usd|d[oó]lar/i.test(String(cuenta || '')) ? 'USD' : 'ARS');

  /**
   * filas: filas de la hoja como objetos con los títulos del informe (sheet_to_json) · hoja: nombre de la hoja (sirve de apoyo para la moneda si el renglón no la dice).
   * → { movs:[{ fecha, auxiliar, cuenta, moneda:'PES'|'DOL', debe, haber, cotizacion, asientoInt, asiento, leyenda, estado }], errores:[], ignoradas }
   */
  function leer(filas, hoja) {
    const out = { movs: [], errores: [], ignoradas: 0 };
    (filas || []).forEach((r, i) => {
      const g = {}; for (const k of Object.keys(r || {})) g[sinTildes(k)] = r[k];
      const aux = String(g['auxiliar'] == null ? '' : g['auxiliar']).trim();
      if (!aux && g['fecha asiento'] == null) { out.ignoradas++; return; }
      const fecha = aIso(g['fecha asiento']);
      if (!aux || !fecha) { out.errores.push('Fila ' + (i + 2) + ': ' + (!aux ? 'sin auxiliar' : 'fecha no válida')); return; }
      const im = sinTildes(g['importe en moneda']), moneda = /^dol|^usd/.test(im) ? 'DOL' : /^pes|^ars/.test(im) ? 'PES' : /usd|dol/i.test(String(hoja || '')) ? 'DOL' : 'PES';
      const debe = numPlano(g['debe auxiliar']), haber = numPlano(g['haber auxiliar']), cot = g['cotizacion'] == null || g['cotizacion'] === '' ? null : numPlano(g['cotizacion']);
      if (moneda === 'DOL' && !(cot > 0)) { out.errores.push('Fila ' + (i + 2) + ': renglón en dólares sin cotización'); return; }
      out.movs.push({ fecha, auxiliar: aux, cuenta: String(g['desc. cuenta'] == null ? '' : g['desc. cuenta']).trim(), moneda, debe: r2(debe), haber: r2(haber), cotizacion: cot > 0 ? cot : null,
        asientoInt: String(g['nro. asiento interno'] == null ? '' : g['nro. asiento interno']).trim(), asiento: String(g['nro. asiento'] == null ? '' : g['nro. asiento']).trim(),
        leyenda: String(g['leyenda renglon'] == null ? '' : g['leyenda renglon']).trim(), estado: String(g['estado'] == null ? '' : g['estado']).trim() });
    });
    return out;
  }

  /** 'empleado' si el legajo del auxiliar o su nombre figuran en el padrón (padron: [{legajo, nombre}]); si no, 'tercero'. */
  function clasificar(auxiliar, padron) {
    const a = parseAuxiliar(auxiliar), leg = new Set(), nom = new Set();
    for (const p of padron || []) { leg.add(Number(p.legajo)); nom.add(sinTildes(p.nombre)); }
    if (a.legajo != null && leg.has(a.legajo)) return 'empleado';
    return nom.has(sinTildes(a.nombre)) ? 'empleado' : 'tercero';
  }

  /**
   * Un renglón por deudor y tipo de préstamo (ARS = pesos · USD = dólares). tcHoy = cotización para valuar el saldo en dólares hoy (null = no se valúa).
   * → [{ auxiliar, codigo, legajo, nombre, tipo, prestamo, dado, devuelto, saldo, saldoPesos, valorHoy, ultimaFecha, ultimaCot, movs, estado }]
   *   saldo = en la moneda del préstamo · saldoPesos = suma de los renglones en pesos (para USD, el equivalente al valor de cada asiento) ·
   *   valorHoy = en pesos: saldo (ARS) o saldo × tcHoy (USD) · estado: 'debe' (nos debe) · 'saldado' · 'afavor' (se devolvió de más: le debemos).
   */
  function resumen(movs, padron, tcHoy) {
    const m = new Map();
    for (const x of movs || []) {
      const prestamo = tipoPrestamo(x.cuenta), mon = prestamo === 'USD' ? 'DOL' : 'PES', k = x.auxiliar + '|' + prestamo;
      if (!m.has(k)) { const a = parseAuxiliar(x.auxiliar); m.set(k, { auxiliar: x.auxiliar, codigo: a.codigo, legajo: a.legajo, nombre: a.nombre, tipo: clasificar(x.auxiliar, padron), prestamo, dado: 0, devuelto: 0, saldoPesos: 0, ultimaFecha: '', ultimaCot: null, movs: 0 }); }
      const r = m.get(k);
      if (x.moneda === 'PES' && prestamo === 'USD') { r.saldoPesos += x.debe - x.haber; continue; }          // equivalente en pesos de un préstamo en dólares
      if (x.moneda !== mon) continue;                                                                          // renglón de otra moneda en un préstamo de pesos: no aplica
      r.dado += x.debe; r.devuelto += x.haber; r.movs++;
      if (prestamo === 'ARS') r.saldoPesos += x.debe - x.haber;
      if (!r.ultimaFecha || x.fecha >= r.ultimaFecha) { r.ultimaFecha = x.fecha; if (x.cotizacion) r.ultimaCot = x.cotizacion; }
    }
    return [...m.values()].map(r => {
      const saldo = r2(r.dado - r.devuelto), tol = TOL[r.prestamo];
      return { ...r, dado: r2(r.dado), devuelto: r2(r.devuelto), saldo, saldoPesos: r2(r.saldoPesos),
        valorHoy: r.prestamo === 'ARS' ? saldo : (tcHoy > 0 ? r2(saldo * tcHoy) : null), estado: Math.abs(saldo) <= tol ? 'saldado' : saldo > 0 ? 'debe' : 'afavor' };
    }).sort((a, b) => (a.prestamo === b.prestamo ? 0 : a.prestamo < b.prestamo ? -1 : 1) || a.nombre.localeCompare(b.nombre, 'es'));
  }

  /** Movimientos de un deudor en un tipo de préstamo, en orden cronológico, con el saldo acumulado en la moneda del préstamo. */
  function detalle(movs, auxiliar, prestamo) {
    const mon = prestamo === 'USD' ? 'DOL' : 'PES';
    const xs = (movs || []).map((x, i) => ({ x, i })).filter(({ x }) => x.auxiliar === auxiliar && tipoPrestamo(x.cuenta) === prestamo && x.moneda === mon);
    xs.sort((a, b) => (a.x.fecha < b.x.fecha ? -1 : a.x.fecha > b.x.fecha ? 1 : (num(a.x.asientoInt) - num(b.x.asientoInt)) || (a.i - b.i)));
    let acum = 0;
    return xs.map(({ x }) => { acum = r2(acum + x.debe - x.haber); const neto = x.debe - x.haber; return { fecha: x.fecha, asiento: x.asiento || x.asientoInt, leyenda: x.leyenda, debe: x.debe, haber: x.haber, saldo: acum, cotizacion: x.cotizacion, pesos: x.cotizacion ? r2(neto * x.cotizacion) : null }; });
  }
  return { TOL, aIso, parseAuxiliar, tipoPrestamo, leer, clasificar, resumen, detalle };
});
