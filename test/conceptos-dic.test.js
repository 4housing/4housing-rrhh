// Diccionario de conceptos. Datos SINTÉTICOS. node --test test/conceptos-dic.test.js
const test = require('node:test'), assert = require('node:assert/strict');
const U = require('../js/rrhh-vista-conceptos.js')._util;
const cat = [{ nro_concepto: '55000', empresa: '4H_OC', descripcion: 'Copar Adm.' }, { nro_concepto: '55001', empresa: '4H_OC', descripcion: 'Otro' }, { nro_concepto: '99999', empresa: '4H', descripcion: 'Redondeo' }];
test('concepto nuevo: no deja repetir el número en la misma empresa', () => {
  assert.match(U.validarNuevo(cat, { empresa: '4H_OC', nro: '55000', descripcion: 'X' }).error, /ya existe/);
  assert.deepEqual(U.validarNuevo(cat, { empresa: '4H_OC', nro: ' 99999 ', descripcion: ' Redondeo  OC ', trata: 'costo', tipo: 'No Remunerativo' }).fila,
    { nro_concepto: '99999', empresa: '4H_OC', descripcion: 'Redondeo OC', grupo_sistema: 'No Remunerativo', trata: 'costo' });
  assert.ok(U.validarNuevo(cat, { empresa: '4H_OC', nro: 'abc', descripcion: 'X' }).error); assert.ok(U.validarNuevo(cat, { empresa: '4H_OC', nro: '5', descripcion: ' ' }).error);
  assert.ok(U.validarNuevo(cat, { empresa: 'ZZ', nro: '5', descripcion: 'X' }).error);
});
test('número libre: saltea los usados y los reservados de Tango', () => {
  assert.equal(U.proximoLibre(cat, '4H_OC', 55000), 55002); assert.equal(U.proximoLibre(cat, '4H_OC', 55000, ['55002', 55003]), 55004); assert.equal(U.proximoLibre(cat, '4H', 55000), 55000);
});
test('listado de Tango: se lee y se compara', () => {
  const r = U.leerTango([['Tipo de concepto', 'Número de concepto', 'Descripción'], ['4 - No Remunerativo', 55000, 'Copar  Adm. '], ['4 - No Remunerativo', 55001, 'Distinto'], ['5 - Impuesto', 90000, 'Ret'], [null, null, null]]);
  assert.deepEqual(r.filas, [{ nro: '55000', descripcion: 'Copar Adm.', tipo: 'No Remunerativo' }, { nro: '55001', descripcion: 'Distinto', tipo: 'No Remunerativo' }, { nro: '90000', descripcion: 'Ret', tipo: null }]);
  const c = U.comparar(cat.concat([{ nro_concepto: '55060', empresa: '4H_OC', descripcion: 'Solo acá' }]), '4H_OC', r.filas);
  assert.deepEqual(c.faltan.map(x => x.nro), ['90000']); assert.deepEqual(c.distintos, [{ nro: '55001', aca: 'Otro', tango: 'Distinto' }]); assert.deepEqual(c.soloAca.map(x => x.nro), ['55060']);
  assert.ok(U.leerTango([['a', 'b']]).error);
});
