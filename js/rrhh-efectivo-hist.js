/* ==========================================================================
   RRHH · efectivo histórico: lee las hojas «Admin», «Ope» y «Gcia» del Excel de control de los meses en que el efectivo todavía no se llevaba
   en Tango (no hay hoja «Liquidacion Mensual (2)»). Sin DOM. Solo legajo e importe: ningún nombre ni dato personal.
   Cada hoja: A = legajo, B = empleado, C = importe del mes (las demás columnas, como la tabla «Liquidacion» de Ope, no se leen).
     Admin → grupo 'adm' (coparticipación administrativa) · Gcia → 'dir' (adicional de socios/dirección)
     Ope   → 'nqn' si el legajo es de Neuquén (los que alguna vez figuraron en «Copar. Neuquén»), si no 'ope' (coparticipación de operarios)
   La etiqueta de mes de cada hoja NO se usa (a veces queda sin actualizar): el mes es el que se elige en «Período».
   Los importes en cero se ignoran. Los bonos no están en estas hojas: vienen del histórico de bonos.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHEfectivoHist = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const norm = s => String(s == null ? '' : s).trim().toLowerCase();
  const GRUPOS = { adm: 'Administración', ope: 'Operarios', nqn: 'Neuquén', dir: 'Dirección' };
  /** Nombres reales de las hojas Admin, Ope y Gcia dentro del libro (o null si no están). */
  function hojasDeEfectivo(nombres) {
    const buscar = x => (nombres || []).find(n => norm(n) === x) || null;
    return { Admin: buscar('admin'), Ope: buscar('ope'), Gcia: buscar('gcia') };
  }
  function leerHoja(matriz) {
    const out = [];
    for (const r of matriz || []) {
      const leg = r && r[0], imp = r && r[2];
      if (typeof leg !== 'number' || !Number.isInteger(leg) || leg <= 0) continue;     // encabezado, filas en blanco y totales
      if (typeof imp !== 'number' || !Number.isFinite(imp) || Math.abs(imp) < 0.005) continue;
      out.push({ legajo: leg, importe: imp });
    }
    return out;
  }
  /** matrices: { Admin, Ope, Gcia } (filas de cada hoja) · opciones: { neuquen: Set de legajos } → { filas:[{legajo,grupo,importe}], resumen, errores, advertencias } */
  function parseHojas(matrices, opciones) {
    const nqn = (opciones && opciones.neuquen) || new Set(), m = matrices || {}, acc = new Map();
    const res = { filas: [], periodo: null, errores: [], advertencias: [], resumen: {} };
    const sumar = (legajo, grupo, importe) => { const k = legajo + '|' + grupo; acc.set(k, { legajo, grupo, importe: Math.round(((acc.get(k) || { importe: 0 }).importe + importe) * 100) / 100 }); };
    const hojas = [['Admin', () => 'adm'], ['Ope', l => (nqn.has(l) ? 'nqn' : 'ope')], ['Gcia', () => 'dir']];
    let hubo = false;
    for (const [nombre, grupoDe] of hojas) {
      if (!m[nombre]) continue; hubo = true;
      for (const f of leerHoja(m[nombre])) sumar(f.legajo, grupoDe(f.legajo), f.importe);
    }
    if (!hubo) res.errores.push('No encontré las hojas «Admin», «Ope» o «Gcia» con el efectivo del mes.');
    res.filas = [...acc.values()].sort((a, b) => a.grupo.localeCompare(b.grupo) || a.legajo - b.legajo);
    for (const f of res.filas) { const r = res.resumen[f.grupo] || (res.resumen[f.grupo] = { personas: 0, total: 0 }); r.personas++; r.total = Math.round((r.total + f.importe) * 100) / 100; }
    if (hubo && !res.filas.length) res.advertencias.push('Las hojas de efectivo están vacías (todo en cero).');
    return res;
  }
  return { hojasDeEfectivo, parseHojas, GRUPOS };
});
