'use strict';
const test = require('node:test'), assert = require('node:assert');
const C = require('../js/rrhh-copar-operarios.js');
// Todo inventado.
const enc = ['PROYECTO', 'CONCEPTO', 'F. INICIO', 'TOTAL', new Date(2030, 0, 31), 46082 + 60, new Date(2030, 2, 31)];
test('leerBase: una fila por proyecto, concepto y mes con importe; ignora filas vacías, importes en cero y las de totales; acepta negativos', () => {
  const r = C.leerBase([enc, ['PL0001 CASA', 'Contrato Original', new Date(2030, 0, 15), 1000, 100, null, 50], ['IF0002 OBRA', 'Revision Contrato', null, -20, null, -20, 0], ['-', '-', null, 0, null, null, null], ['', '', '', '', 7, 7, 7], [null, null, null, 'T.C.', 10, 10, 10], ['X', 'No se lee', null, null, 9, 9, 9]]);
  assert.deepStrictEqual(r.errores, []); assert.strictEqual(r.filas.length, 3);
  assert.deepStrictEqual(r.filas[0], { proyecto: 'PL0001 CASA', concepto: 'Contrato Original', mes: '2030-01', usd: 100, orden: 1, f_inicio: '2030-01-15' }); assert.strictEqual(r.filas[2].orden, 2); assert.strictEqual(r.filas[2].f_inicio, null); assert.strictEqual(r.filas.find(f => f.proyecto === 'IF0002 OBRA').usd, -20);
  assert.ok(C.leerBase([['x']]).errores[0].includes('PROYECTO'));
});
test('baseUsd y calcular: (dólares del mes + ajuste) × tipo de cambio × coeficiente de la categoría; un mes impago no liquida; sin categoría o sin coeficiente quedan aparte', () => {
  const filas = [{ proyecto: 'A', concepto: 'c', mes: '2030-05', usd: 600 }, { proyecto: 'B', concepto: 'c', mes: '2030-05', usd: 400 }, { proyecto: 'A', concepto: 'c', mes: '2030-06', usd: 50 }];
  assert.strictEqual(C.baseUsd(filas, '2030-05', 100), 1100);
  const o = { filas, mes: '2030-05', estado: 'liquida', tc: 10, ajusteUsd: 0, coefs: { 'Supervisores de Área': 0.01, Oficiales: 0.001 }, personas: [{ legajo: 1, categoria: 'supervisores de area' }, { legajo: 2, categoria: 'Oficiales' }, { legajo: 3, categoria: 'Otra' }] };
  const r = C.calcular(o); assert.strictEqual(r.baseArs, 10000); assert.strictEqual(r.filas[0].importe, 100); assert.strictEqual(r.filas[1].importe, 10); assert.deepStrictEqual(r.sinCategoria, [3]); assert.strictEqual(r.total, 110);
  assert.strictEqual(C.calcular({ ...o, estado: 'impago' }).total, 0); assert.strictEqual(C.calcular({ ...o, tc: null }).liquida, false);
});

test('fechaIso: fechas de Excel, texto ISO; la fecha cero de Excel no cuenta', () => {
  assert.strictEqual(C.fechaIso(new Date(2030, 4, 6)), '2030-05-06'); assert.strictEqual(C.fechaIso(46121), '2026-04-09'); assert.strictEqual(C.fechaIso('2030-05-06T00:00'), '2030-05-06'); assert.strictEqual(C.fechaIso(0), null); assert.strictEqual(C.fechaIso(new Date(1899, 11, 30)), null);
});

test('leerBase devuelve el TOTAL de cada renglón', () => {
  const r = C.leerBase([['PROYECTO', 'CONCEPTO', 'F. INICIO', 'TOTAL', new Date(2030, 0, 31)], ['A', 'c1', null, 100, 60], ['B', 'c2', null, 0, 5]]);
  assert.deepStrictEqual(r.totales, [{ proyecto: 'A', concepto: 'c1', total_usd: 100 }]);
});
test('parseUsd: monto en formato argentino, con o sin USD, negativos y porcentaje del total; fmtUsd: siempre 2 decimales', () => {
  assert.strictEqual(C.parseUsd('USD 1.234,56'), 1234.56); assert.strictEqual(C.parseUsd('230000'), 230000); assert.strictEqual(C.parseUsd('1.540'), 1540); assert.strictEqual(C.parseUsd('275238.33'), 275238.33); assert.strictEqual(C.parseUsd('-USD 32.000,00'), -32000);
  assert.strictEqual(C.parseUsd('25%', 1000), 250); assert.strictEqual(C.parseUsd('12,5 %', 200), 25); assert.ok(Number.isNaN(C.parseUsd('25%'))); assert.ok(Number.isNaN(C.parseUsd('abc'))); assert.strictEqual(C.parseUsd(''), null); assert.strictEqual(C.parseUsd('(1.000,00)'), -1000); assert.strictEqual(C.parseUsd('50%', -32000), -16000); assert.ok(Number.isNaN(C.parseUsd('50%', 0)));
  assert.strictEqual(C.fmtUsd(545000), 'USD 545.000,00'); assert.strictEqual(C.fmtUsd(-32000), '-USD 32.000,00'); assert.strictEqual(C.fmtUsd(275238.333), 'USD 275.238,33'); assert.strictEqual(C.fmtUsd(null), '');
});
test('controlLinea: total del contrato contra la suma de los meses, con una tolerancia de centavos', () => {
  assert.deepStrictEqual(C.controlLinea(604000, 604000.02), { estado: 'ok', dif: -0.02 }); assert.strictEqual(C.controlLinea(1000, 900).estado, 'falta'); assert.strictEqual(C.controlLinea(1000, 900).dif, 100); assert.strictEqual(C.controlLinea(1000, 1100).estado, 'excede'); assert.strictEqual(C.controlLinea(null, 5).estado, 'sin_total');
});

test('redondearA: cierra en miles, la mitad sube', () => {
  assert.strictEqual(C.redondearA(91600), 92000); assert.strictEqual(C.redondearA(91500), 92000); assert.strictEqual(C.redondearA(91400), 91000); assert.strictEqual(C.redondearA(0), 0); assert.strictEqual(C.redondearA(145051.2), 145000); assert.strictEqual(C.redondearA(725256.4), 725000); assert.strictEqual(C.redondearA(1234, 500), 1000);
});
test('calcular propone el importe redondeado a miles de cada persona y su total', () => {
  const r = C.calcular({ filas: [{ proyecto: 'A', concepto: 'c', mes: '2030-05', usd: 100 }], mes: '2030-05', estado: 'liquida', tc: 1000, coefs: { Oficiales: 0.0009155, Otros: 0.0009 }, personas: [{ legajo: 1, categoria: 'Oficiales' }, { legajo: 2, categoria: 'Otros' }] });
  assert.deepStrictEqual(r.filas.map(f => [Math.round(f.importe), f.redondeado]), [[92, 0], [90, 0]]); assert.strictEqual(r.totalRedondeado, 0);
  const g = C.calcular({ filas: [{ proyecto: 'A', concepto: 'c', mes: '2030-05', usd: 100000 }], mes: '2030-05', estado: 'liquida', tc: 1000, coefs: { Oficiales: 0.000916, Otros: 0.000915, Bajo: 0.000914 }, personas: [{ legajo: 1, categoria: 'Oficiales' }, { legajo: 2, categoria: 'Otros' }, { legajo: 3, categoria: 'Bajo' }] });
  assert.deepStrictEqual(g.filas.map(f => f.redondeado), [92000, 92000, 91000]); assert.strictEqual(g.totalRedondeado, 275000);
});
