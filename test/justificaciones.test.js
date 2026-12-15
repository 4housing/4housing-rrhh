const test = require('node:test'), assert = require('node:assert/strict');
const J = require('../js/rrhh-justificaciones.js');
test('resumen: cuenta diferencias, justificadas y pendientes', () => {
  const items = [{ control: 'f931:A', difiere: true }, { control: 'f931:B', difiere: true }, { control: 'f931:C', difiere: false }];
  const r = J.resumen(items, new Map([['f931:A', { nota: 'ok' }]]));
  assert.equal(r.difieren, 2); assert.equal(r.justificadas, 1); assert.deepEqual(r.pendientes, ['f931:B']);
  assert.deepEqual(J.resumen([], null), { difieren: 0, justificadas: 0, pendientes: [] });
});
test('clave y guardar sin romper', async () => {
  assert.equal(J.clave('f931', ' Contribuciones S.S. '), 'f931:Contribuciones S.S.');
  assert.ok(await J.guardar({ from() { throw new Error('sin tabla'); } }, '2026-11', 'x', 'n'));
});
