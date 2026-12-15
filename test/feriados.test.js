const test = require('node:test'), assert = require('node:assert/strict');
const { _util: U } = require('../js/rrhh-vista-feriados.js');
test('fecha válida y formato corto', () => {
  assert.equal(U.esFecha('2026-12-07'), true); assert.equal(U.esFecha('2026-13-07'), false); assert.equal(U.esFecha(''), false);
  assert.equal(U.corta('2026-12-07'), 'lun 07/12');
});
