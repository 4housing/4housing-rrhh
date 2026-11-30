'use strict';
const test = require('node:test'), assert = require('node:assert');
const C = require('../js/rrhh-copar-operarios.js');
// Todo inventado.
const enc = ['PROYECTO', 'CONCEPTO', 'F. INICIO', 'TOTAL', new Date(2030, 0, 31), 46082 + 60, new Date(2030, 2, 31)];
test('leerBase: una fila por proyecto, concepto y mes con importe; ignora filas vacías, importes en cero y las de totales; acepta negativos', () => {
  const r = C.leerBase([enc, ['PL0001 CASA', 'Contrato Original', null, 1000, 100, null, 50], ['IF0002 OBRA', 'Revision Contrato', null, -20, null, -20, 0], ['-', '-', null, 0, null, null, null], ['', '', '', '', 7, 7, 7], [null, null, null, 'T.C.', 10, 10, 10], ['X', 'No se lee', null, null, 9, 9, 9]]);
  assert.deepStrictEqual(r.errores, []); assert.strictEqual(r.filas.length, 3);
  assert.deepStrictEqual(r.filas[0], { proyecto: 'PL0001 CASA', concepto: 'Contrato Original', mes: '2030-01', usd: 100 }); assert.strictEqual(r.filas.find(f => f.proyecto === 'IF0002 OBRA').usd, -20);
  assert.ok(C.leerBase([['x']]).errores[0].includes('PROYECTO'));
});
test('baseUsd y calcular: (dólares del mes + ajuste) × tipo de cambio × coeficiente de la categoría; un mes impago no liquida; sin categoría o sin coeficiente quedan aparte', () => {
  const filas = [{ proyecto: 'A', concepto: 'c', mes: '2030-05', usd: 600 }, { proyecto: 'B', concepto: 'c', mes: '2030-05', usd: 400 }, { proyecto: 'A', concepto: 'c', mes: '2030-06', usd: 50 }];
  assert.strictEqual(C.baseUsd(filas, '2030-05', 100), 1100);
  const o = { filas, mes: '2030-05', estado: 'liquida', tc: 10, ajusteUsd: 0, coefs: { 'Supervisores de Área': 0.01, Oficiales: 0.001 }, personas: [{ legajo: 1, categoria: 'supervisores de area' }, { legajo: 2, categoria: 'Oficiales' }, { legajo: 3, categoria: 'Otra' }] };
  const r = C.calcular(o); assert.strictEqual(r.baseArs, 10000); assert.strictEqual(r.filas[0].importe, 100); assert.strictEqual(r.filas[1].importe, 10); assert.deepStrictEqual(r.sinCategoria, [3]); assert.strictEqual(r.total, 110);
  assert.strictEqual(C.calcular({ ...o, estado: 'impago' }).total, 0); assert.strictEqual(C.calcular({ ...o, tc: null }).liquida, false);
});
