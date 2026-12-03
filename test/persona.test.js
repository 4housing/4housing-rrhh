const test = require('node:test'), assert = require('node:assert/strict');
const P = require('../js/rrhh-persona.js');
test('el grupo sale de la categoría (mix), no del departamento', () => {
  const cats = { catalogo: [], mix: [{ recibo: 'DIR', efectivo: '', grupo: 'direccion', activa: true }, { recibo: 'INT I', efectivo: 'INT I', grupo: 'administrativo', activa: true }] };
  const dir = { legajo: 1, departamento: 'GERENCIA TECNICA', categoria_recibo: 'DIR', categoria_efectivo: '' };
  assert.equal(P.grupoDe(dir, cats), 'direccion'); assert.equal(P.grupoTxt(P.grupoDe(dir, cats)), 'Dirección');
  assert.equal(P.grupoDe({ categoria_recibo: 'INT I', categoria_efectivo: 'INT I' }, cats), 'administrativo');
  assert.equal(P.grupoDe({ legajo: 9 }, cats), ''); assert.equal(P.grupoDe(null, cats), '');
});
test('departamento y nombre corto', () => { assert.equal(P.deptoTxt('GERENCIA COMPRAS Y LOGISTICA'), 'Compras y Logística'); assert.equal(P.deptoTxt(null), ''); assert.equal(P.nombreCorto('Seoane Tobio, Leandro'), 'Seoane Tobio, Lea.'); });
