'use strict';
const test = require('node:test'), assert = require('node:assert');
const E = require('../js/rrhh-efectivo-hist.js');
const hoja = filas => [['Legajo', 'Empleado', 202606, 'Legajo', 'Liquidacion'], ...filas, [null, null, filas.reduce((s, f) => s + (f[2] || 0), 0)]];

test('Admin y Gcia: una fila por persona con monto; el cero y los totales se ignoran', () => {
  const r = E.parseHojas({ Admin: hoja([[1, 'x', 1000, 1, 5], [2, 'y', 0, 2, 5]]), Gcia: hoja([[3, 'z', 250]]) });
  assert.deepEqual(r.filas, [{ legajo: 1, grupo: 'adm', importe: 1000 }, { legajo: 3, grupo: 'dir', importe: 250 }]);
  assert.deepEqual(r.resumen.adm, { personas: 1, total: 1000 });
});
test('Ope: los legajos de Neuquén van aparte; la segunda tabla no se lee', () => {
  const r = E.parseHojas({ Ope: hoja([[164, 'a', 700, 164, 10000], [102, 'b', 0, 102, 10000], [109, 'c', 500, 109, 20000]]) }, { neuquen: new Set([164]) });
  assert.deepEqual(r.filas, [{ legajo: 164, grupo: 'nqn', importe: 700 }, { legajo: 109, grupo: 'ope', importe: 500 }]);
});
test('sin ninguna de las tres hojas es un error', () => { assert.ok(E.parseHojas({}).errores.length); });
test('hojasDeEfectivo encuentra los nombres sin importar mayúsculas ni espacios', () => {
  assert.deepEqual(E.hojasDeEfectivo(['SUSS', ' Admin ', 'OPE', 'gcia']), { Admin: ' Admin ', Ope: 'OPE', Gcia: 'gcia' });
});
