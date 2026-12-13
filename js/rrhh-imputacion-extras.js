/* ==========================================================================
   RRHH · imputación de las extras de mensualizados (horas extra, sábados, feriados, vacaciones trabajadas) a proyectos. Lógica pura, sin DOM (test/imputacion-extras.test.js).
   · Cada novedad tiene un proyecto (código y nombre de Compras) o está «sin clasificar». «GG» = gasto general (no se imputa a un proyecto).
   · Solo cuentan las novedades autorizadas (o ya pasadas); las pendientes se informan aparte y las anuladas no cuentan.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHImputacionExtras = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const num = x => { const n = Number(x); return Number.isFinite(n) ? n : 0; };
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
  const GG = { codigo: 'GG', nombre: 'Gasto general (sin proyecto)' };
  const TIPOS = ['extra50oc', 'sabado', 'feriado', 'vacaciones'];

  /**
   * extras: [{ id, legajo, fecha, tipo, cantidad, estado, proyecto, proyecto_nombre }]; importeFn(extra) → importe (o null si no se puede valorizar).
   * → { filas:[{ clave, proyecto, nombre, n, cant:{tipo:n}, importe }] (por proyecto, con «sin clasificar» al final), sin:{ n, importe }, pendientes:n, total:{ n, importe } }
   */
  function porProyecto(extras, importeFn) {
    const m = new Map(); let pend = 0;
    for (const x of extras || []) {
      if (!TIPOS.includes(x.tipo) || x.estado === 'anulada') continue;
      if (x.estado === 'pendiente') { pend++; continue; }
      const clave = x.proyecto ? String(x.proyecto) : '', o = m.get(clave) || { clave, proyecto: clave, nombre: clave ? (x.proyecto_nombre || clave) : 'Sin clasificar', n: 0, cant: { extra50oc: 0, sabado: 0, feriado: 0, vacaciones: 0 }, importe: 0 };
      o.n++; o.cant[x.tipo] = r2(o.cant[x.tipo] + num(x.cantidad)); o.importe = r2(o.importe + num(importeFn ? importeFn(x) : 0));
      if (clave && x.proyecto_nombre && o.nombre === clave) o.nombre = x.proyecto_nombre;
      m.set(clave, o);
    }
    const filas = [...m.values()].filter(o => o.clave).sort((a, b) => a.clave.localeCompare(b.clave)), sinO = m.get('') || { n: 0, importe: 0 };
    if (m.has('')) filas.push(m.get(''));
    return { filas, sin: { n: sinO.n, importe: sinO.importe }, pendientes: pend, total: { n: filas.reduce((s, o) => s + o.n, 0), importe: r2(filas.reduce((s, o) => s + o.importe, 0)) } };
  }
  /** Lista para elegir: «Gasto general» primero y después los proyectos habilitados [{codigo,nombre}], por nombre, sin repetir ni vacíos. */
  function listaHabilitada(habilitados) {
    const vistos = new Set([GG.codigo]), out = [];
    for (const h of habilitados || []) { const c = String(h.codigo || '').trim(); if (!c || vistos.has(c)) continue; vistos.add(c); out.push({ codigo: c, nombre: String(h.nombre || '').trim() || c }); }
    return [GG].concat(out.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')));
  }
  return { GG, TIPOS, porProyecto, listaHabilitada };
});
