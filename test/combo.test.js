'use strict';
const test = require('node:test'), assert = require('node:assert');
const C = require('../js/rrhh-combo.js');
const ops = [
  { legajo: 12, nombre: 'Álvarez Rossi, María', depto: 'Técnica' }, { legajo: 120, nombre: 'Pérez, Juan' }, { legajo: 114, nombre: 'Almeida, Carlos Ismael' },
  { legajo: 1000, nombre: 'Tesouro, Santiago' }, { legajo: 9, nombre: 'Pérez Gómez, Ana', egresado: true }, { legajo: 77, nombre: 'Gómez, Pérez' }];
const l = r => r.map(o => o.legajo);
test('filtrar: sin texto devuelve todo; con texto, por legajo, apellido o nombre', () => {
  assert.strictEqual(C.filtrar(ops, '').length, ops.length);
  assert.deepStrictEqual(l(C.filtrar(ops, '114')), [114]);
  assert.deepStrictEqual(l(C.filtrar(ops, 'almeida')), [114]);
  assert.deepStrictEqual(l(C.filtrar(ops, 'ismael')), [114]);
  assert.deepStrictEqual(l(C.filtrar(ops, 'carlos almeida')), [114]);          // varias palabras, en cualquier orden
  assert.deepStrictEqual(l(C.filtrar(ops, 'zzz')), []);
});
test('filtrar: sin importar tildes ni mayúsculas', () => {
  assert.deepStrictEqual(l(C.filtrar(ops, 'ALVAREZ')), [12]); assert.deepStrictEqual(l(C.filtrar(ops, 'maria')), [12]); assert.ok(l(C.filtrar(ops, 'perez')).includes(120));
});
test('filtrar: el legajo exacto o que empieza igual va primero y los egresados al final', () => {
  assert.deepStrictEqual(l(C.filtrar(ops, '12')).slice(0, 2), [12, 120]);       // 12 exacto, después 120
  assert.strictEqual(l(C.filtrar(ops, 'perez')).pop(), 9);                      // el egresado, último
  assert.strictEqual(C.filtrar(ops, '', 2).length, 2);                          // máximo de resultados
});
test('etiqueta', () => assert.strictEqual(C.etiqueta(ops[2]), '114 · Almeida, Carlos Ismael'));
