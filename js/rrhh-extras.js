/* ==========================================================================
   RRHH · «Extras de mensualizados»: horas extra, sábados y feriados trabajados por personas que no fichan. Lógica pura, sin DOM (se prueba en test/extras.test.js).
   Los carga y autoriza a la vez el supervisor. Destino de cada tipo: «delta» = va por recibo de sueldo (RRHH lo pasa a Delta como HRSEX1 de 4H);
   «efectivo» = NO va a Delta: alimenta la «Liquidación efectivo mensualizados» (extra 50% en efectivo, sábado y feriado), que lo valúa con js/rrhh-efectivo-mens.js.
   Solo se usa el legajo, la fecha, el tipo, la cantidad y un comentario. Sin topes de horas (decisión de administración), salvo cantidad > 0 y hasta 24.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.RRHHExtras = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TIPOS = {
    extra50:   { etq: 'Extra 50% (recibo)',   destino: 'delta',    empresa: '4H',    codigo: 'HRSEX1',  unidad: 'HS',  cantidad: null, desc: 'HORAS EXTRA 50% TRABAJADAS' },
    extra50oc: { etq: 'Extra 50% (efectivo)', destino: 'efectivo', empresa: '4H_OC', codigo: 'HRSEX1',  unidad: 'HS',  cantidad: null, desc: 'HORAS EXTRA 50% TRABAJADAS' },
    sabado:    { etq: 'Sábado',               destino: 'efectivo', empresa: '4H_OC', codigo: 'SABADO',  unidad: 'DIA', cantidad: 1,    desc: 'SABADO' },
    feriado:   { etq: 'Feriado',              destino: 'efectivo', empresa: '4H_OC', codigo: 'FERIADO', unidad: 'DIA', cantidad: 1,    desc: 'FERIADO TRABAJADO' },
    vacaciones: { etq: 'Vacaciones trabajadas', destino: 'efectivo', empresa: '4H_OC', codigo: '',        unidad: 'DIA', cantidad: 1,    desc: 'VACACIONES TRABAJADAS (se pagan además de las vacaciones; caso no habitual)' }
  };
  const EMPRESAS = { '4H': '4H (recibo)', '4H_OC': '4H OC (efectivo)' };
  const num = x => { const n = Number(String(x == null ? '' : x).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

  /** Errores del formulario de carga (lista vacía = válido). f: { legajo, fecha:'AAAA-MM-DD', tipo, cantidad, comentario } */
  function validar(f) {
    const e = [];
    if (!(Number(f.legajo) > 0)) e.push('Elegí la persona.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(f.fecha || '')) || isNaN(new Date(f.fecha + 'T12:00:00Z'))) e.push('Poné la fecha.');
    if (!TIPOS[f.tipo]) e.push('Elegí el tipo.');
    const c = num(f.cantidad);
    if (!(c > 0) || c > 24) e.push('La cantidad tiene que ser mayor que 0 y hasta 24.');
    if (String(f.comentario || '').length > 200) e.push('El comentario pasa los 200 caracteres.');
    return e;
  }
  /** ¿Ya hay una carga viva (no anulada) del mismo legajo, fecha y tipo? */
  const duplicada = (filas, f) => (filas || []).some(x => Number(x.legajo) === Number(f.legajo) && x.fecha === f.fecha && x.tipo === f.tipo && x.estado !== 'anulada');

  /**
   * Filas autorizadas y todavía no pasadas, en el formato de la plantilla «Novedades registradas» de Delta, separadas por empresa (se cargan en empresas distintas).
   * → { '4H': [{ fecha, legajo, codigo, cantidad, valor, observaciones }], '4H_OC': [...] } ordenadas por fecha y legajo. Valor 0: lo calcula Delta.
   */
  function paraDelta(filas) {
    const out = { '4H': [], '4H_OC': [] };
    for (const x of filas || []) {
      const t = TIPOS[x.tipo]; if (!t || t.destino !== 'delta' || x.estado !== 'autorizada') continue;
      out[t.empresa].push({ fecha: x.fecha, legajo: Number(x.legajo), codigo: t.codigo, cantidad: Number(x.cantidad), valor: 0, observaciones: String(x.comentario || '').slice(0, 100) });
    }
    for (const k of Object.keys(out)) out[k].sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.legajo - b.legajo));
    return out;
  }
  /** ¿Esta carga va a Delta (recibo) y todavía no se pasó? Las de efectivo nunca están «por pasar»: van a la liquidación en efectivo. */
  const porPasar = x => !!(TIPOS[x.tipo] && TIPOS[x.tipo].destino === 'delta' && x.estado === 'autorizada');
  /** Totales de las autorizadas pendientes de pasar: por empresa, cantidad de cargas y suma de cantidades por código. */
  function pendientes(filas) {
    const d = paraDelta(filas), r = {};
    for (const emp of Object.keys(d)) { const porCod = {}; for (const f of d[emp]) porCod[f.codigo] = Math.round(((porCod[f.codigo] || 0) + f.cantidad) * 100) / 100; r[emp] = { cargas: d[emp].length, porCodigo: porCod }; }
    return r;
  }
  return { TIPOS, EMPRESAS, validar, duplicada, paraDelta, pendientes, porPasar };
});
