'use strict';
const test = require('node:test'), assert = require('node:assert');
const P = require('../js/rrhh-proyectos.js');
// Todo inventado.
const lista = [{ codigo: 'PL0001', nombre: 'PL0001 CASA UNO' }, { codigo: 'IF0002', nombre: 'IF0002 OBRA DOS' }, { codigo: 'ACOPIO', nombre: 'ACOPIO' }, { codigo: 'pl0003', nombre: 'pl0003 tres' }];
test('filtrar: por defecto solo IF y PL; con todos, la lista completa', () => {
  assert.deepStrictEqual(P.filtrar(lista).map(p => p.codigo), ['PL0001', 'IF0002', 'pl0003']); assert.strictEqual(P.filtrar(lista, true).length, 4);
});
test('valido: por nombre completo o por código, sin importar mayúsculas ni tildes; lo que no está en la lista no es válido', () => {
  assert.strictEqual(P.valido('PL0001 CASA UNO', lista).codigo, 'PL0001'); assert.strictEqual(P.valido(' if0002 ', lista).codigo, 'IF0002'); assert.strictEqual(P.valido('PL0003 TRES', lista).codigo, 'pl0003');
  assert.strictEqual(P.valido('PL9999', lista), null); assert.strictEqual(P.valido('', lista), null);
});
test('datalist: una opción por proyecto, con el texto escapado', () => {
  const h = P.datalist('x', [{ codigo: 'A', nombre: 'A "B" <C>' }]); assert.ok(h.includes('id="x"')); assert.ok(h.includes('A &quot;B&quot; &lt;C&gt;'));
});
test('cargar: usa la función de la base; si falla devuelve la lista vacía con el error', async () => {
  const ok = await P.cargar({ rpc: async () => ({ data: [{ codigo: 'PL1', nombre: 'PL1 X' }, { codigo: 'IF2', nombre: '' }], error: null }) }); assert.deepStrictEqual(ok.lista, [{ codigo: 'PL1', nombre: 'PL1 X' }, { codigo: 'IF2', nombre: 'IF2' }]); assert.strictEqual(ok.error, null);
  const mal = await P.cargar({ rpc: async () => ({ data: null, error: { message: 'no existe' } }) }); assert.deepStrictEqual(mal.lista, []); assert.strictEqual(mal.error, 'no existe');
  assert.strictEqual((await P.cargar({ rpc: async () => { throw new Error('red'); } })).error, 'red');
});
