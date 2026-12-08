const test = require('node:test'), assert = require('node:assert/strict');
const N = require('../js/rrhh-efectivo-nqn.js');
test('armar: contrasta lo liquidado (55011) con días × jornal de la escala', () => {
  const r = N.armar({ jornal: 1000, personas: [{ legajo: 1, nombre: 'A' }, { legajo: 2, nombre: 'B' }, { legajo: 3, nombre: 'C' }], filas: [
    { legajo: 1, nro_concepto: 55011, importe: 22000, cantidad: 22, valor: 1000 }, { legajo: 1, nro_concepto: 55014, importe: 500 }, { legajo: 1, nro_concepto: 1000, importe: 99999 },
    { legajo: 2, nro_concepto: 55011, importe: 20000, cantidad: 22, valor: 909.09 }] });
  const a = r.filas[0], b = r.filas[1], c = r.filas[2];
  assert.equal(a.dias, 22); assert.equal(a.calculado, 22000); assert.equal(a.dif, 0); assert.equal(a.estado, 'ok'); assert.equal(a.otros, 500); assert.equal(a.total, 22500); assert.match(a.otrosDet, /55014: 500/);
  assert.equal(b.dif, 2000); assert.equal(b.estado, 'dif'); assert.equal(c.estado, 'sinliq'); assert.equal(r.hayLiquidacion, true);
});
test('armar: sin escala del mes no calcula', () => {
  const r = N.armar({ jornal: null, personas: [{ legajo: 1 }], filas: [{ legajo: 1, nro_concepto: 55011, importe: 10, cantidad: 1 }] });
  assert.equal(r.filas[0].estado, 'sinescala'); assert.equal(r.filas[0].calculado, null);
});
